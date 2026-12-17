-- Governed maker/checker/poster path for depreciation, disposal, recurring
-- journals and treasury receipts/payments, whose direct single-actor RPCs were
-- revoked in 0060 (treasury direct posters are revoked here). Lines are
-- maker-prepared, server-validated (active postable company accounts, >=2
-- lines, exactly balanced, positive), snapshot-frozen, and posted only by a
-- distinct poster via bmk.post_balanced_journal. Also adds the governed bank
-- statement import/match write path promised by 0066 (scoped, no journal).
CREATE TABLE IF NOT EXISTS bmk.governed_posting_requests (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('depreciation','disposal','recurring','treasury_receipt','treasury_payment')),
  period_id uuid NOT NULL, posting_date date NOT NULL, description text NOT NULL,
  lines jsonb NOT NULL, status text NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','APPROVED','REJECTED','POSTED','CANCELLED')),
  requested_by uuid NOT NULL, requested_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid, approved_at timestamptz, rejected_by uuid, rejected_at timestamptz,
  rejection_reason text, posted_by uuid, posted_at timestamptz, journal_id uuid UNIQUE,
  cancelled_by uuid, cancelled_at timestamptz, cancellation_reason text,
  CONSTRAINT governed_posting_requests_period_fkey
    FOREIGN KEY (tenant_id, company_id, period_id)
    REFERENCES bmk.fiscal_periods(tenant_id, company_id, id) ON DELETE RESTRICT
);
ALTER TABLE bmk.governed_posting_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bmk.governed_posting_requests FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION bmk.validate_governed_lines(p_t uuid,p_c uuid,p_lines jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE x jsonb; v_d numeric:=0; v_c numeric:=0; v_n int:=0;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines)<2
    THEN RAISE EXCEPTION 'At least two journal lines required' USING ERRCODE='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_n:=v_n+1;
    IF coalesce((x->>'debit')::numeric,0)<0 OR coalesce((x->>'credit')::numeric,0)<0
       OR (coalesce((x->>'debit')::numeric,0)=0)=(coalesce((x->>'credit')::numeric,0)=0)
      THEN RAISE EXCEPTION 'Each line needs exactly one positive side' USING ERRCODE='22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c
        AND a.id=(x->>'account_id')::uuid AND a.active AND a.is_postable)
      THEN RAISE EXCEPTION 'Active postable company account required' USING ERRCODE='22023'; END IF;
    v_d:=v_d+coalesce((x->>'debit')::numeric,0); v_c:=v_c+coalesce((x->>'credit')::numeric,0);
  END LOOP;
  IF v_d<=0 OR v_d<>v_c THEN RAISE EXCEPTION 'Journal lines must balance exactly' USING ERRCODE='22023'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION bmk.validate_governed_lines(uuid,uuid,jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_request_governed_posting(
  t uuid,c uuid,p_kind text,p_period_id uuid,p_date date,p_description text,p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make'); r bmk.governed_posting_requests%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Maker access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  IF p_kind NOT IN ('depreciation','disposal','recurring','treasury_receipt','treasury_payment')
    THEN RAISE EXCEPTION 'Invalid governed posting kind' USING ERRCODE='22023'; END IF;
  IF nullif(btrim(p_description),'') IS NULL THEN RAISE EXCEPTION 'Description required' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM bmk.fiscal_periods f JOIN bmk.fiscal_years y ON y.id=f.fiscal_year_id
    AND y.tenant_id=f.tenant_id AND y.company_id=f.company_id
    WHERE f.tenant_id=t AND f.company_id=c AND f.id=p_period_id AND f.is_open AND NOT y.closed
      AND p_date BETWEEN f.starts_on AND f.ends_on;
  IF NOT FOUND THEN RAISE EXCEPTION 'Open fiscal period containing posting date required' USING ERRCODE='22023'; END IF;
  PERFORM bmk.validate_governed_lines(t,c,p_lines);
  INSERT INTO bmk.governed_posting_requests(tenant_id,company_id,kind,period_id,posting_date,description,lines,requested_by)
    VALUES(t,c,p_kind,p_period_id,p_date,btrim(p_description),p_lines,v_actor) RETURNING * INTO r;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'governed_posting.submit','governed_posting_request',r.id,gen_random_uuid(),now());
  RETURN jsonb_build_object('status',r.status,'request_id',r.id,'kind',r.kind);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_request_governed_posting(uuid,uuid,text,uuid,date,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_request_governed_posting(uuid,uuid,text,uuid,date,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_action_governed_posting(
  t uuid,c uuid,p_request uuid,p_action text,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_perm text; v_actor uuid; r bmk.governed_posting_requests%ROWTYPE; v_journal uuid;
BEGIN
  v_perm:=CASE p_action WHEN 'approve' THEN 'journal.check' WHEN 'reject' THEN 'journal.check'
    WHEN 'cancel' THEN 'journal.make' WHEN 'post' THEN 'journal.post' ELSE NULL END;
  IF v_perm IS NULL THEN RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023'; END IF;
  v_actor:=bmk.journal_actor(t,c,NULL,v_perm);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Action denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO r FROM bmk.governed_posting_requests rr
    WHERE rr.tenant_id=t AND rr.company_id=c AND rr.id=p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE='42501'; END IF;
  IF p_action='approve' THEN
    IF r.status<>'SUBMITTED' OR r.requested_by=v_actor
      THEN RAISE EXCEPTION 'Independent checker required' USING ERRCODE='42501'; END IF;
    PERFORM bmk.validate_governed_lines(t,c,r.lines);
    UPDATE bmk.governed_posting_requests SET status='APPROVED',approved_by=v_actor,approved_at=now() WHERE id=r.id;
  ELSIF p_action='reject' THEN
    IF r.status<>'SUBMITTED' OR r.requested_by=v_actor OR nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Independent checker and reason required' USING ERRCODE='42501'; END IF;
    UPDATE bmk.governed_posting_requests SET status='REJECTED',rejected_by=v_actor,rejected_at=now(),rejection_reason=btrim(p_reason) WHERE id=r.id;
  ELSIF p_action='cancel' THEN
    IF r.status NOT IN ('SUBMITTED','APPROVED') OR r.requested_by<>v_actor OR nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Only maker may cancel with reason' USING ERRCODE='42501'; END IF;
    UPDATE bmk.governed_posting_requests SET status='CANCELLED',cancelled_by=v_actor,cancelled_at=now(),cancellation_reason=btrim(p_reason) WHERE id=r.id;
  ELSE
    IF r.status='POSTED' AND r.posted_by=v_actor
      THEN RETURN jsonb_build_object('status','POSTED','request_id',r.id,'journal_id',r.journal_id); END IF;
    IF r.status<>'APPROVED' OR r.requested_by=v_actor OR r.approved_by IS NULL OR r.approved_by=v_actor
      THEN RAISE EXCEPTION 'Independent poster and approved request required' USING ERRCODE='42501'; END IF;
    PERFORM bmk.validate_governed_lines(t,c,r.lines);
    v_journal:=bmk.post_balanced_journal(t,c,NULL,r.period_id,r.posting_date,r.description,
      v_actor,'governed_'||r.kind,r.id,r.lines);
    UPDATE bmk.governed_posting_requests SET status='POSTED',posted_by=v_actor,posted_at=now(),journal_id=v_journal WHERE id=r.id;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'governed_posting.'||p_action,'governed_posting_request',r.id,gen_random_uuid(),now());
  SELECT * INTO r FROM bmk.governed_posting_requests rr WHERE rr.id=p_request AND rr.tenant_id=t AND rr.company_id=c;
  RETURN jsonb_build_object('status',r.status,'request_id',r.id,'journal_id',r.journal_id);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_action_governed_posting(uuid,uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_action_governed_posting(uuid,uuid,uuid,text,text) TO authenticated;

-- Governed bank statement import/match: explicit company scope (0066 rule),
-- no direct table writes, matching only to journal lines of same company.
CREATE OR REPLACE FUNCTION public.bmk_import_bank_statement_lines(
  p_company uuid,p_cash_account uuid,p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE x jsonb; v_n int:=0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.bank_statement_company_accessible(p_company)
    THEN RAISE EXCEPTION 'Company scope denied' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.cash_accounts ca WHERE ca.id=p_cash_account AND ca.company_id=p_company AND ca.is_active)
    THEN RAISE EXCEPTION 'Active cash account of company required' USING ERRCODE='22023'; END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines)=0
    THEN RAISE EXCEPTION 'Statement lines required' USING ERRCODE='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    IF coalesce((x->>'amount')::numeric,0)=0 OR (x->>'txn_date') IS NULL
      THEN RAISE EXCEPTION 'Each line needs date and non-zero amount' USING ERRCODE='22023'; END IF;
    INSERT INTO public.bank_statement_lines(company_id,cash_account_id,txn_date,description,reference,amount)
      VALUES(p_company,p_cash_account,(x->>'txn_date')::date,coalesce(x->>'description',''),x->>'reference',(x->>'amount')::numeric);
    v_n:=v_n+1;
  END LOOP;
  RETURN jsonb_build_object('imported',v_n);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_import_bank_statement_lines(uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_import_bank_statement_lines(uuid,uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_match_bank_statement_line(
  p_company uuid,p_line uuid,p_journal_line uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF auth.uid() IS NULL OR NOT public.bank_statement_company_accessible(p_company)
    THEN RAISE EXCEPTION 'Company scope denied' USING ERRCODE='42501'; END IF;
  IF p_journal_line IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.journal_lines jl JOIN public.journal_entries je ON je.id=jl.entry_id
      WHERE jl.id=p_journal_line AND je.company_id=p_company)
    THEN RAISE EXCEPTION 'Journal line of same company required' USING ERRCODE='22023'; END IF;
  UPDATE public.bank_statement_lines SET matched_line_id=p_journal_line
    WHERE id=p_line AND company_id=p_company;
  IF NOT FOUND THEN RAISE EXCEPTION 'Statement line not found in company scope' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object('matched',p_journal_line IS NOT NULL,'line_id',p_line);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_match_bank_statement_line(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_match_bank_statement_line(uuid,uuid,uuid) TO authenticated;

-- Treasury direct single-actor posters close; use governed requests instead.
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_post_ar_receipt(uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_post_ap_payment(uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
