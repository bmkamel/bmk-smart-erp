-- REVIEW CANDIDATE ONLY. Load from the rollback-only PostgreSQL regression.
-- Replaces the blocked direct-post opening-balance endpoint with a request lifecycle.
-- It persists request evidence only; approved balances are written through the shared
-- bmk.post_balanced_journal primitive, never through a second journal implementation.

CREATE UNIQUE INDEX IF NOT EXISTS opening_balance_fiscal_year_scope_uq
  ON bmk.fiscal_years(tenant_id, company_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS opening_balance_journal_scope_uq
  ON bmk.journal_entries(tenant_id, company_id, id);

CREATE TABLE IF NOT EXISTS bmk.opening_balance_requests (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  request_key uuid NOT NULL,
  fiscal_year_id uuid NOT NULL,
  period_id uuid NOT NULL,
  as_of date NOT NULL,
  lines jsonb NOT NULL,
  total numeric(24,8) NOT NULL CHECK (total > 0),
  status text NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','APPROVED','REJECTED','POSTED','CANCELLED')),
  requested_by uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid,
  approved_at timestamptz,
  rejected_by uuid,
  rejected_at timestamptz,
  rejection_reason text,
  posted_by uuid,
  posted_at timestamptz,
  journal_id uuid,
  cancelled_by uuid,
  cancelled_at timestamptz,
  cancellation_reason text,
  PRIMARY KEY (tenant_id, company_id, id),
  UNIQUE (tenant_id, company_id, request_key),
  UNIQUE (tenant_id, company_id, journal_id),
  FOREIGN KEY (tenant_id, company_id, fiscal_year_id)
    REFERENCES bmk.fiscal_years(tenant_id, company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, company_id, period_id)
    REFERENCES bmk.fiscal_periods(tenant_id, company_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, company_id, journal_id)
    REFERENCES bmk.journal_entries(tenant_id, company_id, id) ON DELETE RESTRICT
);
ALTER TABLE bmk.opening_balance_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bmk.opening_balance_requests FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS opening_balance_request_active_year_uq
  ON bmk.opening_balance_requests(tenant_id, company_id, fiscal_year_id)
  WHERE status IN ('SUBMITTED','APPROVED','POSTED');

-- Normalize and validate caller lines once at submission, approval, and posting.
-- Comparing this result detects changes to accounts, period, or balances while pending.
CREATE OR REPLACE FUNCTION bmk.opening_balance_snapshot(
  p_t uuid, p_c uuid, p_fiscal_year uuid, p_as_of date, p_lines jsonb,
  p_ignore_request uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_year bmk.fiscal_years%ROWTYPE;
  v_period bmk.fiscal_periods%ROWTYPE;
  v_decimals int;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_count int := 0;
  v_account uuid;
  v_dr_text text;
  v_cr_text text;
  v_dr numeric;
  v_cr numeric;
  v_line record;
  v_lines jsonb := '[]'::jsonb;
  v_seen uuid[] := ARRAY[]::uuid[];
BEGIN
  SELECT * INTO v_year FROM bmk.fiscal_years fy
    WHERE fy.tenant_id=p_t AND fy.company_id=p_c AND fy.id=p_fiscal_year;
  IF NOT FOUND OR v_year.closed OR p_as_of IS NULL
    THEN RAISE EXCEPTION 'Open fiscal year and date required' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_period FROM bmk.fiscal_periods fp
    WHERE fp.tenant_id=p_t AND fp.company_id=p_c AND fp.fiscal_year_id=p_fiscal_year
      AND fp.is_open AND p_as_of BETWEEN fp.starts_on AND fp.ends_on
    ORDER BY fp.starts_on LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No open period for the opening date' USING ERRCODE='22023'; END IF;
  -- A legacy posted opening journal may predate this request table. The old writer
  -- always recorded this audit action and a fixed journal description. Prevent a
  -- retry/new key from importing the same year twice; exclude this workflow's own
  -- request when approval/posting revalidates its immutable snapshot.
  IF EXISTS (
      SELECT 1 FROM bmk.audit_events ae
      JOIN bmk.journal_entries je ON je.tenant_id=ae.tenant_id AND je.company_id=ae.company_id
        AND je.id=ae.entity_id
      JOIN bmk.fiscal_periods old_fp ON old_fp.tenant_id=je.tenant_id
        AND old_fp.company_id=je.company_id AND old_fp.id=je.period_id
      WHERE ae.tenant_id=p_t AND ae.company_id=p_c AND old_fp.fiscal_year_id=p_fiscal_year
        AND ae.action='ledger.opening_balances' AND ae.entity_type='journal_entry'
    ) OR EXISTS (
      SELECT 1 FROM bmk.journal_entries je
      JOIN bmk.fiscal_periods old_fp ON old_fp.tenant_id=je.tenant_id
        AND old_fp.company_id=je.company_id AND old_fp.id=je.period_id
      WHERE je.tenant_id=p_t AND je.company_id=p_c AND old_fp.fiscal_year_id=p_fiscal_year
        AND je.status='POSTED' AND je.description='Opening balances'
        AND NOT EXISTS (SELECT 1 FROM bmk.opening_balance_requests r
          WHERE r.tenant_id=p_t AND r.company_id=p_c AND r.id=p_ignore_request AND r.journal_id=je.id)
    ) OR EXISTS (
      SELECT 1 FROM bmk.opening_balance_requests r WHERE r.tenant_id=p_t AND r.company_id=p_c
        AND r.fiscal_year_id=p_fiscal_year AND r.status='POSTED' AND r.id IS DISTINCT FROM p_ignore_request
    ) THEN
    RAISE EXCEPTION 'Opening balances already exist for this fiscal year' USING ERRCODE='22023';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array'
      OR jsonb_array_length(p_lines)<2 OR jsonb_array_length(p_lines)>500
    THEN RAISE EXCEPTION 'Opening balances require 2 to 500 lines' USING ERRCODE='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_decimals
    FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency
    WHERE co.tenant_id=p_t AND co.id=p_c;
  IF NOT FOUND OR v_decimals NOT BETWEEN 0 AND 8
    THEN RAISE EXCEPTION 'Company currency precision invalid' USING ERRCODE='22023'; END IF;

  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) AS x(value) LOOP
    IF jsonb_typeof(v_line.value)<>'object' THEN
      RAISE EXCEPTION 'Invalid opening balance line' USING ERRCODE='22023';
    END IF;
    v_account:=nullif(v_line.value->>'account_id','')::uuid;
    IF v_account IS NULL OR v_account=ANY(v_seen)
      THEN RAISE EXCEPTION 'Missing or duplicate opening balance account' USING ERRCODE='22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a
        WHERE a.tenant_id=p_t AND a.company_id=p_c AND a.id=v_account AND a.active AND a.is_postable
          AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts child
            WHERE child.tenant_id=p_t AND child.company_id=p_c AND child.parent_id=a.id))
      THEN RAISE EXCEPTION 'Opening balance account must be an active company leaf' USING ERRCODE='22023'; END IF;
    -- NULL, missing and JSON null are zero; malformed values fail the numeric cast.
    v_dr_text:=coalesce(nullif(v_line.value->>'debit',''),'0');
    v_cr_text:=coalesce(nullif(v_line.value->>'credit',''),'0');
    IF length(v_dr_text)>80 OR length(v_cr_text)>80
        OR v_dr_text !~ '^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$'
        OR v_cr_text !~ '^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$'
      THEN RAISE EXCEPTION 'Invalid opening balance decimal text' USING ERRCODE='22023'; END IF;
    v_dr:=v_dr_text::numeric;
    v_cr:=v_cr_text::numeric;
    IF v_dr::text IN ('NaN','Infinity','-Infinity') OR v_cr::text IN ('NaN','Infinity','-Infinity')
      OR v_dr<0 OR v_cr<0 OR (v_dr>0 AND v_cr>0) OR (v_dr=0 AND v_cr=0)
      OR v_dr<>round(v_dr,v_decimals) OR v_cr<>round(v_cr,v_decimals)
      THEN RAISE EXCEPTION 'Invalid opening balance amount or currency precision' USING ERRCODE='22023'; END IF;
    v_debit:=v_debit+v_dr; v_credit:=v_credit+v_cr;
    v_lines:=v_lines||jsonb_build_array(jsonb_build_object(
      'account_id',v_account,'debit',v_dr,'credit',v_cr));
    v_seen:=array_append(v_seen,v_account);
    v_count:=v_count+1;
  END LOOP;
  IF v_count<2 OR v_debit<=0 OR v_debit<>v_credit
    THEN RAISE EXCEPTION 'Opening balances must be positive and balanced' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('fiscal_year_id',p_fiscal_year,'period_id',v_period.id,
    'as_of',p_as_of,'lines',v_lines,'total',v_debit);
