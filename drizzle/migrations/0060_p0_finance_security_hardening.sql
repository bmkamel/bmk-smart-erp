-- Managed, additive P0 security hardening for BMK finance APIs.
-- Deploy only through the owner-approved Lovable Cloud migration workflow.
-- Legacy automatic writers stay blocked until governed maker/checker/poster APIs are used.

-- -----------------------------------------------------------------------------
-- TRIAL SIGNUP POLICY
-- -----------------------------------------------------------------------------
-- The live signing RPC needs an owner-reviewed managed migration before production adoption.
-- Keep the public RPC signature intact while making trial policy server-authoritative and fail closed.
CREATE OR REPLACE FUNCTION public.bmk_signup_group(p_tenant_code text, p_tenant_name text, p_group_code text, p_group_name text, p_name_ar text, p_name_en text, p_country text, p_currency text, p_email text, p_phone text, p_trial_days integer, p_modules text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid uuid := auth.uid(); v_user uuid; v_tenant uuid; v_group uuid; mc text;
        v_days int; v_ccy text; v_company uuid; v_branch uuid; v_year int := extract(year FROM current_date)::int;
        v_gdisp text; v_cdisp text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  IF NOT public.bmk_public_signup_enabled() THEN RAISE EXCEPTION 'Public signup is disabled' USING errcode='42501'; END IF;
  IF EXISTS (
    SELECT 1 FROM bmk.role_assignments ra JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    WHERE ui.auth_user_id = v_uid AND ra.role_code IN ('group_admin','company_admin')
  ) THEN RAISE EXCEPTION 'This account already has a group' USING errcode='42501'; END IF;

  -- p_trial_days remains in the public signature for compatibility; the platform policy is authoritative.
  v_days := coalesce((SELECT default_trial_days FROM bmk.platform_settings WHERE id), 90);
  IF v_days < 1 OR v_days > 365 THEN RAISE EXCEPTION 'Invalid platform trial policy' USING errcode='22023'; END IF;

  IF p_modules IS NULL OR cardinality(p_modules) = 0 OR array_position(p_modules, NULL::text) IS NOT NULL THEN
    RAISE EXCEPTION 'Select at least one active module for the trial' USING errcode='22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(p_modules) AS requested_module(code)
    WHERE NOT EXISTS (
      SELECT 1 FROM bmk.modules m WHERE m.code = requested_module.code AND m.active
    )
  ) THEN
    RAISE EXCEPTION 'Unknown or inactive trial module' USING errcode='22023';
  END IF;

  -- Company country and functional currency are explicit setup decisions.
  IF nullif(btrim(p_country),'') IS NULL THEN
    RAISE EXCEPTION 'Select a country' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.countries WHERE code=upper(btrim(p_country)) AND active) THEN
    RAISE EXCEPTION 'Unknown or inactive country %', p_country USING errcode='22023'; END IF;
  IF nullif(btrim(p_currency),'') IS NULL THEN
    RAISE EXCEPTION 'Select a base currency' USING errcode='22023'; END IF;
  v_ccy := upper(btrim(p_currency));
  IF NOT EXISTS (SELECT 1 FROM bmk.currencies WHERE code=v_ccy AND active) THEN
    RAISE EXCEPTION 'Unknown or inactive currency %', v_ccy USING errcode='22023'; END IF;

  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id = v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id, display_name) VALUES (gen_random_uuid(),
      coalesce(nullif(p_name_en,''), nullif(split_part(coalesce(p_email,''),'@',1),''),'Group Admin'))
      RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id, user_id) VALUES (v_uid, v_user);
  END IF;

  INSERT INTO bmk.tenants(id,code,name) VALUES (gen_random_uuid(),p_tenant_code,p_tenant_name) RETURNING id INTO v_tenant;
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES (v_tenant,gen_random_uuid(),p_group_code,p_group_name) RETURNING id INTO v_group;

  -- multilingual names for tenant + group
  PERFORM bmk.set_translations(v_tenant,'tenant',v_tenant,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  PERFORM bmk.set_translations(v_tenant,'group', v_group, 'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));

  INSERT INTO bmk.tenant_settings(tenant_id,country_code,contact_email,contact_phone,presentation_currency)
    VALUES (v_tenant, upper(btrim(p_country)), nullif(p_email,''), nullif(p_phone,''), v_ccy)
    ON CONFLICT (tenant_id) DO UPDATE SET country_code=excluded.country_code, presentation_currency=excluded.presentation_currency;
  INSERT INTO bmk.tenant_subscriptions(tenant_id,id,starts_on,ends_on,status,is_trial,plan,created_by)
    VALUES (v_tenant,gen_random_uuid(),current_date,current_date + (v_days - 1),'ACTIVE',true,'TRIAL',v_user);

  -- Enable only the explicitly selected active modules.
  FOR mc IN SELECT code FROM bmk.modules WHERE active
            AND code = ANY(p_modules) LOOP
    INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES (v_tenant,mc,true)
      ON CONFLICT (tenant_id,module_code) DO UPDATE SET enabled=true;
  END LOOP;

  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (v_tenant,v_user,true) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
    VALUES (gen_random_uuid(),v_tenant,v_user,'group_admin',v_group,NULL,NULL);

  INSERT INTO bmk.currencies(code,decimals) VALUES (v_ccy,2) ON CONFLICT (code) DO NOTHING;
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
    VALUES (v_tenant,gen_random_uuid(),v_group,'MAIN',coalesce(nullif(p_name_en,''),p_group_name)||' — Main Company',v_ccy) RETURNING id INTO v_company;
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES (v_tenant,v_company,gen_random_uuid(),'MAIN','Head Office') RETURNING id INTO v_branch;
  PERFORM bmk.set_translations(v_tenant,'company',v_company,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));

  -- cosmetic display codes (fall back to internal code when no scheme configured yet)
  v_gdisp := bmk.next_display_code(v_tenant,NULL,'group');
  IF v_gdisp IS NOT NULL THEN UPDATE bmk.business_groups SET display_code=v_gdisp WHERE id=v_group; END IF;
  v_cdisp := bmk.next_display_code(v_tenant,v_company,'company');
  IF v_cdisp IS NOT NULL THEN UPDATE bmk.companies SET display_code=v_cdisp WHERE id=v_company; END IF;

  INSERT INTO bmk.tenant_currencies(tenant_id,currency_code) VALUES (v_tenant,v_ccy) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
  SELECT gen_random_uuid(),v_tenant,v_user,rc,NULL,v_company,NULL
  FROM (VALUES ('company_admin'),('journal_maker'),('journal_checker'),('journal_poster'),('ledger_reader')) AS r(rc);
  PERFORM public.bmk_seed_accounts(v_tenant, v_company);
  PERFORM public.bmk_setup_fiscal_year(v_tenant, v_company, 'FY'||v_year, make_date(v_year,1,1), make_date(v_year,12,31));

  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (v_tenant,gen_random_uuid(),NULL,NULL,v_user,'trial.signup','tenant',v_tenant,gen_random_uuid(),now());
  RETURN v_tenant;
END; $function$;

-- -----------------------------------------------------------------------------
-- LEASE MAKER/CHECKER/POSTER WORKFLOW
-- -----------------------------------------------------------------------------
-- Replaces direct lease auto-posting with a distinct maker -> checker -> poster flow.

CREATE TABLE IF NOT EXISTS bmk.lease_posting_requests (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lease_id uuid NOT NULL REFERENCES bmk.leases(id) ON DELETE RESTRICT,
  period_id uuid NOT NULL,
  schedule_period_no int NOT NULL,
  cash_account_id uuid,
  snapshot jsonb NOT NULL,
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
  journal_id uuid UNIQUE,
  cancelled_by uuid,
  cancelled_at timestamptz,
  cancellation_reason text,
  CONSTRAINT lease_posting_requests_period_fkey
    FOREIGN KEY (tenant_id, company_id, period_id)
    REFERENCES bmk.fiscal_periods(tenant_id, company_id, id) ON DELETE RESTRICT
);
ALTER TABLE bmk.lease_posting_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bmk.lease_posting_requests FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS lease_posting_request_active_uq
  ON bmk.lease_posting_requests(tenant_id,company_id,lease_id,period_id)
  WHERE status IN ('SUBMITTED','APPROVED','POSTED');

-- Private snapshot is read only and re-evaluated at both approval and posting.
CREATE OR REPLACE FUNCTION bmk.lease_posting_snapshot(
  p_t uuid,p_c uuid,p_lease uuid,p_period uuid,p_cash_account uuid,p_schedule_period_no int DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  l bmk.leases%ROWTYPE; s bmk.lease_schedule%ROWTYPE; fp bmk.fiscal_periods%ROWTYPE;
BEGIN
  SELECT * INTO l FROM bmk.leases ll
    WHERE ll.tenant_id=p_t AND ll.company_id=p_c AND ll.id=p_lease AND ll.status='ACTIVE';
  IF NOT FOUND THEN RAISE EXCEPTION 'Active lease not found' USING ERRCODE='22023'; END IF;

  SELECT f.* INTO fp FROM bmk.fiscal_periods f
    JOIN bmk.fiscal_years y ON y.id=f.fiscal_year_id AND y.tenant_id=f.tenant_id AND y.company_id=f.company_id
    WHERE f.tenant_id=p_t AND f.company_id=p_c AND f.id=p_period AND f.is_open AND NOT y.closed;
  IF NOT FOUND THEN RAISE EXCEPTION 'Open fiscal period not found' USING ERRCODE='22023'; END IF;

  IF p_schedule_period_no IS NULL THEN
    SELECT * INTO s FROM bmk.lease_schedule ls
      WHERE ls.tenant_id=p_t AND ls.company_id=p_c AND ls.lease_id=p_lease
        AND NOT EXISTS (SELECT 1 FROM bmk.lease_postings lp
          WHERE lp.tenant_id=p_t AND lp.company_id=p_c AND lp.lease_id=p_lease
            AND lp.schedule_period_no=ls.period_no)
      ORDER BY ls.period_no LIMIT 1;
  ELSE
    SELECT * INTO s FROM bmk.lease_schedule ls
      WHERE ls.tenant_id=p_t AND ls.company_id=p_c AND ls.lease_id=p_lease
        AND ls.period_no=p_schedule_period_no
        AND NOT EXISTS (SELECT 1 FROM bmk.lease_postings lp
          WHERE lp.tenant_id=p_t AND lp.company_id=p_c AND lp.lease_id=p_lease
            AND lp.schedule_period_no=ls.period_no);
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'No unposted lease schedule period remains' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.lease_postings lp
      WHERE lp.tenant_id=p_t AND lp.company_id=p_c AND lp.lease_id=p_lease AND lp.period_id=p_period)
    THEN RAISE EXCEPTION 'Lease already posted in this fiscal period' USING ERRCODE='22023'; END IF;

  IF s.interest>0 AND (l.interest_expense_account_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c
        AND a.id=l.interest_expense_account_id AND a.active AND a.is_postable))
    THEN RAISE EXCEPTION 'Active postable interest account required' USING ERRCODE='22023'; END IF;
  IF s.principal<>0 AND (l.lease_liability_account_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c
        AND a.id=l.lease_liability_account_id AND a.active AND a.is_postable))
    THEN RAISE EXCEPTION 'Active postable lease liability account required' USING ERRCODE='22023'; END IF;
  IF s.rou_amortization>0 AND (l.amortization_expense_account_id IS NULL OR l.rou_asset_account_id IS NULL
      OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c
        AND a.id=l.amortization_expense_account_id AND a.active AND a.is_postable)
      OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c
        AND a.id=l.rou_asset_account_id AND a.active AND a.is_postable))
    THEN RAISE EXCEPTION 'Active postable amortization and ROU accounts required' USING ERRCODE='22023'; END IF;
  IF s.payment>0 AND (p_cash_account IS NULL OR NOT EXISTS (
      SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c
        AND a.id=p_cash_account AND a.active AND a.is_postable))
    THEN RAISE EXCEPTION 'Active postable cash account required' USING ERRCODE='22023'; END IF;

  RETURN jsonb_build_object(
    'lease',to_jsonb(l),'schedule',to_jsonb(s),'period',to_jsonb(fp),
    'schedule_period_no',s.period_no,'cash_account_id',p_cash_account);
