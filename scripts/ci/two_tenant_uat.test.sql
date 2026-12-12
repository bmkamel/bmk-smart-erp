-- Synthetic tenant/company isolation: scoped GL reads, company settings, and PO writes.
\set ON_ERROR_STOP on
BEGIN;
DO $uat$
DECLARE
  t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid();
  c11 uuid:=gen_random_uuid(); c12 uuid:=gen_random_uuid(); c21 uuid:=gen_random_uuid(); c22 uuid:=gen_random_uuid();
  g1 uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid();
  b11 uuid:=gen_random_uuid(); b12 uuid:=gen_random_uuid();
  supplier uuid:=gen_random_uuid();
  a1 uuid:=gen_random_uuid(); u1 uuid:=gen_random_uuid(); a2 uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid();
  a3 uuid:=gen_random_uuid(); u3 uuid:=gen_random_uuid(); a4 uuid:=gen_random_uuid(); u4 uuid:=gen_random_uuid();
  cash uuid; capital uuid; fy uuid; p uuid; j uuid; po uuid;
  rec record; result jsonb; denied boolean; amount numeric; n integer; insecure_rpc text; exposed_table text;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES
    (t1,'UAT-'||t1::text,'Synthetic tenant one'),(t2,'UAT-'||t2::text,'Synthetic tenant two');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES
    (t1,g1,'G1','Group one'),(t2,g2,'G2','Group two');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t1,c11,g1,'C11','Company 11','AED'),(t1,c12,g1,'C12','Company 12','AED'),
    (t2,c21,g2,'C21','Company 21','AED'),(t2,c22,g2,'C22','Company 22','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES
    (t1,c11,b11,'B11','Allowed branch'),(t1,c11,b12,'B12','Denied branch');
  FOR rec IN SELECT id,tenant_id FROM bmk.companies WHERE id IN (c11,c12,c21,c22) LOOP
    cash:=gen_random_uuid(); capital:=gen_random_uuid(); fy:=gen_random_uuid(); p:=gen_random_uuid(); j:=gen_random_uuid();
    amount:=CASE rec.id WHEN c11 THEN 11 WHEN c12 THEN 12 WHEN c21 THEN 21 ELSE 22 END;
    INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
      VALUES(rec.tenant_id,rec.id,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',false);
    INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
      VALUES(rec.tenant_id,rec.id,p,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',true);
    INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
      VALUES(rec.tenant_id,rec.id,cash,'1000','Cash',true,true,'ASSET','D'),
            (rec.tenant_id,rec.id,capital,'3000','Capital',true,true,'EQUITY','C');
    INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,description,status,request_key)
      VALUES(rec.tenant_id,rec.id,j,p,DATE '2026-06-01','UAT opening','POSTED',gen_random_uuid());
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES(rec.tenant_id,rec.id,j,1,cash,amount,0),(rec.tenant_id,rec.id,j,2,capital,0,amount);
  END LOOP;
  INSERT INTO auth.users(id) VALUES(a1),(a2),(a3),(a4);
  INSERT INTO bmk.users(id) VALUES(u1),(u2),(u3),(u4);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(a1,u1),(a2,u2),(a3,u3),(a4,u4);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t1,u1,true),(t1,u2,true),(t2,u3,true),(t1,u4,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id,branch_id) VALUES
    (t1,u1,'ledger_reader',c11,NULL),(t1,u2,'ledger_reader',c11,b11),(t2,u3,'ledger_reader',c21,NULL),
    (t1,u4,'company_admin',c11,NULL);
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name) VALUES(t1,c11,supplier,'SUP','UAT supplier');
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t1,current_date-1,current_date+1,'ACTIVE'),(t2,current_date-1,current_date+1,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled)
    VALUES(t1,'gl',true),(t1,'procurement',true),(t2,'gl',true);
  PERFORM set_config('test.uid',a1::text,true);
  result:=public.bmk_trial_balance_report(t1,c11,DATE '2026-01-01',DATE '2026-12-31');
  IF (result->>'total_debit')::numeric<>11 OR (result->>'total_credit')::numeric<>11 OR (result->>'balanced')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'Company 11 GL does not reconcile: %',result;
  END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_trial_balance_report(t1,c12,DATE '2026-01-01',DATE '2026-12-31');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-company GL read accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_trial_balance_report(t2,c21,DATE '2026-01-01',DATE '2026-12-31');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant GL read accepted'; END IF;
  PERFORM set_config('test.uid',a4::text,true);
  result:=public.bmk_company_settings_get(t1,c11);
  IF result->>'company_id'<>c11::text THEN RAISE EXCEPTION 'Company admin settings read returned the wrong scope: %',result; END IF;
  PERFORM public.bmk_set_company_settings(t1,c11,'AE','VAT','2026');
  result:=public.bmk_company_settings_get(t1,c11);
  IF result->>'country_code'<>'AE' OR result->>'tax_regime'<>'VAT' THEN
    RAISE EXCEPTION 'Authorized company settings write was not visible: %',result;
  END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_company_settings_get(t1,c12);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Company admin read another company settings'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_company_settings_get(t2,c21);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Company admin read another tenant settings'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_set_company_settings(t1,c12,'AE','VAT','2026');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Company admin changed another company settings'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_set_company_settings(t2,c21,'AE','VAT','2026');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Company admin changed another tenant settings'; END IF;
  PERFORM set_config('test.uid',a2::text,true);
  po:=public.bmk_save_po(t1,c11,b11,NULL,supplier,'UAT-PO',DATE '2026-06-01','AED',NULL,
    '[{"description":"Service","quantity":2,"unit_price":5}]'::jsonb);
  IF NOT EXISTS (SELECT 1 FROM bmk.purchase_orders WHERE id=po AND tenant_id=t1 AND company_id=c11 AND branch_id=b11 AND total=10) THEN
    RAISE EXCEPTION 'Authorized branch PO not saved';
  END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_po(t1,c11,b12,NULL,supplier,'WRONG-BRANCH',DATE '2026-06-01','AED',NULL,'[]');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Other branch PO write accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_po(t1,c12,NULL,NULL,supplier,'WRONG-COMPANY',DATE '2026-06-01','AED',NULL,'[]');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Other company PO write accepted'; END IF;
  UPDATE bmk.company_module_activations SET enabled=false WHERE tenant_id=t1 AND company_id=c11 AND module_code='procurement';
  IF NOT FOUND THEN INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES(t1,c11,'procurement',false); END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_po(t1,c11,b11,NULL,supplier,'DISABLED',DATE '2026-06-01','AED',NULL,'[]');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Disabled procurement accepted PO write'; END IF;
  PERFORM set_config('test.uid',a3::text,true);
  result:=public.bmk_trial_balance_report(t2,c21,DATE '2026-01-01',DATE '2026-12-31');
  IF (result->>'total_debit')::numeric<>21 OR (result->>'total_credit')::numeric<>21 THEN
    RAISE EXCEPTION 'Tenant two GL leaked or misreconciled: %',result;
  END IF;
  UPDATE bmk.tenant_subscriptions SET status='SUSPENDED' WHERE tenant_id=t2;
  denied:=false;
  BEGIN PERFORM public.bmk_trial_balance_report(t2,c21,DATE '2026-01-01',DATE '2026-12-31');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Suspended subscription allowed GL read'; END IF;
  SELECT count(*) INTO n FROM bmk.journal_entries WHERE id IN
    (SELECT journal_id FROM bmk.journal_lines GROUP BY journal_id HAVING sum(debit)<>sum(credit));
  IF n<>0 THEN RAISE EXCEPTION 'Unbalanced UAT journal found'; END IF;
  IF has_table_privilege('authenticated','bmk.journal_entries','SELECT')
    OR has_table_privilege('authenticated','bmk.purchase_orders','INSERT')
    OR has_table_privilege('anon','bmk.journal_entries','SELECT') THEN
    RAISE EXCEPTION 'Direct table grant bypasses RPC isolation';
  END IF;
  IF NOT has_function_privilege('authenticated','public.bmk_trial_balance_report(uuid,uuid,date,date)','EXECUTE')
    OR has_function_privilege('anon','public.bmk_trial_balance_report(uuid,uuid,date,date)','EXECUTE') THEN
    RAISE EXCEPTION 'Trial balance RPC grants incorrect';
  END IF;
  SELECT string_agg(proname||'('||pg_get_function_identity_arguments(p.oid)||')', ', ')
    INTO insecure_rpc
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace
    WHERE ns.nspname='public' AND p.proname LIKE 'bmk_%'
      AND (NOT p.prosecdef
        OR NOT EXISTS (SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg IN ('search_path=','search_path=""'))
        OR (has_function_privilege('anon',p.oid,'EXECUTE')
          AND p.proname NOT IN ('bmk_reference_lists','bmk_public_signup_enabled')));
  IF insecure_rpc IS NOT NULL THEN RAISE EXCEPTION 'Unsafe public RPC catalog: %',insecure_rpc; END IF;
  SELECT string_agg(cls.relname, ', ') INTO exposed_table
    FROM pg_class cls JOIN pg_namespace ns ON ns.oid=cls.relnamespace
    WHERE ns.nspname='bmk' AND cls.relkind IN ('r','p') AND
      (has_table_privilege('authenticated',cls.oid,'SELECT,INSERT,UPDATE,DELETE')
        OR has_table_privilege('anon',cls.oid,'SELECT,INSERT,UPDATE,DELETE'));
  IF exposed_table IS NOT NULL THEN RAISE EXCEPTION 'Direct bmk table grants: %',exposed_table; END IF;
  RAISE NOTICE 'PASS: 2 tenants, 4 companies, settings and branch scopes, GL reconciliation, module/subscription gates, RPC grants';
END $uat$;
ROLLBACK;