END $fn$;
REVOKE ALL ON FUNCTION bmk.opening_balance_snapshot(uuid,uuid,uuid,date,jsonb,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_request_opening_balances(
  t uuid,c uuid,p_fiscal_year_id uuid,p_as_of date,p_lines jsonb,p_request_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make');
  v_snapshot jsonb; v_row bmk.opening_balance_requests%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Opening balance maker access denied' USING ERRCODE='42501'; END IF;
  IF p_request_key IS NULL THEN RAISE EXCEPTION 'Idempotency key required' USING ERRCODE='22023'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO v_row FROM bmk.opening_balance_requests r
    WHERE r.tenant_id=t AND r.company_id=c AND r.request_key=p_request_key FOR UPDATE;
  IF FOUND THEN
    IF v_row.requested_by<>v_actor THEN
      RAISE EXCEPTION 'Idempotency key belongs to a different maker' USING ERRCODE='22023';
    END IF;
    v_snapshot:=bmk.opening_balance_snapshot(t,c,p_fiscal_year_id,p_as_of,p_lines,v_row.id);
    IF v_row.fiscal_year_id<>p_fiscal_year_id OR v_row.as_of<>p_as_of OR v_row.lines<>v_snapshot->'lines'
      THEN RAISE EXCEPTION 'Idempotency key already used for different request data' USING ERRCODE='22023'; END IF;
    IF v_row.status='CANCELLED' OR v_row.status='REJECTED'
      THEN RAISE EXCEPTION 'A completed request key cannot be reused' USING ERRCODE='22023'; END IF;
    RETURN jsonb_build_object('request_id',v_row.id,'status',v_row.status,'journal_id',v_row.journal_id);
  END IF;
  v_snapshot:=bmk.opening_balance_snapshot(t,c,p_fiscal_year_id,p_as_of,p_lines,NULL);
  INSERT INTO bmk.opening_balance_requests(tenant_id,company_id,request_key,fiscal_year_id,period_id,
    as_of,lines,total,requested_by)
    VALUES(t,c,p_request_key,p_fiscal_year_id,(v_snapshot->>'period_id')::uuid,p_as_of,
      v_snapshot->'lines',(v_snapshot->>'total')::numeric,v_actor)
    ON CONFLICT(tenant_id,company_id,request_key) DO NOTHING;
  SELECT * INTO v_row FROM bmk.opening_balance_requests r
    WHERE r.tenant_id=t AND r.company_id=c AND r.request_key=p_request_key FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Opening balance request was not saved' USING ERRCODE='40001'; END IF;
  IF v_row.requested_by<>v_actor OR v_row.fiscal_year_id<>p_fiscal_year_id
      OR v_row.as_of<>p_as_of OR v_row.lines<>v_snapshot->'lines'
    THEN RAISE EXCEPTION 'Idempotency key already used for different request data' USING ERRCODE='22023'; END IF;
  IF v_row.status='CANCELLED' OR v_row.status='REJECTED'
    THEN RAISE EXCEPTION 'A completed request key cannot be reused' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('request_id',v_row.id,'status',v_row.status,'journal_id',v_row.journal_id);
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_request_opening_balances(uuid,uuid,uuid,date,jsonb,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_request_opening_balances(uuid,uuid,uuid,date,jsonb,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_action_opening_balance_request(
  t uuid,c uuid,p_request_id uuid,p_action text,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_actor uuid; v_permission text; v_row bmk.opening_balance_requests%ROWTYPE;
  v_snapshot jsonb; v_journal uuid;
BEGIN
  v_permission:=CASE WHEN p_action IN ('approve','reject') THEN 'journal.check'
    WHEN p_action='cancel' THEN 'journal.make' WHEN p_action='post' THEN 'journal.post' END;
  IF v_permission IS NULL THEN RAISE EXCEPTION 'Unsupported opening balance action' USING ERRCODE='22023'; END IF;
  v_actor:=bmk.journal_actor(t,c,NULL,v_permission);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Opening balance action denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO v_row FROM bmk.opening_balance_requests r
    WHERE r.tenant_id=t AND r.company_id=c AND r.id=p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Opening balance request not found' USING ERRCODE='22023'; END IF;

  IF p_action='approve' OR p_action='reject' THEN
    IF v_row.status<>'SUBMITTED' OR v_row.requested_by=v_actor
      THEN RAISE EXCEPTION 'Independent checker required for submitted request' USING ERRCODE='42501'; END IF;
    IF p_action='reject' AND nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Rejection reason required' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM bmk.fiscal_periods fp JOIN bmk.fiscal_years fy
      ON fy.tenant_id=fp.tenant_id AND fy.company_id=fp.company_id AND fy.id=fp.fiscal_year_id
      WHERE fp.tenant_id=t AND fp.company_id=c AND fp.id=v_row.period_id AND fp.is_open AND NOT fy.closed FOR UPDATE OF fp,fy;
    IF NOT FOUND THEN RAISE EXCEPTION 'Opening period is no longer open' USING ERRCODE='22023'; END IF;
    v_snapshot:=bmk.opening_balance_snapshot(t,c,v_row.fiscal_year_id,v_row.as_of,v_row.lines,v_row.id);
    IF v_snapshot->'lines' IS DISTINCT FROM v_row.lines OR (v_snapshot->>'period_id')::uuid<>v_row.period_id
      THEN RAISE EXCEPTION 'Opening balance data or period changed' USING ERRCODE='22023'; END IF;
    IF p_action='approve' THEN
      UPDATE bmk.opening_balance_requests SET status='APPROVED',approved_by=v_actor,approved_at=now()
        WHERE tenant_id=t AND company_id=c AND id=v_row.id;
    ELSE
      UPDATE bmk.opening_balance_requests SET status='REJECTED',rejected_by=v_actor,rejected_at=now(),
        rejection_reason=btrim(p_reason) WHERE tenant_id=t AND company_id=c AND id=v_row.id;
    END IF;
  ELSIF p_action='cancel' THEN
    IF v_row.status NOT IN ('SUBMITTED','APPROVED') OR v_row.requested_by<>v_actor
        OR nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Only the maker can cancel a pending request with a reason' USING ERRCODE='42501'; END IF;
    UPDATE bmk.opening_balance_requests SET status='CANCELLED',cancelled_by=v_actor,cancelled_at=now(),
      cancellation_reason=btrim(p_reason) WHERE tenant_id=t AND company_id=c AND id=v_row.id;
  ELSE
    IF v_row.status='POSTED' AND v_row.journal_id IS NOT NULL
      THEN RETURN jsonb_build_object('request_id',v_row.id,'status','POSTED','journal_id',v_row.journal_id); END IF;
    IF v_row.status<>'APPROVED' OR v_row.requested_by=v_actor OR v_row.approved_by IS NULL OR v_row.approved_by=v_actor
      THEN RAISE EXCEPTION 'Independent poster and approved request required' USING ERRCODE='42501'; END IF;
    PERFORM 1 FROM bmk.fiscal_periods fp JOIN bmk.fiscal_years fy
      ON fy.tenant_id=fp.tenant_id AND fy.company_id=fp.company_id AND fy.id=fp.fiscal_year_id
      WHERE fp.tenant_id=t AND fp.company_id=c AND fp.id=v_row.period_id AND fp.is_open AND NOT fy.closed FOR UPDATE OF fp,fy;
    IF NOT FOUND THEN RAISE EXCEPTION 'Opening period is no longer open' USING ERRCODE='22023'; END IF;
    v_snapshot:=bmk.opening_balance_snapshot(t,c,v_row.fiscal_year_id,v_row.as_of,v_row.lines,v_row.id);
    IF v_snapshot->'lines' IS DISTINCT FROM v_row.lines OR (v_snapshot->>'period_id')::uuid<>v_row.period_id
      THEN RAISE EXCEPTION 'Opening balance data or period changed' USING ERRCODE='22023'; END IF;
    v_journal:=bmk.post_balanced_journal(t,c,NULL,v_row.period_id,v_row.as_of,'Opening balances',
      v_actor,'opening_balance_request',v_row.id,v_row.lines);
    UPDATE bmk.opening_balance_requests SET status='POSTED',posted_by=v_actor,posted_at=now(),journal_id=v_journal
      WHERE tenant_id=t AND company_id=c AND id=v_row.id;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'opening_balance.'||p_action,'opening_balance_request',v_row.id,gen_random_uuid(),now());
  SELECT * INTO v_row FROM bmk.opening_balance_requests r WHERE r.tenant_id=t AND r.company_id=c AND r.id=p_request_id;
  RETURN jsonb_build_object('request_id',v_row.id,'status',v_row.status,'journal_id',v_row.journal_id);
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_action_opening_balance_request(uuid,uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_action_opening_balance_request(uuid,uuid,uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_opening_balance_workspace(t uuid,c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_maker uuid:=bmk.journal_actor(t,c,NULL,'journal.make');
  v_checker uuid:=bmk.journal_actor(t,c,NULL,'journal.check');
  v_poster uuid:=bmk.journal_actor(t,c,NULL,'journal.post');
  v_reader uuid:=bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF coalesce(v_reader,v_maker,v_checker,v_poster) IS NULL
    THEN RAISE EXCEPTION 'Opening balance workspace access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  RETURN jsonb_build_object(
    'permissions',jsonb_build_object('request',v_maker IS NOT NULL),
    'requests',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',r.id,'fiscal_year_id',r.fiscal_year_id,'period_id',r.period_id,'as_of',r.as_of,
      'status',r.status,'total',r.total::text,'requested_at',r.requested_at,
      'approved_at',r.approved_at,'posted_at',r.posted_at,'journal_id',r.journal_id,
      'can_approve',r.status='SUBMITTED' AND v_checker IS NOT NULL AND r.requested_by<>v_checker,
      'can_reject',r.status='SUBMITTED' AND v_checker IS NOT NULL AND r.requested_by<>v_checker,
      'can_cancel',r.status IN ('SUBMITTED','APPROVED') AND v_maker IS NOT NULL AND r.requested_by=v_maker,
      'can_post',r.status='APPROVED' AND v_poster IS NOT NULL AND r.requested_by<>v_poster
        AND r.approved_by IS NOT NULL AND r.approved_by<>v_poster)
      ORDER BY r.requested_at DESC) FROM (SELECT * FROM bmk.opening_balance_requests rr
        WHERE rr.tenant_id=t AND rr.company_id=c ORDER BY rr.requested_at DESC LIMIT 200) r), '[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_opening_balance_workspace(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_opening_balance_workspace(uuid,uuid) TO authenticated;

-- Disable the unsafe one-actor writer only within this review-only candidate.
REVOKE ALL ON FUNCTION public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb) FROM PUBLIC, anon, authenticated;