END $fn$;
REVOKE ALL ON FUNCTION bmk.lease_posting_snapshot(uuid,uuid,uuid,uuid,uuid,int) FROM PUBLIC, anon, authenticated;

-- New submit-only endpoint; posting remains unavailable until separately checked and posted.
CREATE OR REPLACE FUNCTION public.bmk_request_lease_period(t uuid,c uuid,p_lease uuid,p_period_id uuid,p_cash_account uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make');
  v_snapshot jsonb; v_schedule_no int; v_request bmk.lease_posting_requests%ROWTYPE; v_journal uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Lease maker access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  PERFORM bmk.require_module(t,c,'gl');
  PERFORM 1 FROM bmk.companies co WHERE co.tenant_id=t AND co.id=c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Company scope denied' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM bmk.leases l WHERE l.tenant_id=t AND l.company_id=c AND l.id=p_lease FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lease not found' USING ERRCODE='22023'; END IF;

  SELECT lp.journal_id INTO v_journal FROM bmk.lease_postings lp
    WHERE lp.tenant_id=t AND lp.company_id=c AND lp.lease_id=p_lease AND lp.period_id=p_period_id;
  IF FOUND THEN RETURN jsonb_build_object('status','POSTED','journal_id',v_journal); END IF;
  SELECT * INTO v_request FROM bmk.lease_posting_requests r
    WHERE r.tenant_id=t AND r.company_id=c AND r.lease_id=p_lease AND r.period_id=p_period_id
      AND r.status IN ('SUBMITTED','APPROVED','POSTED') FOR UPDATE;
  IF FOUND THEN
    IF v_request.requested_by<>v_actor THEN
      RAISE EXCEPTION 'An active lease posting request already exists' USING ERRCODE='42501';
    END IF;
    RETURN jsonb_build_object('status',v_request.status,'request_id',v_request.id,
      'schedule_period_no',v_request.schedule_period_no,'journal_id',v_request.journal_id);
  END IF;

  v_snapshot:=bmk.lease_posting_snapshot(t,c,p_lease,p_period_id,p_cash_account,NULL);
  v_schedule_no:=(v_snapshot->>'schedule_period_no')::int;
  INSERT INTO bmk.lease_posting_requests(tenant_id,company_id,lease_id,period_id,schedule_period_no,
    cash_account_id,snapshot,requested_by)
    VALUES(t,c,p_lease,p_period_id,v_schedule_no,p_cash_account,v_snapshot,v_actor)
    RETURNING * INTO v_request;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'lease.submit','lease_posting_request',v_request.id,gen_random_uuid(),now());
  RETURN jsonb_build_object('status',v_request.status,'request_id',v_request.id,'schedule_period_no',v_schedule_no);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_request_lease_period(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_request_lease_period(uuid,uuid,uuid,uuid,uuid) TO authenticated;

-- The old RPC must no longer permit a direct posted journal.
CREATE OR REPLACE FUNCTION public.bmk_post_lease_period(t uuid,c uuid,p_lease uuid,p_period_id uuid,p_cash_account uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  RAISE EXCEPTION 'Direct lease posting is disabled; submit a request for independent approval' USING ERRCODE='42501';
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_post_lease_period(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

-- approve/reject require journal.check, cancel requires original maker, post requires distinct journal.post.
CREATE OR REPLACE FUNCTION public.bmk_action_lease_posting_request(
  t uuid,c uuid,p_request uuid,p_action text,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_permission text; v_actor uuid; r bmk.lease_posting_requests%ROWTYPE;
  l bmk.leases%ROWTYPE; s bmk.lease_schedule%ROWTYPE; fp bmk.fiscal_periods%ROWTYPE;
  v_snapshot jsonb; v_journal uuid; v_lines jsonb:='[]'::jsonb;
BEGIN
  v_permission:=CASE p_action WHEN 'approve' THEN 'journal.check'
    WHEN 'reject' THEN 'journal.check' WHEN 'cancel' THEN 'journal.make'
    WHEN 'post' THEN 'journal.post' ELSE NULL END;
  IF v_permission IS NULL THEN RAISE EXCEPTION 'Invalid lease posting action' USING ERRCODE='22023'; END IF;
  v_actor:=bmk.journal_actor(t,c,NULL,v_permission);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Lease posting action denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  PERFORM bmk.require_module(t,c,'gl');
  PERFORM 1 FROM bmk.companies co WHERE co.tenant_id=t AND co.id=c FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Company scope denied' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM bmk.lease_posting_requests rr
    WHERE rr.tenant_id=t AND rr.company_id=c AND rr.id=p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lease posting request not found' USING ERRCODE='42501'; END IF;

  IF p_action='approve' THEN
    IF r.status<>'SUBMITTED' OR r.requested_by=v_actor
      THEN RAISE EXCEPTION 'Independent checker required for a submitted request' USING ERRCODE='42501'; END IF;
    PERFORM 1 FROM bmk.leases ll WHERE ll.tenant_id=t AND ll.company_id=c AND ll.id=r.lease_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lease not found' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM bmk.lease_schedule ls WHERE ls.tenant_id=t AND ls.company_id=c
      AND ls.lease_id=r.lease_id AND ls.period_no=r.schedule_period_no FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lease schedule period not found' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM bmk.fiscal_periods ff WHERE ff.tenant_id=t AND ff.company_id=c AND ff.id=r.period_id AND ff.is_open FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Period is no longer open' USING ERRCODE='22023'; END IF;
    v_snapshot:=bmk.lease_posting_snapshot(t,c,r.lease_id,r.period_id,r.cash_account_id,r.schedule_period_no);
    IF v_snapshot IS DISTINCT FROM r.snapshot THEN
      RAISE EXCEPTION 'Lease terms or schedule changed; cancel and submit again' USING ERRCODE='22023';
    END IF;
    UPDATE bmk.lease_posting_requests SET status='APPROVED',approved_by=v_actor,approved_at=now() WHERE id=r.id;
  ELSIF p_action='reject' THEN
    IF r.status<>'SUBMITTED' OR r.requested_by=v_actor OR nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Independent checker and rejection reason required' USING ERRCODE='42501'; END IF;
    UPDATE bmk.lease_posting_requests SET status='REJECTED',rejected_by=v_actor,rejected_at=now(),
      rejection_reason=btrim(p_reason) WHERE id=r.id;
  ELSIF p_action='cancel' THEN
    IF r.status NOT IN ('SUBMITTED','APPROVED') OR r.requested_by<>v_actor OR nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Only the maker may cancel an unposted request with a reason' USING ERRCODE='42501'; END IF;
    UPDATE bmk.lease_posting_requests SET status='CANCELLED',cancelled_by=v_actor,cancelled_at=now(),
      cancellation_reason=btrim(p_reason) WHERE id=r.id;
  ELSE
    IF r.status='POSTED' AND r.posted_by=v_actor
      THEN RETURN jsonb_build_object('status','POSTED','request_id',r.id,'journal_id',r.journal_id); END IF;
    IF r.status<>'APPROVED' OR r.requested_by=v_actor OR r.approved_by IS NULL OR r.approved_by=v_actor
      THEN RAISE EXCEPTION 'Independent poster and approved request required' USING ERRCODE='42501'; END IF;
    PERFORM 1 FROM bmk.leases ll WHERE ll.tenant_id=t AND ll.company_id=c AND ll.id=r.lease_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lease not found' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM bmk.fiscal_periods ff WHERE ff.tenant_id=t AND ff.company_id=c AND ff.id=r.period_id AND ff.is_open FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Period is no longer open' USING ERRCODE='22023'; END IF;
    PERFORM 1 FROM bmk.lease_schedule ls WHERE ls.tenant_id=t AND ls.company_id=c
      AND ls.lease_id=r.lease_id AND ls.period_no=r.schedule_period_no FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Lease schedule period not found' USING ERRCODE='22023'; END IF;
    v_snapshot:=bmk.lease_posting_snapshot(t,c,r.lease_id,r.period_id,r.cash_account_id,r.schedule_period_no);
    IF v_snapshot IS DISTINCT FROM r.snapshot
      THEN RAISE EXCEPTION 'Lease terms or schedule changed; cancel and submit again' USING ERRCODE='22023'; END IF;
    SELECT * INTO l FROM bmk.leases ll WHERE ll.tenant_id=t AND ll.company_id=c AND ll.id=r.lease_id AND ll.status='ACTIVE';
    SELECT * INTO s FROM bmk.lease_schedule ls WHERE ls.tenant_id=t AND ls.company_id=c
      AND ls.lease_id=r.lease_id AND ls.period_no=r.schedule_period_no FOR UPDATE;
    SELECT * INTO fp FROM bmk.fiscal_periods ff WHERE ff.tenant_id=t AND ff.company_id=c AND ff.id=r.period_id;
    IF EXISTS (SELECT 1 FROM bmk.lease_postings lp WHERE lp.tenant_id=t AND lp.company_id=c
      AND lp.lease_id=r.lease_id AND (lp.period_id=r.period_id OR lp.schedule_period_no=r.schedule_period_no))
      THEN RAISE EXCEPTION 'Lease schedule period was already posted' USING ERRCODE='22023'; END IF;
    IF s.interest>0 THEN v_lines:=v_lines||jsonb_build_object('account_id',l.interest_expense_account_id,'debit',s.interest,'credit',0,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment); END IF;
    IF s.principal<>0 THEN v_lines:=v_lines||jsonb_build_object('account_id',l.lease_liability_account_id,'debit',greatest(s.principal,0),'credit',greatest(-s.principal,0),'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment); END IF;
    IF s.payment>0 THEN v_lines:=v_lines||jsonb_build_object('account_id',r.cash_account_id,'debit',0,'credit',s.payment,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment); END IF;
    IF s.rou_amortization>0 THEN
      v_lines:=v_lines||jsonb_build_object('account_id',l.amortization_expense_account_id,'debit',s.rou_amortization,'credit',0,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment);
      v_lines:=v_lines||jsonb_build_object('account_id',l.rou_asset_account_id,'debit',0,'credit',s.rou_amortization,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment);
    END IF;
    v_journal:=bmk.post_balanced_journal(t,c,NULL,r.period_id,fp.ends_on,
      'Lease '||l.code||' period '||s.period_no,v_actor,'lease_period',r.id,v_lines);
    INSERT INTO bmk.lease_postings(tenant_id,company_id,lease_id,period_id,schedule_period_no,journal_id,interest,amortization)
      VALUES(t,c,r.lease_id,r.period_id,s.period_no,v_journal,s.interest,s.rou_amortization);
    UPDATE bmk.lease_posting_requests SET status='POSTED',posted_by=v_actor,posted_at=now(),journal_id=v_journal WHERE id=r.id;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'lease.'||p_action,'lease_posting_request',r.id,gen_random_uuid(),now());
  SELECT * INTO r FROM bmk.lease_posting_requests rr WHERE rr.id=p_request AND rr.tenant_id=t AND rr.company_id=c;
  RETURN jsonb_build_object('status',r.status,'request_id',r.id,'journal_id',r.journal_id);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_action_lease_posting_request(uuid,uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_action_lease_posting_request(uuid,uuid,uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_lease_posting_workspace(t uuid,c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_maker uuid:=bmk.journal_actor(t,c,NULL,'journal.make');
  v_checker uuid:=bmk.journal_actor(t,c,NULL,'journal.check');
  v_poster uuid:=bmk.journal_actor(t,c,NULL,'journal.post');
  v_reader uuid:=bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF coalesce(v_reader,v_maker,v_checker,v_poster) IS NULL
    THEN RAISE EXCEPTION 'Lease workspace access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  PERFORM bmk.require_module(t,c,'gl');
  RETURN jsonb_build_object(
    'permissions',jsonb_build_object('request',v_maker IS NOT NULL),
    'leases',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',l.id,'code',l.code,'name',l.name,'status',l.status,
      'schedule_period_no',s.period_no,'due_date',s.due_date,
      'payment',s.payment::text,'interest',s.interest::text,'principal',s.principal::text,
      'amortization',s.rou_amortization::text)
      ORDER BY l.code)
      FROM bmk.leases l LEFT JOIN LATERAL (
        SELECT ls.* FROM bmk.lease_schedule ls
        WHERE ls.tenant_id=t AND ls.company_id=c AND ls.lease_id=l.id
          AND NOT EXISTS (SELECT 1 FROM bmk.lease_postings lp WHERE lp.tenant_id=t AND lp.company_id=c
            AND lp.lease_id=l.id AND lp.schedule_period_no=ls.period_no)
        ORDER BY ls.period_no LIMIT 1
      ) s ON true
      WHERE l.tenant_id=t AND l.company_id=c AND l.status='ACTIVE'), '[]'::jsonb),
    'periods',coalesce((SELECT jsonb_agg(jsonb_build_object('id',fp.id,'code',fp.code,
      'starts_on',fp.starts_on,'ends_on',fp.ends_on) ORDER BY fp.starts_on,fp.code)
      FROM bmk.fiscal_periods fp JOIN bmk.fiscal_years fy ON fy.id=fp.fiscal_year_id
        AND fy.tenant_id=fp.tenant_id AND fy.company_id=fp.company_id
      WHERE fp.tenant_id=t AND fp.company_id=c AND fp.is_open AND NOT fy.closed), '[]'::jsonb),
    'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name)
      ORDER BY a.code) FROM bmk.chart_of_accounts a
      WHERE a.tenant_id=t AND a.company_id=c AND a.active AND a.is_postable
        AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts child
          WHERE child.tenant_id=t AND child.company_id=c AND child.parent_id=a.id)), '[]'::jsonb),
    'requests',coalesce((SELECT jsonb_agg(jsonb_build_object(
      'id',r.id,'lease_id',r.lease_id,'lease_code',l.code,'period_id',r.period_id,'period_code',fp.code,
      'schedule_period_no',r.schedule_period_no,'status',r.status,'requested_at',r.requested_at,
      'approved_at',r.approved_at,'posted_at',r.posted_at,'journal_id',r.journal_id,
      'can_approve',(r.status='SUBMITTED' AND v_checker IS NOT NULL AND r.requested_by<>v_checker),
      'can_reject',(r.status='SUBMITTED' AND v_checker IS NOT NULL AND r.requested_by<>v_checker),
      'can_cancel',(r.status IN ('SUBMITTED','APPROVED') AND v_maker IS NOT NULL AND r.requested_by=v_maker),
      'can_post',(r.status='APPROVED' AND v_poster IS NOT NULL AND r.requested_by<>v_poster
        AND r.approved_by IS NOT NULL AND r.approved_by<>v_poster)) ORDER BY r.requested_at DESC)
      FROM (SELECT * FROM bmk.lease_posting_requests rr WHERE rr.tenant_id=t AND rr.company_id=c
        ORDER BY rr.requested_at DESC LIMIT 200) r
      JOIN bmk.leases l ON l.tenant_id=t AND l.company_id=c AND l.id=r.lease_id
      JOIN bmk.fiscal_periods fp ON fp.tenant_id=t AND fp.company_id=c AND fp.id=r.period_id), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_lease_posting_workspace(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_lease_posting_workspace(uuid,uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- LEGACY PROVISIONING RPC
-- -----------------------------------------------------------------------------
-- The application now bootstraps unscoped accounts through bmk_signup_group,
-- which enforces the public-signup flag and one-group-per-account rule.
-- Remove the obsolete arbitrary tenant/company provisioning entry point.
REVOKE ALL ON FUNCTION public.bmk_provision_company(
  text,text,text,text,text,text,text,text,text,text
) FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- OPENING BALANCE RPC
-- -----------------------------------------------------------------------------
-- The legacy RPC writes a POSTED opening journal with the same actor recorded as
-- creator, approver and poster. Keep it unavailable to API roles until an
-- approved maker/checker opening-balance lifecycle is available.
REVOKE ALL PRIVILEGES ON FUNCTION
  public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb)
FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- LEGACY AUTOMATIC POSTING WRAPPERS
-- -----------------------------------------------------------------------------
-- These legacy APIs write POSTED journals with the initiating actor as creator,
-- approver and poster. Keep direct API invocation closed until each has a
-- distinct maker/checker/poster lifecycle.
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_run_recurring(uuid,uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_run_allocation(uuid,uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_run_depreciation(uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- DIRECT JOURNAL TABLE WRITES
-- -----------------------------------------------------------------------------
-- Preserve authenticated reads while removing every API-role write and DDL privilege.
REVOKE ALL PRIVILEGES ON TABLE public.journal_entries, public.journal_lines
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.journal_entries, public.journal_lines TO authenticated;
