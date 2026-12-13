-- Trial balance must count only posted journals in the requested period.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_report_localization.sql
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); period_id uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); capital uuid:=gen_random_uuid();
  prior_j uuid:=gen_random_uuid(); current_j uuid:=gen_random_uuid(); draft_j uuid:=gen_random_uuid();
  actor uuid:=gen_random_uuid(); auth_actor uuid:=gen_random_uuid(); result jsonb; cash_line jsonb; denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TB-'||t::text,'Trial balance test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,period_id,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,cash,'1000','Cash',true,true,'ASSET','D'),
          (t,c,capital,'3000','Capital',true,true,'EQUITY','C');
  INSERT INTO auth.users(id,email) VALUES(auth_actor,'tb-'||auth_actor::text||'@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(actor,'Reader');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(auth_actor,actor);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,actor,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,actor,'ledger_reader',c);
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,description,status,request_key,created_by,approved_by,posted_by,posted_at)
    VALUES(t,c,prior_j,period_id,DATE '2026-01-15','Prior posted','POSTED',gen_random_uuid(),actor,actor,actor,now()),
          (t,c,current_j,period_id,DATE '2026-02-15','In period posted','POSTED',gen_random_uuid(),actor,actor,actor,now()),
          (t,c,draft_j,period_id,DATE '2026-02-16','In period draft','DRAFT',gen_random_uuid(),actor,NULL,NULL,NULL);
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES(t,c,prior_j,1,cash,50,0),(t,c,prior_j,2,capital,0,50),
          (t,c,current_j,1,cash,100,0),(t,c,current_j,2,capital,0,100),
          (t,c,draft_j,1,cash,1000,0),(t,c,draft_j,2,capital,0,1000);
  PERFORM bmk.set_translations(t,'account',cash,'name','{"ar":"النقدية","en":"Cash"}'::jsonb);
  PERFORM set_config('test.uid',auth_actor::text,true);
  result:=public.bmk_trial_balance_report(t,c,DATE '2026-02-01',DATE '2026-02-28');
  SELECT value INTO cash_line FROM jsonb_array_elements(result->'lines') WHERE value->>'code'='1000';
  IF (result->>'total_debit')::numeric IS DISTINCT FROM 100
    OR (result->>'total_credit')::numeric IS DISTINCT FROM 100
    OR (cash_line->>'balance')::numeric IS DISTINCT FROM 100
    OR (result->>'balanced')::boolean IS DISTINCT FROM true
    THEN RAISE EXCEPTION 'Trial balance includes draft or out-of-period lines: %',result; END IF;
  IF cash_line->>'name_ar' IS DISTINCT FROM 'النقدية' OR cash_line->>'name_en' IS DISTINCT FROM 'Cash' THEN RAISE EXCEPTION 'Trial balance translation failed'; END IF;
  IF bmk.uecoa_account_names(t,gen_random_uuid(),'1000') IS DISTINCT FROM '{}'::jsonb THEN RAISE EXCEPTION 'Cross-company translation leaked'; END IF;
  SELECT value INTO cash_line FROM jsonb_array_elements(public.bmk_recurring_workspace(t,c)->'accounts') WHERE value->>'code'='1000';
  IF cash_line->>'name_ar' IS DISTINCT FROM 'النقدية' THEN RAISE EXCEPTION 'Recurring account translation failed'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_trial_balance_report(gen_random_uuid(),c,DATE '2026-02-01',DATE '2026-02-28');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant trial balance read accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_trial_balance_report(t,c,DATE '2026-03-01',DATE '2026-02-28');
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Reversed date range accepted'; END IF;
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t,current_date-1,current_date+10,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'gl',true);
  INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES(t,c,'gl',false);
  denied:=false;
  BEGIN PERFORM public.bmk_trial_balance_report(t,c,DATE '2026-02-01',DATE '2026-02-28');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Disabled GL entitlement allowed trial balance'; END IF;
  RAISE NOTICE 'PASS: trial balance posted-date filter, exact totals, tenant isolation, dates and entitlement';
END $test$;
ROLLBACK;
