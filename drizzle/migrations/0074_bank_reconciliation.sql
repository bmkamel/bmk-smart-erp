-- Canonical bank reconciliation on bmk.* (0074).
-- Defect fixed: 0071 bank import/match validated against legacy
-- public.cash_accounts / public.journal_lines, while treasury workspace and
-- governed journals live in bmk.cash_accounts / bmk.journal_lines, so no UI
-- could ever reconcile a real statement line to a real posted journal.
-- This migration adds bmk.bank_statement_lines plus scoped workspace/import/
-- match RPCs and revokes the legacy-table RPCs from browser roles.
-- Additive only; live application remains owner-approved via Lovable managed
-- path. Merging this file does not apply it to the live database.

CREATE TABLE IF NOT EXISTS bmk.bank_statement_lines (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cash_account_id uuid NOT NULL REFERENCES bmk.cash_accounts(id) ON DELETE RESTRICT,
  txn_date date NOT NULL,
  description text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  amount numeric(20,4) NOT NULL CHECK (amount <> 0),
  matched_journal_id uuid,
  matched_line_no integer CHECK (matched_line_no IS NULL OR matched_line_no > 0),
  matched_by uuid,
  matched_at timestamptz,
  imported_by uuid NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bank_statement_lines_match_pair_check
    CHECK ((matched_journal_id IS NULL) = (matched_line_no IS NULL)),
  CONSTRAINT bank_statement_lines_dedupe_key
    UNIQUE (tenant_id, company_id, cash_account_id, txn_date, amount, reference, description)
);
CREATE UNIQUE INDEX IF NOT EXISTS bank_statement_lines_matched_journal_uidx
  ON bmk.bank_statement_lines (tenant_id, company_id, matched_journal_id, matched_line_no)
  WHERE matched_journal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS bank_statement_lines_scope_idx
  ON bmk.bank_statement_lines (tenant_id, company_id, cash_account_id, txn_date DESC);
ALTER TABLE bmk.bank_statement_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bmk.bank_statement_lines FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_bank_reconciliation_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'treasury.read');
        v_manage uuid := bmk.journal_actor(t,c,NULL,'treasury.manage');
        v_post uuid := bmk.journal_actor(t,c,NULL,'treasury.post');
