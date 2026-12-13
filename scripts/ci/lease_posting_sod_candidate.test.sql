-- Disposable PostgreSQL CI only. The candidate is rolled back after assertions.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $guard$;
BEGIN;
\ir candidates/lease_posting_sod.sql
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  auth_m uuid:=gen_random_uuid(); auth_c uuid:=gen_random_uuid(); auth_p uuid:=gen_random_uuid();
  user_m uuid:=gen_random_uuid(); user_c uuid:=gen_random_uuid(); user_p uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); v_period_id uuid:=gen_random_uuid(); v_lease_id uuid:=gen_random_uuid();
  v_changed_lease_id uuid:=gen_random_uuid(); v_changed_request_id uuid;
  cash uuid:=gen_random_uuid(); liability uuid:=gen_random_uuid(); interest uuid:=gen_random_uuid();
  amort uuid:=gen_random_uuid(); rou uuid:=gen_random_uuid(); v_request_id uuid; v_journal_id uuid;
  result jsonb; denied boolean; debit numeric; credit numeric;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'LEASE-UAT-'||t::text,'Lease SoD UAT');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'LEASE-UAT','Lease SoD UAT');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
    VALUES(t,c,g,'LEASE-UAT','Lease SoD UAT','AED');
  INSERT INTO auth.users(id) VALUES(auth_m),(auth_c),(auth_p);
  INSERT INTO bmk.users(id) VALUES(user_m),(user_c),(user_p);
  INSERT INTO bmk.user_identities(auth_user_id,user_id)
    VALUES(auth_m,user_m),(auth_c,user_c),(auth_p,user_p);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active)
    VALUES(t,user_m,true),(t,user_c,true),(t,user_p,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id)
    VALUES(t,user_m,'journal_maker',c),(t,user_c,'journal_checker',c),(t,user_p,'journal_poster',c);
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'FY-LEASE-UAT',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,v_period_id,fy,'P-LEASE-UAT',DATE '2026-01-01',DATE '2026-12-31',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,cash,'1001','Lease cash',true,true,'ASSET','D'),
      (t,c,liability,'2101','Lease liability',true,true,'LIABILITY','C'),
      (t,c,interest,'6101','Lease interest',true,true,'EXPENSE','D'),
      (t,c,amort,'6102','ROU amortization',true,true,'EXPENSE','D'),
      (t,c,rou,'1501','Right of use asset',true,true,'ASSET','D');
  INSERT INTO bmk.leases(tenant_id,company_id,id,code,name,commencement_date,term_months,payment_amount,
      rou_asset_account_id,lease_liability_account_id,interest_expense_account_id,amortization_expense_account_id)
    VALUES(t,c,v_lease_id,'LEASE-UAT','Lease SoD UAT',DATE '2026-01-01',12,110,rou,liability,interest,amort);
  INSERT INTO bmk.lease_schedule(tenant_id,company_id,id,lease_id,period_no,due_date,
      opening_liability,payment,interest,principal,closing_liability,rou_amortization)
    VALUES(t,c,gen_random_uuid(),v_lease_id,1,DATE '2026-01-31',100,110,10,100,0,20);

  PERFORM set_config('test.uid',auth_m::text,true);
  result:=public.bmk_request_lease_period(t,c,v_lease_id,v_period_id,cash);
  v_request_id:=(result->>'request_id')::uuid;
  IF result->>'status'<>'SUBMITTED' OR v_request_id IS NULL THEN
    RAISE EXCEPTION 'Legacy lease RPC did not create a maker request: %',result;
  END IF;
  result:=public.bmk_lease_posting_workspace(t,c);
  IF (result->'permissions'->>'request')::boolean IS NOT TRUE
    OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(result->'requests') AS q(value)
      WHERE q.value->>'id'=v_request_id::text AND q.value->>'status'='SUBMITTED')
    THEN RAISE EXCEPTION 'Maker workspace did not expose its scoped submitted request'; END IF;
  result:=public.bmk_request_lease_period(t,c,v_lease_id,v_period_id,cash);
  IF result->>'request_id'<>v_request_id::text THEN RAISE EXCEPTION 'Repeated submit was not idempotent'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_action_lease_posting_request(t,c,v_request_id,'approve',NULL);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Maker approved their own lease posting request'; END IF;

  PERFORM set_config('test.uid',auth_c::text,true);
  result:=public.bmk_lease_posting_workspace(t,c);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(result->'requests') AS q(value)
      WHERE q.value->>'id'=v_request_id::text AND (q.value->>'can_approve')::boolean IS TRUE)
    THEN RAISE EXCEPTION 'Checker workspace did not expose the independent approval action'; END IF;
  result:=public.bmk_action_lease_posting_request(t,c,v_request_id,'approve',NULL);
  IF result->>'status'<>'APPROVED' THEN RAISE EXCEPTION 'Independent checker failed to approve: %',result; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_action_lease_posting_request(t,c,v_request_id,'post',NULL);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Checker posted their own approval'; END IF;

  PERFORM set_config('test.uid',auth_p::text,true);
  result:=public.bmk_lease_posting_workspace(t,c);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(result->'requests') AS q(value)
      WHERE q.value->>'id'=v_request_id::text AND (q.value->>'can_post')::boolean IS TRUE)
    THEN RAISE EXCEPTION 'Poster workspace did not expose the independent posting action'; END IF;
  result:=public.bmk_action_lease_posting_request(t,c,v_request_id,'post',NULL);
  v_journal_id:=(result->>'journal_id')::uuid;
  IF result->>'status'<>'POSTED' OR v_journal_id IS NULL THEN
    RAISE EXCEPTION 'Independent poster failed to post lease: %',result;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.lease_posting_requests r WHERE r.id=v_request_id
      AND r.requested_by=user_m AND r.approved_by=user_c AND r.posted_by=user_p
      AND r.status='POSTED' AND r.journal_id=v_journal_id)
    THEN RAISE EXCEPTION 'Distinct maker/checker/poster actors were not retained on the request'; END IF;
  SELECT sum(jl.debit),sum(jl.credit) INTO debit,credit FROM bmk.journal_lines jl
    WHERE jl.tenant_id=t AND jl.company_id=c AND jl.journal_id=v_journal_id;
  IF debit IS DISTINCT FROM 130 OR credit IS DISTINCT FROM 130 THEN
    RAISE EXCEPTION 'Lease journal did not balance at expected totals: % / %',debit,credit;
  END IF;
  IF (SELECT count(*) FROM bmk.lease_postings lp WHERE lp.tenant_id=t AND lp.company_id=c AND lp.lease_id=v_lease_id)<>1
    THEN RAISE EXCEPTION 'Lease schedule was not posted exactly once'; END IF;
  result:=public.bmk_action_lease_posting_request(t,c,v_request_id,'post',NULL);
  IF result->>'journal_id'<>v_journal_id::text THEN RAISE EXCEPTION 'Idempotent post returned a different journal'; END IF;

  INSERT INTO bmk.leases(tenant_id,company_id,id,code,name,commencement_date,term_months,payment_amount,
      rou_asset_account_id,lease_liability_account_id,interest_expense_account_id,amortization_expense_account_id)
    VALUES(t,c,v_changed_lease_id,'LEASE-DRIFT','Lease snapshot UAT',DATE '2026-01-01',12,110,rou,liability,interest,amort);
  INSERT INTO bmk.lease_schedule(tenant_id,company_id,id,lease_id,period_no,due_date,
      opening_liability,payment,interest,principal,closing_liability,rou_amortization)
    VALUES(t,c,gen_random_uuid(),v_changed_lease_id,1,DATE '2026-01-31',100,110,10,100,0,20);
  PERFORM set_config('test.uid',auth_m::text,true);
  result:=public.bmk_request_lease_period(t,c,v_changed_lease_id,v_period_id,cash);
  v_changed_request_id:=(result->>'request_id')::uuid;
  UPDATE bmk.lease_schedule SET payment=111 WHERE tenant_id=t AND company_id=c AND lease_id=v_changed_lease_id;
  PERFORM set_config('test.uid',auth_c::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_action_lease_posting_request(t,c,v_changed_request_id,'approve',NULL);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Checker approved a request after its schedule changed'; END IF;
  PERFORM set_config('test.uid',auth_m::text,true);
  result:=public.bmk_action_lease_posting_request(t,c,v_changed_request_id,'cancel','schedule changed');
  IF result->>'status'<>'CANCELLED' THEN RAISE EXCEPTION 'Maker could not cancel changed request: %',result; END IF;

  denied:=false;
  BEGIN PERFORM public.bmk_request_lease_period(gen_random_uuid(),c,v_lease_id,v_period_id,cash);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant maker request was accepted'; END IF;
  IF has_table_privilege('authenticated','bmk.lease_posting_requests','SELECT')
    THEN RAISE EXCEPTION 'API role can read lease request internals directly'; END IF;
  IF has_function_privilege('authenticated','public.bmk_post_lease_period(uuid,uuid,uuid,uuid,uuid)','EXECUTE')
    THEN RAISE EXCEPTION 'Authenticated role can still execute legacy direct lease posting'; END IF;
  IF NOT has_function_privilege('authenticated','public.bmk_action_lease_posting_request(uuid,uuid,uuid,text,text)','EXECUTE')
    THEN RAISE EXCEPTION 'Authenticated application role cannot use the scoped action RPC'; END IF;
  IF has_function_privilege('anon','public.bmk_action_lease_posting_request(uuid,uuid,uuid,text,text)','EXECUTE')
    THEN RAISE EXCEPTION 'Anonymous role can execute lease action RPC'; END IF;
  IF NOT has_function_privilege('authenticated','public.bmk_lease_posting_workspace(uuid,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.bmk_lease_posting_workspace(uuid,uuid)','EXECUTE')
    THEN RAISE EXCEPTION 'Lease workspace RPC grants are incorrect'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_lease_posting_workspace(gen_random_uuid(),c);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant lease workspace read accepted'; END IF;
  RAISE NOTICE 'PASS lease posting SoD: separate maker/checker/poster, balanced journal, idempotency, tenant isolation, and API ACL';
END $test$;
ROLLBACK;
