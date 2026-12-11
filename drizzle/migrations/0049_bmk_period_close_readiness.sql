-- 0049 — CGP-FIN-CLOSE-001: period close preparation, evidence and independent review.
-- This is a readiness workflow, NOT a period lock or year-end posting. Existing writers do not
-- share a period-lock protocol and the legacy annual carry-forward can duplicate cumulative balances.
-- Never represent REVIEWED as CLOSED. Actual period lock, accrual reversals, retained-earnings
-- posting, reporting treatment and multi-ledger rollforward require a separate verified batch.

CREATE TABLE IF NOT EXISTS bmk.period_close_cases (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, display_code text NOT NULL, period_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','REVIEWED')),
  prepared_by uuid NOT NULL, prepared_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid, reviewed_at timestamptz, reviewed_snapshot jsonb,
  UNIQUE(company_id,code)
);
CREATE UNIQUE INDEX IF NOT EXISTS period_close_open_uq ON bmk.period_close_cases(tenant_id,company_id,period_id) WHERE status='OPEN';
ALTER TABLE bmk.period_close_cases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bmk.period_close_cases FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS bmk.period_close_tasks (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, case_id uuid NOT NULL,
  task_code text NOT NULL, evidence text, attested_by uuid, attested_at timestamptz,
  PRIMARY KEY(case_id,task_code)
);
ALTER TABLE bmk.period_close_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bmk.period_close_tasks FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION bmk.period_close_snapshot(p_t uuid,p_c uuid,p_period uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_start date; v_end date; v_open boolean; v_year_closed boolean;
  v_pending bigint; v_bad bigint; v_posted bigint; v_misdated bigint; v_earlier bigint; v_fx bigint;
BEGIN
  SELECT fp.starts_on,fp.ends_on,fp.is_open,fy.closed INTO v_start,v_end,v_open,v_year_closed
    FROM bmk.fiscal_periods fp JOIN bmk.fiscal_years fy ON fy.id=fp.fiscal_year_id
      AND fy.tenant_id=fp.tenant_id AND fy.company_id=fp.company_id
    WHERE fp.tenant_id=p_t AND fp.company_id=p_c AND fp.id=p_period;
  IF NOT FOUND THEN RAISE EXCEPTION 'Fiscal period not found' USING ERRCODE='22023'; END IF;
  SELECT count(*) FILTER (WHERE je.status IN ('DRAFT','SUBMITTED','APPROVED')),
    count(*) FILTER (WHERE je.status='POSTED'),
    count(*) FILTER (WHERE je.status='POSTED' AND (je.entry_date IS NULL OR je.entry_date NOT BETWEEN v_start AND v_end))
    INTO v_pending,v_posted,v_misdated
    FROM bmk.journal_entries je WHERE je.tenant_id=p_t AND je.company_id=p_c AND je.period_id=p_period;
  SELECT count(*) INTO v_bad FROM (
    SELECT je.id FROM bmk.journal_entries je
    LEFT JOIN bmk.journal_lines jl ON jl.journal_id=je.id AND jl.tenant_id=je.tenant_id AND jl.company_id=je.company_id
    WHERE je.tenant_id=p_t AND je.company_id=p_c AND je.period_id=p_period AND je.status='POSTED'
    GROUP BY je.id
    HAVING count(jl.journal_id)<2 OR coalesce(sum(jl.debit),0)<>coalesce(sum(jl.credit),0)
      OR coalesce(sum(jl.debit),0)<=0 OR coalesce(bool_or(jl.debit IS NULL OR jl.credit IS NULL
        OR jl.debit<0 OR jl.credit<0 OR (jl.debit>0 AND jl.credit>0)
        OR jl.debit::text IN ('NaN','Infinity','-Infinity') OR jl.credit::text IN ('NaN','Infinity','-Infinity')),true)
  ) q;
  SELECT count(*) INTO v_earlier FROM bmk.fiscal_periods fp
    WHERE fp.tenant_id=p_t AND fp.company_id=p_c AND fp.is_open AND fp.ends_on<v_start;
  SELECT count(*) INTO v_fx FROM bmk.fx_revaluation_runs rr WHERE rr.tenant_id=p_t AND rr.company_id=p_c
    AND rr.period_id=p_period AND rr.status IN ('SUBMITTED','APPROVED');
  RETURN jsonb_build_object('period_id',p_period,'starts_on',v_start,'ends_on',v_end,'is_open',v_open,
    'year_closed',v_year_closed,'pending_journals',v_pending,'posted_journals',v_posted,
    'invalid_posted_journals',v_bad,'misdated_posted_journals',v_misdated,
    'earlier_open_periods',v_earlier,'pending_fx_runs',v_fx,
    'automated_checks_pass',coalesce(v_open,false) AND NOT coalesce(v_year_closed,true)
      AND v_pending=0 AND v_bad=0 AND v_misdated=0 AND v_earlier=0 AND v_fx=0);
END $fn$;
REVOKE ALL ON FUNCTION bmk.period_close_snapshot(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_start_period_close(t uuid,c uuid,p_period uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make'); v_id uuid:=gen_random_uuid(); v_code text; v_snapshot jsonb;
  v_existing bmk.period_close_cases%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Close preparation denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  PERFORM 1 FROM bmk.companies co WHERE co.tenant_id=t AND co.id=c FOR UPDATE;
  v_snapshot:=bmk.period_close_snapshot(t,c,p_period);
  IF (v_snapshot->>'is_open')::boolean IS DISTINCT FROM true OR (v_snapshot->>'year_closed')::boolean IS DISTINCT FROM false
    THEN RAISE EXCEPTION 'Period is not open' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_existing FROM bmk.period_close_cases cc WHERE cc.tenant_id=t AND cc.company_id=c AND cc.period_id=p_period AND cc.status='OPEN';
  IF FOUND THEN
    IF v_existing.prepared_by=v_actor THEN RETURN v_existing.id; END IF;
    RAISE EXCEPTION 'Another preparer has an open close case' USING ERRCODE='22023';
  END IF;
  v_code:='CLOSE-'||v_id::text;
  INSERT INTO bmk.period_close_cases(tenant_id,company_id,id,code,display_code,period_id,prepared_by)
    VALUES(t,c,v_id,v_code,coalesce(bmk.next_display_code(t,c,'period_close'),v_code),p_period,v_actor);
  INSERT INTO bmk.period_close_tasks(tenant_id,company_id,case_id,task_code)
    SELECT t,c,v_id,task FROM unnest(ARRAY[
      'BANK_RECONCILIATION','AR_AP_RECONCILIATION','INVENTORY_VALUATION','FIXED_ASSETS_LEASES',
      'FX_REVALUATION','ACCRUALS_PREPAYMENTS','TAX_RECONCILIATION','INTERCOMPANY_RECONCILIATION',
      'LEDGER_AND_REPORT_REVIEW','POSTING_CUTOFF']) AS task;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'close.prepare','period_close',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_start_period_close(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_start_period_close(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_attest_period_close_task(t uuid,c uuid,p_case uuid,p_task text,p_evidence text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make'); v_case bmk.period_close_cases%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Close attestation denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  IF nullif(btrim(p_evidence),'') IS NULL OR length(p_evidence)>4000
    THEN RAISE EXCEPTION 'Evidence reference or justified not-applicable statement required (max 4000 chars)' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_case FROM bmk.period_close_cases cc WHERE cc.tenant_id=t AND cc.company_id=c AND cc.id=p_case FOR UPDATE;
  IF NOT FOUND OR v_case.status<>'OPEN' THEN RAISE EXCEPTION 'Open close case required' USING ERRCODE='42501'; END IF;
  UPDATE bmk.period_close_tasks SET evidence=p_evidence,attested_by=v_actor,attested_at=now()
    WHERE tenant_id=t AND company_id=c AND case_id=p_case AND task_code=p_task;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown checklist task' USING ERRCODE='22023'; END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'close.attest.'||p_task,'period_close',p_case,gen_random_uuid(),now());
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_attest_period_close_task(uuid,uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_attest_period_close_task(uuid,uuid,uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_review_period_close(t uuid,c uuid,p_case uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.check'); v_case bmk.period_close_cases%ROWTYPE; v_snapshot jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Close review denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO v_case FROM bmk.period_close_cases cc WHERE cc.tenant_id=t AND cc.company_id=c AND cc.id=p_case FOR UPDATE;
  IF NOT FOUND OR v_case.status<>'OPEN' OR v_case.prepared_by=v_actor THEN
    RAISE EXCEPTION 'Independent review of an open close case required' USING ERRCODE='42501'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.period_close_tasks ct WHERE ct.tenant_id=t AND ct.company_id=c AND ct.case_id=p_case AND ct.attested_by=v_actor)
    THEN RAISE EXCEPTION 'Reviewer must not attest any checklist task' USING ERRCODE='42501'; END IF;
  IF (SELECT count(*) FROM bmk.period_close_tasks ct WHERE ct.tenant_id=t AND ct.company_id=c AND ct.case_id=p_case AND ct.attested_by IS NOT NULL AND nullif(btrim(ct.evidence),'') IS NOT NULL)<>10
    THEN RAISE EXCEPTION 'Every checklist task requires evidence before review' USING ERRCODE='22023'; END IF;
  v_snapshot:=bmk.period_close_snapshot(t,c,v_case.period_id);
  IF (v_snapshot->>'automated_checks_pass')::boolean IS DISTINCT FROM true
    THEN RAISE EXCEPTION 'Automated close-readiness checks did not pass' USING ERRCODE='22023'; END IF;
  UPDATE bmk.period_close_cases SET status='REVIEWED',reviewed_by=v_actor,reviewed_at=now(),reviewed_snapshot=v_snapshot WHERE id=p_case;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'close.review','period_close',p_case,gen_random_uuid(),now());
  RETURN jsonb_build_object('case_id',p_case,'status','REVIEWED','period_locked',false,'snapshot',v_snapshot);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_review_period_close(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_review_period_close(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_period_close_workspace(t uuid,c uuid,p_period uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF coalesce(bmk.journal_actor(t,c,NULL,'ledger.read'),bmk.journal_actor(t,c,NULL,'journal.make'),
    bmk.journal_actor(t,c,NULL,'journal.check'),bmk.journal_actor(t,c,NULL,'journal.post')) IS NULL
    THEN RAISE EXCEPTION 'Close workspace access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  RETURN jsonb_build_object('current_snapshot',bmk.period_close_snapshot(t,c,p_period),
    'cases',coalesce((SELECT jsonb_agg(jsonb_build_object('id',cc.id,'code',cc.code,'display_code',cc.display_code,
      'status',cc.status,'prepared_by',cc.prepared_by,'prepared_at',cc.prepared_at,'reviewed_by',cc.reviewed_by,
      'reviewed_at',cc.reviewed_at,'reviewed_snapshot',cc.reviewed_snapshot,
      'tasks',coalesce((SELECT jsonb_agg(jsonb_build_object('code',ct.task_code,'evidence',ct.evidence,'attested_by',ct.attested_by,
      'attested_at',ct.attested_at) ORDER BY ct.task_code) FROM bmk.period_close_tasks ct
      WHERE ct.tenant_id=t AND ct.company_id=c AND ct.case_id=cc.id),'[]'::jsonb)) ORDER BY cc.prepared_at DESC)
      FROM bmk.period_close_cases cc WHERE cc.tenant_id=t AND cc.company_id=c AND cc.period_id=p_period),'[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_period_close_workspace(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_period_close_workspace(uuid,uuid,uuid) TO authenticated;
