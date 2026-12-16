-- 0065 — Complete Maker/Checker close-out with an audited reject path and canonical reversals.
-- Additive and replay-safe. Live application remains governed through Lovable Cloud.

BEGIN;

ALTER TABLE bmk.journal_entries
  ADD COLUMN IF NOT EXISTS rejected_by uuid,
  ADD COLUMN IF NOT EXISTS rejected_at timestamptz,
  ADD COLUMN IF NOT EXISTS rejection_reason text,
  ADD COLUMN IF NOT EXISTS reverses_id uuid;

-- Keep rejection attribution inside the same tenant as the journal.
DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='bmk.journal_entries'::regclass
      AND conname='journal_entries_rejected_by_membership_fk'
  ) THEN
    ALTER TABLE bmk.journal_entries
      ADD CONSTRAINT journal_entries_rejected_by_membership_fk
      FOREIGN KEY (tenant_id,rejected_by)
      REFERENCES bmk.tenant_memberships (tenant_id,user_id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='bmk.journal_entries'::regclass
      AND conname='journal_entries_reversal_not_self_ck'
  ) THEN
    ALTER TABLE bmk.journal_entries
      ADD CONSTRAINT journal_entries_reversal_not_self_ck
      CHECK (reverses_id IS NULL OR reverses_id <> id);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='bmk.journal_entries'::regclass
      AND conname='journal_entries_rejection_reason_ck'
  ) THEN
    ALTER TABLE bmk.journal_entries
      ADD CONSTRAINT journal_entries_rejection_reason_ck
      CHECK (rejection_reason IS NULL OR length(btrim(rejection_reason)) BETWEEN 1 AND 1000);
  END IF;
END
$constraints$;

-- A composite unique target allows the self-reference to prove tenant/company
-- scope even on the lightweight CI fixture, whose primary key is only id.
CREATE UNIQUE INDEX IF NOT EXISTS journal_entries_tenant_company_id_uidx
  ON bmk.journal_entries (tenant_id,company_id,id);
DO $reversal_fk$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conrelid='bmk.journal_entries'::regclass
      AND conname='journal_entries_reverses_scope_fk'
  ) THEN
    ALTER TABLE bmk.journal_entries
      ADD CONSTRAINT journal_entries_reverses_scope_fk
      FOREIGN KEY (tenant_id,company_id,reverses_id)
      REFERENCES bmk.journal_entries (tenant_id,company_id,id);
  END IF;
END
$reversal_fk$;

