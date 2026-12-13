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
    VALUES(t1,'gl',true),(t1,'procurement',true),(t1,'ar',true),(t1,'ap',true),
          (t1,'treasury',true),(t2,'gl',true);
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

-- End-to-end synthetic AR/AP invoice, settlement and scope acceptance.
DO $ar_ap$
DECLARE
  t uuid; t_other uuid; c uuid; c_other uuid; b uuid; actor uuid;
  cash uuid; ar_control uuid; ap_control uuid; revenue uuid; expense uuid;
  customer uuid:=gen_random_uuid(); supplier uuid:=gen_random_uuid();
  ar_invoice uuid; ap_invoice uuid; receipt uuid; payment uuid;
  ar_journal uuid; ap_journal uuid; receipt_journal uuid; payment_journal uuid;
  result jsonb; denied boolean;
BEGIN
  SELECT id INTO t FROM bmk.tenants WHERE name='Synthetic tenant one';
  SELECT id INTO t_other FROM bmk.tenants WHERE name='Synthetic tenant two';
  SELECT id INTO c FROM bmk.companies WHERE tenant_id=t AND code='C11';
  SELECT id INTO c_other FROM bmk.companies WHERE tenant_id=t_other AND code='C21';
  SELECT id INTO b FROM bmk.branches WHERE tenant_id=t AND company_id=c AND code='B11';
  SELECT i.auth_user_id INTO actor
    FROM bmk.role_assignments a
    JOIN bmk.user_identities i ON i.user_id=a.user_id
    WHERE a.tenant_id=t AND a.company_id=c AND a.role_code='company_admin'
    LIMIT 1;
  SELECT id INTO cash FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code='1000';

  ar_control:=gen_random_uuid(); ap_control:=gen_random_uuid();
  revenue:=gen_random_uuid(); expense:=gen_random_uuid();
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
  VALUES (t,c,ar_control,'1100','UAT receivables control',true,true,'ASSET','D'),
         (t,c,ap_control,'2100','UAT payables control',true,true,'LIABILITY','C'),
         (t,c,revenue,'4001','UAT revenue',true,true,'REVENUE','C'),
         (t,c,expense,'5001','UAT expense',true,true,'EXPENSE','D');
  INSERT INTO bmk.customers(tenant_id,company_id,id,code,name,currency,receivable_account_id)
  VALUES (t,c,customer,'UAT-CUST','Synthetic customer','AED',ar_control);
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name,currency,payable_account_id)
  VALUES (t,c,supplier,'UAT-SUP','Synthetic supplier','AED',ap_control);
  INSERT INTO bmk.cash_accounts(tenant_id,company_id,id,code,name,gl_account_id,currency)
  VALUES (t,c,gen_random_uuid(),'UAT-CASH','Synthetic cash',cash,'AED');
  PERFORM set_config('test.uid',actor::text,true);

  -- Verify the new module gate denies even a valid company administrator.
  UPDATE bmk.company_module_activations SET enabled=false
    WHERE tenant_id=t AND company_id=c AND module_code='ar';
  IF NOT FOUND THEN
    INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled)
      VALUES(t,c,'ar',false);
  END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_ar_invoice(t,c,b,NULL,customer,'UAT-DISABLED',DATE '2026-06-10','AED',NULL,0,
    jsonb_build_array(jsonb_build_object('account_id',revenue,'description','Disabled module','amount','100.0000')));
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Disabled AR module allowed invoice creation'; END IF;
  UPDATE bmk.company_module_activations SET enabled=true WHERE tenant_id=t AND company_id=c AND module_code='ar';

  ar_invoice:=public.bmk_save_ar_invoice(t,c,b,NULL,customer,'UAT-AR-001',DATE '2026-06-10','AED',NULL,0,
    jsonb_build_array(jsonb_build_object('account_id',revenue,'description','UAT service','amount','100.0000')));
  ar_journal:=public.bmk_post_ar_invoice(t,c,b,ar_invoice);
  IF NOT EXISTS (SELECT 1 FROM bmk.ar_invoices WHERE id=ar_invoice AND status='POSTED' AND journal_id=ar_journal AND total=100) THEN
    RAISE EXCEPTION 'AR invoice was not posted and linked';
  END IF;

  ap_invoice:=public.bmk_save_ap_invoice(t,c,b,NULL,supplier,'UAT-AP-001',DATE '2026-06-10','AED',NULL,0,
    jsonb_build_array(jsonb_build_object('account_id',expense,'description','UAT services','amount','80.0000')));
  ap_journal:=public.bmk_post_ap_invoice(t,c,b,ap_invoice);
  IF NOT EXISTS (SELECT 1 FROM bmk.ap_invoices WHERE id=ap_invoice AND status='POSTED' AND journal_id=ap_journal AND total=80) THEN
    RAISE EXCEPTION 'AP invoice was not posted and linked';
  END IF;

  SELECT id INTO cash FROM bmk.cash_accounts WHERE tenant_id=t AND company_id=c AND code='UAT-CASH';
  receipt:=public.bmk_save_ar_receipt(t,c,b,NULL,customer,'UAT-REC-001',DATE '2026-06-11',cash,'AED',40,
    jsonb_build_array(jsonb_build_object('invoice_id',ar_invoice,'amount','40.0000')));
  receipt_journal:=public.bmk_post_ar_receipt(t,c,b,receipt);
  payment:=public.bmk_save_ap_payment(t,c,b,NULL,supplier,'UAT-PAY-001',DATE '2026-06-11',cash,'AED',30,
    jsonb_build_array(jsonb_build_object('invoice_id',ap_invoice,'amount','30.0000')));
  payment_journal:=public.bmk_post_ap_payment(t,c,b,payment);

  IF (SELECT paid_amount FROM bmk.ar_invoices WHERE id=ar_invoice)<>40
     OR (SELECT paid_amount FROM bmk.ap_invoices WHERE id=ap_invoice)<>30 THEN
    RAISE EXCEPTION 'AR/AP settlement did not update subledger amounts';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.ar_receipts WHERE id=receipt AND status='POSTED' AND journal_id=receipt_journal)
     OR NOT EXISTS (SELECT 1 FROM bmk.ap_payments WHERE id=payment AND status='POSTED' AND journal_id=payment_journal) THEN
    RAISE EXCEPTION 'AR receipt/AP payment journal linkage is missing';
  END IF;
  IF EXISTS (
    SELECT 1 FROM bmk.journal_entries e
    JOIN bmk.journal_lines l ON l.tenant_id=e.tenant_id AND l.company_id=e.company_id AND l.journal_id=e.id
    WHERE e.id IN (ar_journal,ap_journal,receipt_journal,payment_journal)
    GROUP BY e.id HAVING sum(l.debit)<>sum(l.credit) OR count(*)<2
  ) THEN RAISE EXCEPTION 'AR/AP journal failed balanced-entry check'; END IF;

  result:=public.bmk_treasury_workspace(t,c,b);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(result->'open_ar') x
                 WHERE x->>'id'=ar_invoice::text AND x->>'outstanding'='60.0000')
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(result->'open_ap') x
                    WHERE x->>'id'=ap_invoice::text AND x->>'outstanding'='50.0000') THEN
    RAISE EXCEPTION 'Open item balances do not reconcile with settlements: %',result;
  END IF;

  denied:=false;
  BEGIN PERFORM public.bmk_ar_workspace(t,c_other,NULL);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'AR workspace allowed a company outside the actor scope'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_ap_workspace(t_other,c_other,NULL);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'AP workspace allowed a tenant outside the actor scope'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_ar_invoice(t,c_other,NULL,NULL,customer,'UAT-AR-X',DATE '2026-06-10','AED',NULL,0,
    jsonb_build_array(jsonb_build_object('account_id',revenue,'amount','1')));
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-company AR invoice creation was allowed'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_ap_invoice(t_other,c_other,NULL,NULL,supplier,'UAT-AP-X',DATE '2026-06-10','AED',NULL,0,
    jsonb_build_array(jsonb_build_object('account_id',expense,'amount','1')));
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant AP invoice creation was allowed'; END IF;

  RAISE NOTICE 'PASS: AR/AP invoice posting, cash settlement, open-item/GL reconciliation and cross-scope denial';
END $ar_ap$;
ROLLBACK;