BEGIN
  IF coalesce(v_read,v_manage,v_post) IS NULL
    THEN RAISE EXCEPTION 'Treasury access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'treasury');
  RETURN jsonb_build_object(
    'can_manage', v_manage IS NOT NULL,
    'cash_accounts', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',x.id,'code',x.code,'name',x.name,'currency',x.currency,
        'gl_account_id',x.gl_account_id) ORDER BY x.code)
      FROM bmk.cash_accounts x
      WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'statement_lines', coalesce((SELECT jsonb_agg(y ORDER BY y->>'txn_date' DESC, y->>'id') FROM (
      SELECT jsonb_build_object('id',s.id,'cash_account_id',s.cash_account_id,
        'txn_date',s.txn_date,'description',s.description,'reference',s.reference,
        'amount',s.amount::text,'matched_journal_id',s.matched_journal_id,
        'matched_line_no',s.matched_line_no) y
      FROM bmk.bank_statement_lines s
      WHERE s.tenant_id=t AND s.company_id=c
      ORDER BY s.txn_date DESC LIMIT 200) q), '[]'::jsonb),
    'candidate_journal_lines', coalesce((SELECT jsonb_agg(y ORDER BY y->>'entry_date' DESC) FROM (
      SELECT jsonb_build_object('journal_id',e.id,'line_no',l.line_no,
        'entry_date',e.entry_date,'description',e.description,
        'cash_account_id',ca.id,'amount',(l.debit-l.credit)::text) y
      FROM bmk.journal_lines l
      JOIN bmk.journal_entries e
        ON e.tenant_id=l.tenant_id AND e.company_id=l.company_id AND e.id=l.journal_id
      JOIN bmk.cash_accounts ca
        ON ca.tenant_id=l.tenant_id AND ca.company_id=l.company_id
       AND ca.gl_account_id=l.account_id AND ca.active
      WHERE l.tenant_id=t AND l.company_id=c AND e.status='POSTED'
        AND NOT EXISTS (SELECT 1 FROM bmk.bank_statement_lines s
          WHERE s.tenant_id=t AND s.company_id=c
            AND s.matched_journal_id=l.journal_id AND s.matched_line_no=l.line_no)
      ORDER BY e.entry_date DESC LIMIT 200) q), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_bank_reconciliation_workspace(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_bank_reconciliation_workspace(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_import_bank_statement_lines(
  t uuid, c uuid, p_cash_account uuid, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'treasury.manage');
        x jsonb; v_imported int := 0; v_skipped int := 0; v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Treasury manage access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'treasury');
  IF NOT EXISTS (SELECT 1 FROM bmk.cash_accounts ca
      WHERE ca.tenant_id=t AND ca.company_id=c AND ca.id=p_cash_account AND ca.active)
    THEN RAISE EXCEPTION 'Active cash account of company required' USING ERRCODE='22023'; END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array'
     OR jsonb_array_length(p_lines)=0 OR jsonb_array_length(p_lines)>500
    THEN RAISE EXCEPTION 'Between 1 and 500 statement lines required' USING ERRCODE='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    IF coalesce((x->>'amount')::numeric,0)=0 OR (x->>'txn_date') IS NULL
      THEN RAISE EXCEPTION 'Each line needs date and non-zero amount' USING ERRCODE='22023'; END IF;
    INSERT INTO bmk.bank_statement_lines(
      tenant_id,company_id,cash_account_id,txn_date,description,reference,amount,imported_by)
    VALUES(t,c,p_cash_account,(x->>'txn_date')::date,
      coalesce(x->>'description',''),coalesce(x->>'reference',''),
      (x->>'amount')::numeric,v_actor)
    ON CONFLICT ON CONSTRAINT bank_statement_lines_dedupe_key DO NOTHING
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN v_skipped := v_skipped + 1; ELSE v_imported := v_imported + 1; END IF;
    v_id := NULL;
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
  VALUES(t,gen_random_uuid(),c,v_actor,'bank_statement.import','cash_account',p_cash_account,gen_random_uuid(),now());
  RETURN jsonb_build_object('imported',v_imported,'skipped_duplicates',v_skipped);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_import_bank_statement_lines(uuid,uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_import_bank_statement_lines(uuid,uuid,uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_match_bank_statement_line(
  t uuid, c uuid, p_line uuid, p_journal uuid, p_line_no integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'treasury.manage');
        s bmk.bank_statement_lines%ROWTYPE; v_gl uuid; v_signed numeric;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Treasury manage access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'treasury');
  SELECT * INTO s FROM bmk.bank_statement_lines
   WHERE tenant_id=t AND company_id=c AND id=p_line FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Statement line not found in company scope' USING ERRCODE='42501'; END IF;
  IF p_journal IS NULL THEN
    UPDATE bmk.bank_statement_lines
       SET matched_journal_id=NULL, matched_line_no=NULL, matched_by=NULL, matched_at=NULL
     WHERE id=p_line;
  ELSE
    SELECT ca.gl_account_id INTO v_gl FROM bmk.cash_accounts ca
     WHERE ca.tenant_id=t AND ca.company_id=c AND ca.id=s.cash_account_id AND ca.active;
    SELECT l.debit-l.credit INTO v_signed
      FROM bmk.journal_lines l
      JOIN bmk.journal_entries e
        ON e.tenant_id=l.tenant_id AND e.company_id=l.company_id AND e.id=l.journal_id
     WHERE l.tenant_id=t AND l.company_id=c AND l.journal_id=p_journal
       AND l.line_no=p_line_no AND l.account_id=v_gl AND e.status='POSTED';
    IF v_signed IS NULL
      THEN RAISE EXCEPTION 'Posted journal line on the cash account required' USING ERRCODE='22023'; END IF;
    IF v_signed <> s.amount
      THEN RAISE EXCEPTION 'Journal line amount must equal statement amount exactly' USING ERRCODE='22023'; END IF;
    UPDATE bmk.bank_statement_lines
       SET matched_journal_id=p_journal, matched_line_no=p_line_no,
           matched_by=v_actor, matched_at=now()
     WHERE id=p_line;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
  VALUES(t,gen_random_uuid(),c,v_actor,
    CASE WHEN p_journal IS NULL THEN 'bank_statement.unmatch' ELSE 'bank_statement.match' END,
    'bank_statement_line',p_line,gen_random_uuid(),now());
  RETURN jsonb_build_object('matched',p_journal IS NOT NULL,'line_id',p_line);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_match_bank_statement_line(uuid,uuid,uuid,uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_match_bank_statement_line(uuid,uuid,uuid,uuid,integer) TO authenticated;

-- Close the legacy-table path (0071) so browser roles cannot write statement
-- lines against public.* tables that no canonical workspace reads.
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_import_bank_statement_lines(uuid,uuid,jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_match_bank_statement_line(uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
