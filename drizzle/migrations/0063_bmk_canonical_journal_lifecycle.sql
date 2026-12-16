-- 0063 — Canonical manual-journal lifecycle in the reproducible Drizzle chain.
-- Owner-directed port of supabase/migrations/20261204122000_bmk_journal.sql:
-- public.bmk_create_journal + public.bmk_transition_journal previously existed
-- only in the supabase migration path, so a database replayed from
-- drizzle/migrations had no safe Maker/Checker/Poster journal workflow (the
-- legacy opening-balance writer is revoked; see PR #183 regression).
-- Dependencies already in this chain / foundation and intentionally NOT
-- redefined here: bmk.journal_entries/journal_lines/audit_events tables and
-- lifecycle columns, journal_maker/checker/poster roles and permissions, and
-- bmk.journal_actor (0039 version, which also enforces subscription status).
-- Additive, guarded and idempotent: safe to re-apply, and safe on the live
-- database where these functions already exist. No historical migration is
-- modified. Live application remains via Lovable governance; merging this
-- file does not apply it to the live database.

ALTER TABLE bmk.journal_entries
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'DRAFT',
  ADD COLUMN IF NOT EXISTS request_key uuid,
  ADD COLUMN IF NOT EXISTS approved_by uuid,
  ADD COLUMN IF NOT EXISTS posted_by uuid,
  ADD COLUMN IF NOT EXISTS posted_at timestamptz;

-- Idempotency arbiter for bmk_create_journal's ON CONFLICT clause. A full
-- (non-partial) unique index is required for that inference; NULL request
-- keys remain distinct, so legacy/system journals are unaffected.
CREATE UNIQUE INDEX IF NOT EXISTS journal_entries_tenant_company_request_key_uidx
  ON bmk.journal_entries (tenant_id, company_id, request_key);

INSERT INTO bmk.roles (code) VALUES ('journal_maker'), ('journal_checker'), ('journal_poster')
ON CONFLICT DO NOTHING;
INSERT INTO bmk.permissions (code) VALUES ('journal.make'), ('journal.check'), ('journal.post')
ON CONFLICT DO NOTHING;
INSERT INTO bmk.role_permissions (role_code, permission_code) VALUES
  ('journal_maker', 'journal.make'),
  ('journal_checker', 'journal.check'),
  ('journal_poster', 'journal.post')
ON CONFLICT DO NOTHING;

-- Create an idempotent DRAFT journal. Maker permission is enforced through
-- bmk.journal_actor (active membership + company/branch-scoped role).
CREATE OR REPLACE FUNCTION public.bmk_create_journal(
  t uuid, c uuid, b uuid, period uuid, entry_day date, memo text, request_id uuid, lines jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  actor uuid := bmk.journal_actor(t, c, b, 'journal.make');
  entry_id uuid;
  existing bmk.journal_entries%ROWTYPE;
  existing_lines jsonb;
  normalized_lines jsonb;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Journal access denied' USING errcode = '42501';
  END IF;
  IF request_id IS NULL OR jsonb_typeof(lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Request ID and line array required' USING errcode = '22023';
  END IF;
  IF jsonb_array_length(lines) NOT BETWEEN 2 AND 500 THEN
    RAISE EXCEPTION 'Journal requires 2 to 500 lines' USING errcode = '22023';
  END IF;
  SELECT jsonb_agg(
           jsonb_build_object('account_id', x.account_id,
                              'debit', coalesce(x.debit, 0),
                              'credit', coalesce(x.credit, 0))
           ORDER BY x.ordinality)
    INTO normalized_lines
    FROM ROWS FROM (jsonb_to_recordset(lines)
                    AS (account_id uuid, debit numeric(20,6), credit numeric(20,6)))
         WITH ORDINALITY x;
  INSERT INTO bmk.journal_entries
    (tenant_id, company_id, branch_id, period_id, entry_date, description, created_by, request_key)
  VALUES (t, c, b, period, entry_day, memo, actor, request_id)
  ON CONFLICT (tenant_id, company_id, request_key) DO NOTHING
  RETURNING id INTO entry_id;
  IF entry_id IS NULL THEN
    SELECT * INTO STRICT existing FROM bmk.journal_entries
     WHERE tenant_id = t AND company_id = c AND request_key = request_id;
    SELECT jsonb_agg(
             jsonb_build_object('account_id', l.account_id, 'debit', l.debit, 'credit', l.credit)
             ORDER BY l.line_no)
      INTO existing_lines FROM bmk.journal_lines l
     WHERE l.tenant_id = t AND l.company_id = c AND l.journal_id = existing.id;
    IF existing.created_by IS DISTINCT FROM actor
       OR existing.branch_id IS DISTINCT FROM b
       OR existing.period_id IS DISTINCT FROM period
       OR existing.entry_date IS DISTINCT FROM entry_day
       OR existing.description IS DISTINCT FROM memo
       OR existing_lines IS DISTINCT FROM normalized_lines THEN
      RAISE EXCEPTION 'Request ID conflicts with an existing journal' USING errcode = '23505';
    END IF;
    RETURN existing.id;
  END IF;
  INSERT INTO bmk.journal_lines (tenant_id, company_id, journal_id, line_no, account_id, debit, credit)
  SELECT t, c, entry_id, x.ordinality, x.account_id, coalesce(x.debit, 0), coalesce(x.credit, 0)
    FROM ROWS FROM (jsonb_to_recordset(lines)
                    AS (account_id uuid, debit numeric(20,6), credit numeric(20,6)))
         WITH ORDINALITY x;
  INSERT INTO bmk.audit_events
    (tenant_id, company_id, branch_id, actor_id, action, entity_type, entity_id, request_id)
  VALUES (t, c, b, actor, 'journal.create', 'journal', entry_id, request_id);
  RETURN entry_id;
END;
$fn$;

-- submit (maker, own draft) -> approve (checker, not maker)
-- -> post (poster, neither maker nor checker). Separation of duties is
-- enforced here and posting additionally re-validates period, balance,
-- account activity and currency precision; the 0053 table guards apply too.
CREATE OR REPLACE FUNCTION public.bmk_transition_journal(
  t uuid, c uuid, b uuid, entry_id uuid, operation text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  entry bmk.journal_entries%ROWTYPE;
  actor uuid;
  permission text;
  target text;
  required_status text;
  currency_scale smallint;
BEGIN
  CASE operation
    WHEN 'submit'  THEN permission := 'journal.make';  target := 'SUBMITTED'; required_status := 'DRAFT';
    WHEN 'approve' THEN permission := 'journal.check'; target := 'APPROVED';  required_status := 'SUBMITTED';
    WHEN 'post'    THEN permission := 'journal.post';  target := 'POSTED';    required_status := 'APPROVED';
    ELSE RAISE EXCEPTION 'Unsupported journal operation' USING errcode = '22023';
  END CASE;
  actor := bmk.journal_actor(t, c, b, permission);
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Journal access denied' USING errcode = '42501';
  END IF;
  SELECT * INTO entry FROM bmk.journal_entries
   WHERE tenant_id = t AND company_id = c AND branch_id = b AND id = entry_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Journal not available' USING errcode = '42501';
  END IF;
  IF (operation = 'submit'  AND actor <> entry.created_by)
     OR (operation = 'approve' AND actor = entry.created_by)
     OR (operation = 'post' AND (actor = entry.created_by OR actor = entry.approved_by)) THEN
    RAISE EXCEPTION 'Journal separation of duties required' USING errcode = '42501';
  END IF;
  IF entry.status = target
     AND (operation = 'submit'
          OR (operation = 'approve' AND actor = entry.approved_by)
          OR (operation = 'post' AND actor = entry.posted_by)) THEN
    RETURN target;
  END IF;
  IF entry.status <> required_status THEN
    RAISE EXCEPTION 'Invalid journal transition' USING errcode = '22023';
  END IF;
  IF operation = 'post' THEN
    PERFORM 1 FROM bmk.fiscal_periods f
      JOIN bmk.fiscal_years y
        ON (y.tenant_id, y.company_id, y.id) = (f.tenant_id, f.company_id, f.fiscal_year_id)
     WHERE f.tenant_id = t AND f.company_id = c AND f.id = entry.period_id AND f.is_open
       AND entry.entry_date BETWEEN f.starts_on AND f.ends_on
       AND entry.entry_date BETWEEN y.starts_on AND y.ends_on
     FOR SHARE OF f, y;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Posting period is closed or invalid' USING errcode = '22023';
    END IF;
    SELECT k.decimals INTO STRICT currency_scale FROM bmk.companies o
      JOIN bmk.currencies k ON k.code = o.base_currency
     WHERE o.tenant_id = t AND o.id = c
     FOR SHARE OF o, k;
    PERFORM 1 FROM bmk.journal_lines l
      JOIN bmk.chart_of_accounts a
        ON (a.tenant_id, a.company_id, a.id) = (l.tenant_id, l.company_id, l.account_id)
     WHERE l.tenant_id = t AND l.company_id = c AND l.journal_id = entry_id
     ORDER BY a.id
     FOR SHARE OF a;
    IF NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines l
        JOIN bmk.chart_of_accounts a
          ON (a.tenant_id, a.company_id, a.id) = (l.tenant_id, l.company_id, l.account_id)
       WHERE l.tenant_id = t AND l.company_id = c AND l.journal_id = entry_id
       HAVING count(*) >= 2 AND sum(l.debit) = sum(l.credit)
          AND bool_and(a.active
                       AND trunc(l.debit, currency_scale) = l.debit
                       AND trunc(l.credit, currency_scale) = l.credit)
    ) THEN
      RAISE EXCEPTION 'Journal balance, account, or currency precision invalid'
        USING errcode = '22023';
    END IF;
  END IF;
  UPDATE bmk.journal_entries SET
    status = target,
    approved_by = CASE WHEN operation = 'approve' THEN actor ELSE approved_by END,
    posted_by   = CASE WHEN operation = 'post'    THEN actor ELSE posted_by END,
    posted_at   = CASE WHEN operation = 'post'    THEN now() ELSE posted_at END
   WHERE tenant_id = t AND company_id = c AND id = entry_id;
  INSERT INTO bmk.audit_events
    (tenant_id, company_id, branch_id, actor_id, action, entity_type, entity_id, request_id)
  VALUES (t, c, b, actor, 'journal.' || operation, 'journal', entry_id, entry.request_key);
  RETURN target;
END;
$fn$;

REVOKE ALL ON FUNCTION
  public.bmk_create_journal(uuid, uuid, uuid, uuid, date, text, uuid, jsonb),
  public.bmk_transition_journal(uuid, uuid, uuid, uuid, text)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.bmk_create_journal(uuid, uuid, uuid, uuid, date, text, uuid, jsonb),
  public.bmk_transition_journal(uuid, uuid, uuid, uuid, text)
TO authenticated;