-- At most one reversal per original journal. Null links are ordinary entries.
CREATE UNIQUE INDEX IF NOT EXISTS journal_entries_one_reversal_per_original_uidx
  ON bmk.journal_entries (tenant_id,company_id,reverses_id)
  WHERE reverses_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.bmk_reject_journal(
  t uuid,c uuid,b uuid,p_entry_id uuid,p_reason text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  entry bmk.journal_entries%ROWTYPE;
  actor uuid;
  normalized_reason text := nullif(btrim(p_reason),'');
BEGIN
  actor:=bmk.journal_actor(t,c,b,'journal.check');
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Journal access denied' USING errcode='42501';
  END IF;
  IF normalized_reason IS NULL OR length(normalized_reason)>1000 THEN
    RAISE EXCEPTION 'A rejection reason of 1 to 1000 characters is required' USING errcode='22023';
  END IF;
  SELECT * INTO entry FROM bmk.journal_entries
    WHERE tenant_id=t AND company_id=c AND branch_id=b AND id=p_entry_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Journal not available' USING errcode='42501';
  END IF;

  IF entry.status='REJECTED' THEN
    IF actor=entry.rejected_by AND normalized_reason=entry.rejection_reason THEN
      RETURN 'REJECTED';
    END IF;
    RAISE EXCEPTION 'Journal rejection is immutable' USING errcode='42501';
  END IF;
  IF entry.status<>'SUBMITTED' THEN
    RAISE EXCEPTION 'Only submitted journals can be rejected' USING errcode='22023';
  END IF;
  IF actor=entry.created_by THEN
    RAISE EXCEPTION 'Journal separation of duties required' USING errcode='42501';
  END IF;

  UPDATE bmk.journal_entries SET
    status='REJECTED',
    rejected_by=actor,
    rejected_at=clock_timestamp(),
    rejection_reason=normalized_reason
  WHERE tenant_id=t AND company_id=c AND id=p_entry_id;

  INSERT INTO bmk.audit_events
    (tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id)
  VALUES (t,c,b,actor,'journal.reject','journal',p_entry_id,entry.request_key);
  RETURN 'REJECTED';
END
$fn$;

CREATE OR REPLACE FUNCTION public.bmk_create_reversal(
  t uuid,c uuid,b uuid,original_id uuid,period uuid,entry_day date,reason text,request_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  actor uuid:=bmk.journal_actor(t,c,b,'journal.make');
  original bmk.journal_entries%ROWTYPE;
  reversal_id uuid;
  existing bmk.journal_entries%ROWTYPE;
  copied_lines bigint;
  normalized_reason text:=nullif(btrim(reason),'');
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Journal access denied' USING errcode='42501';
  END IF;
  IF request_id IS NULL OR period IS NULL OR entry_day IS NULL
     OR normalized_reason IS NULL OR length(normalized_reason)>1000 THEN
    RAISE EXCEPTION 'Reversal requires a request ID, date, period, and reason' USING errcode='22023';
  END IF;

  SELECT * INTO original FROM bmk.journal_entries e
    WHERE e.tenant_id=t AND e.company_id=c AND e.branch_id=b AND e.id=original_id
      AND e.status='POSTED' AND e.reverses_id IS NULL
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Posted original not available' USING errcode='22023';
  END IF;
  IF entry_day<original.entry_date THEN
    RAISE EXCEPTION 'Reversal date precedes original entry' USING errcode='22023';
  END IF;
  PERFORM 1 FROM bmk.fiscal_periods fp
    JOIN bmk.fiscal_years fy ON fy.id=fp.fiscal_year_id
      AND fy.tenant_id=fp.tenant_id AND fy.company_id=fp.company_id
    WHERE fp.tenant_id=t AND fp.company_id=c AND fp.id=period AND fp.is_open
      AND NOT fy.closed AND entry_day BETWEEN fp.starts_on AND fp.ends_on
      AND entry_day BETWEEN fy.starts_on AND fy.ends_on
    FOR SHARE OF fp,fy;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reversal date must be inside an open fiscal period' USING errcode='22023';
  END IF;

  INSERT INTO bmk.journal_entries
    (tenant_id,company_id,branch_id,period_id,entry_date,description,created_by,request_key,reverses_id)
  VALUES (t,c,b,period,entry_day,normalized_reason,actor,request_id,original_id)
  ON CONFLICT (tenant_id,company_id,request_key) DO NOTHING
  RETURNING id INTO reversal_id;

  IF reversal_id IS NULL THEN
    SELECT * INTO STRICT existing FROM bmk.journal_entries e
      WHERE e.tenant_id=t AND e.company_id=c AND e.request_key=request_id;
    IF existing.reverses_id IS DISTINCT FROM original_id
       OR existing.created_by IS DISTINCT FROM actor
       OR existing.branch_id IS DISTINCT FROM b
       OR existing.period_id IS DISTINCT FROM period
       OR existing.entry_date IS DISTINCT FROM entry_day
       OR existing.description IS DISTINCT FROM normalized_reason THEN
      RAISE EXCEPTION 'Request ID conflicts with an existing journal' USING errcode='23505';
    END IF;
    RETURN existing.id;
  END IF;

  INSERT INTO bmk.journal_lines
    (tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
  SELECT t,c,reversal_id,l.line_no,l.account_id,l.credit,l.debit
    FROM bmk.journal_lines l
    WHERE l.tenant_id=t AND l.company_id=c AND l.journal_id=original_id
    ORDER BY l.line_no;
  GET DIAGNOSTICS copied_lines=ROW_COUNT;
  IF copied_lines<2 THEN
    RAISE EXCEPTION 'Posted original has no reversible lines' USING errcode='22023';
  END IF;

  INSERT INTO bmk.audit_events
    (tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id)
  VALUES (t,c,b,actor,'journal.reverse.request','journal',reversal_id,request_id);
  RETURN reversal_id;
END
$fn$;

REVOKE ALL ON FUNCTION
  public.bmk_reject_journal(uuid,uuid,uuid,uuid,text),
  public.bmk_create_reversal(uuid,uuid,uuid,uuid,uuid,date,text,uuid)
FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION
  public.bmk_reject_journal(uuid,uuid,uuid,uuid,text),
  public.bmk_create_reversal(uuid,uuid,uuid,uuid,uuid,date,text,uuid)
TO authenticated;

COMMIT;
