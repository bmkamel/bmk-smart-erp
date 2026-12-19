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
    (t1,u1,'ledger_reader',c11,NULL),(t1,u2,'ledger_reader',c11,b11),(t1,u2,'journal_maker',c11,b11),(t2,u3,'ledger_reader',c21,NULL),
    (t1,u4,'company_admin',c11,NULL);
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name) VALUES(t1,c11,supplier,'SUP','UAT supplier');
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t1,current_date-1,current_date+1,'ACTIVE'),(t2,current_date-1,current_date+1,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled)
    VALUES(t1,'gl',true),(t1,'procurement',true),(t1,'ar',true),(t1,'ap',true),
          (t1,'treasury',true),(t1,'sales',true),(t2,'gl',true);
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

-- COA workspace company and tenant read isolation.
DO $coa_scope$
DECLARE
  t1 uuid; t2 uuid; c11 uuid; c12 uuid; c21 uuid;
  reader_auth uuid; other_cash uuid; result jsonb; denied boolean;
BEGIN
  SELECT id INTO t1 FROM bmk.tenants WHERE name='Synthetic tenant one';
  SELECT id INTO t2 FROM bmk.tenants WHERE name='Synthetic tenant two';
  SELECT id INTO c11 FROM bmk.companies WHERE tenant_id=t1 AND code='C11';
  SELECT id INTO c12 FROM bmk.companies WHERE tenant_id=t1 AND code='C12';
  SELECT id INTO c21 FROM bmk.companies WHERE tenant_id=t2 AND code='C21';
  SELECT ui.auth_user_id INTO reader_auth
    FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
    WHERE ra.tenant_id=t1 AND ra.company_id=c11 AND ra.role_code='ledger_reader' AND ra.branch_id IS NULL
    LIMIT 1;
  SELECT id INTO other_cash FROM bmk.chart_of_accounts WHERE tenant_id=t1 AND company_id=c12 AND code='1000';
  IF t1 IS NULL OR t2 IS NULL OR c11 IS NULL OR c12 IS NULL OR c21 IS NULL
     OR reader_auth IS NULL OR other_cash IS NULL THEN
    RAISE EXCEPTION 'COA UAT fixture is incomplete';
  END IF;

  PERFORM set_config('test.uid',reader_auth::text,true);
  result:=public.bmk_chart_workspace(t1,c11);
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(result->'accounts') a WHERE a->>'code'='1000')
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(result->'accounts') a WHERE a->>'id'=other_cash::text) THEN
    RAISE EXCEPTION 'Authorized COA workspace returned missing or out-of-company accounts: %',result;
  END IF;

  denied:=false;
  BEGIN PERFORM public.bmk_chart_workspace(t1,c12);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'COA workspace exposed another company chart'; END IF;

  denied:=false;
  BEGIN PERFORM public.bmk_chart_workspace(t2,c21);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'COA workspace exposed another tenant chart'; END IF;

  RAISE NOTICE 'PASS: COA workspace company and tenant read isolation';
END $coa_scope$;

-- Opening-balance negative authorization and integrity boundaries.
-- The successful posting path is intentionally not accepted here: the current RPC
-- assigns maker/checker/poster to one actor; resolve that server-side SoD gap first.
DO $opening_balance_scope$
DECLARE
  t1 uuid; t2 uuid; c11 uuid; c12 uuid; c21 uuid; fy uuid;
  actor_auth uuid:=gen_random_uuid(); actor_user uuid:=gen_random_uuid(); reader_auth uuid;
  cash uuid; capital uuid; lines jsonb; unbalanced_lines jsonb;
  denied boolean; before_count bigint; after_count bigint; before_audit_count bigint; after_audit_count bigint;
BEGIN
  SELECT id INTO t1 FROM bmk.tenants WHERE name='Synthetic tenant one';
  SELECT id INTO t2 FROM bmk.tenants WHERE name='Synthetic tenant two';
  SELECT id INTO c11 FROM bmk.companies WHERE tenant_id=t1 AND code='C11';
  SELECT id INTO c12 FROM bmk.companies WHERE tenant_id=t1 AND code='C12';
  SELECT id INTO c21 FROM bmk.companies WHERE tenant_id=t2 AND code='C21';
  SELECT id INTO fy FROM bmk.fiscal_years WHERE tenant_id=t1 AND company_id=c11 AND code='2026';
  SELECT id INTO cash FROM bmk.chart_of_accounts WHERE tenant_id=t1 AND company_id=c11 AND code='1000';
  SELECT id INTO capital FROM bmk.chart_of_accounts WHERE tenant_id=t1 AND company_id=c11 AND code='3000';
  SELECT ui.auth_user_id INTO reader_auth
    FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
    WHERE ra.tenant_id=t1 AND ra.company_id=c11 AND ra.role_code='ledger_reader' AND ra.branch_id IS NULL
    LIMIT 1;
  IF t1 IS NULL OR t2 IS NULL OR c11 IS NULL OR c12 IS NULL OR c21 IS NULL
     OR fy IS NULL OR cash IS NULL OR capital IS NULL OR reader_auth IS NULL THEN
    RAISE EXCEPTION 'Opening-balance UAT fixture is incomplete';
  END IF;

  INSERT INTO auth.users(id) VALUES(actor_auth);
  INSERT INTO bmk.users(id) VALUES(actor_user);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(actor_auth,actor_user);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t1,actor_user,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id)
    VALUES(t1,actor_user,'journal_poster',c11);

  lines:=jsonb_build_array(
    jsonb_build_object('account_id',cash,'debit','10.00','credit','0.00'),
    jsonb_build_object('account_id',capital,'debit','0.00','credit','10.00')
  );
  unbalanced_lines:=jsonb_build_array(
    jsonb_build_object('account_id',cash,'debit','10.00','credit','0.00'),
    jsonb_build_object('account_id',capital,'debit','0.00','credit','9.00')
  );
  SELECT count(*) INTO before_count FROM bmk.journal_entries WHERE tenant_id=t1 AND company_id=c11;
  SELECT count(*) INTO before_audit_count FROM bmk.audit_events WHERE tenant_id=t1 AND company_id=c11;

  -- A company ledger reader cannot execute the posting capability.
  PERFORM set_config('test.uid',reader_auth::text,true);
  denied:=false;
  BEGIN
    PERFORM public.bmk_enter_opening_balances(t1,c11,fy,DATE '2026-06-30',lines);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Ledger reader created an opening-balance journal'; END IF;

  -- A poster scoped to C11 cannot post for another company or tenant.
  PERFORM set_config('test.uid',actor_auth::text,true);
  denied:=false;
  BEGIN
    PERFORM public.bmk_enter_opening_balances(t1,c12,fy,DATE '2026-06-30',lines);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Company-scoped poster created opening balances for C12'; END IF;

  denied:=false;
  BEGIN
    PERFORM public.bmk_enter_opening_balances(t2,c21,fy,DATE '2026-06-30',lines);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Tenant-scoped poster created opening balances in tenant two'; END IF;

  -- Invalid balances and dates must fail before any journal or audit row is left behind.
  denied:=false;
  BEGIN
    PERFORM public.bmk_enter_opening_balances(t1,c11,fy,DATE '2026-06-30',unbalanced_lines);
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Unbalanced opening balances were accepted'; END IF;

  denied:=false;
  BEGIN
    PERFORM public.bmk_enter_opening_balances(t1,c11,fy,DATE '2027-01-01',lines);
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Opening balance outside the fiscal year was accepted'; END IF;

  SELECT count(*) INTO after_count FROM bmk.journal_entries WHERE tenant_id=t1 AND company_id=c11;
  SELECT count(*) INTO after_audit_count FROM bmk.audit_events WHERE tenant_id=t1 AND company_id=c11;
  IF after_count<>before_count OR after_audit_count<>before_audit_count THEN
    RAISE EXCEPTION 'Rejected opening-balance requests left journal or audit rows behind';
  END IF;
  RAISE NOTICE 'PASS: opening-balance role, company, tenant, balance and fiscal-date denials';
END $opening_balance_scope$;

-- End-to-end synthetic AR/AP invoice, settlement and scope acceptance.
DO $ar_ap$
DECLARE
  t uuid; t_other uuid; c uuid; c_other uuid; b uuid; actor uuid;
  cash uuid; ar_control uuid; ap_control uuid; revenue uuid; expense uuid; vat_payable uuid; actor_other uuid;
  customer uuid:=gen_random_uuid(); supplier uuid:=gen_random_uuid();
  ar_invoice uuid; ap_invoice uuid; receipt uuid; payment uuid;
  ar_journal uuid; ap_journal uuid; receipt_journal uuid; payment_journal uuid;
  result jsonb; denied boolean;
  cycle_so uuid; cycle_so_line uuid; cycle_delivery uuid; cycle_so_invoice uuid; cycle_so_invoice_journal uuid;
  cycle_so_receipt uuid; cycle_so_receipt_journal uuid;
  cycle_po uuid; cycle_po_line uuid; cycle_receipt uuid; cycle_po_invoice uuid; cycle_po_invoice_journal uuid;
  cycle_po_payment uuid; cycle_po_payment_journal uuid;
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
  SELECT i.auth_user_id INTO actor_other
    FROM bmk.role_assignments a
    JOIN bmk.user_identities i ON i.user_id=a.user_id
    WHERE a.tenant_id=t_other AND a.company_id=c_other AND a.role_code='ledger_reader'
    LIMIT 1;
  IF actor_other IS NULL THEN RAISE EXCEPTION 'Tenant two UAT reader fixture is missing'; END IF;

  ar_control:=gen_random_uuid(); ap_control:=gen_random_uuid();
  revenue:=gen_random_uuid(); expense:=gen_random_uuid(); vat_payable:=gen_random_uuid();
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
  VALUES (t,c,ar_control,'1100','UAT receivables control',true,true,'ASSET','D'),
         (t,c,ap_control,'2100','UAT payables control',true,true,'LIABILITY','C'),
         (t,c,revenue,'4001','UAT revenue',true,true,'REVENUE','C'),
         (t,c,expense,'5001','UAT expense',true,true,'EXPENSE','D'),
         (t,c,vat_payable,'2201','UAT VAT payable',true,true,'LIABILITY','C');
  INSERT INTO bmk.customers(tenant_id,company_id,id,code,name,currency,receivable_account_id)
  VALUES (t,c,customer,'UAT-CUST','Synthetic customer','AED',ar_control);
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name,currency,payable_account_id)
  VALUES (t,c,supplier,'UAT-SUP','Synthetic supplier','AED',ap_control);
  INSERT INTO bmk.cash_accounts(tenant_id,company_id,id,code,name,gl_account_id,currency)
  VALUES (t,c,gen_random_uuid(),'UAT-CASH','Synthetic cash',cash,'AED');
  PERFORM set_config('test.uid',actor::text,true);
  -- Delivery and receipt posting require the explicit journal_poster capability.
  INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
    SELECT gen_random_uuid(),t,ui.user_id,'journal_poster',NULL,c,b
    FROM bmk.user_identities ui
    WHERE ui.auth_user_id=actor AND NOT EXISTS (
      SELECT 1 FROM bmk.role_assignments ra
      WHERE ra.tenant_id=t AND ra.user_id=ui.user_id AND ra.role_code='journal_poster'
        AND ra.company_id=c AND ra.branch_id=b
    );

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

  -- Re-enable only the fixture modules needed for the complete commercial-cycle run.
  UPDATE bmk.company_module_activations SET enabled=true
    WHERE tenant_id=t AND company_id=c AND module_code='procurement';
  IF NOT FOUND THEN
    INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled)
      VALUES(t,c,'procurement',true);
  END IF;
  UPDATE bmk.company_module_activations SET enabled=true
    WHERE tenant_id=t AND company_id=c AND module_code='sales';
  IF NOT FOUND THEN
    INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled)
      VALUES(t,c,'sales',true);
  END IF;

  -- O2C: order -> delivery -> posted AR invoice -> allocated receipt.
  cycle_so:=public.bmk_save_so(t,c,b,NULL,customer,'UAT-SO-CYCLE-001',DATE '2026-06-12','AED','UAT O2C cycle',
    jsonb_build_array(jsonb_build_object('item_id',NULL,'description','UAT service','quantity','2.0000',
      'unit_price','50.0000','revenue_account_id',revenue)));
  SELECT id INTO cycle_so_line FROM bmk.sales_order_lines WHERE so_id=cycle_so AND line_no=1;
  PERFORM public.bmk_confirm_so(t,c,b,cycle_so);
  result:=public.bmk_deliver_so(t,c,b,cycle_so,DATE '2026-06-13',NULL,
    jsonb_build_array(jsonb_build_object('so_line_id',cycle_so_line,'quantity','2.0000','warehouse_id',NULL)));
  cycle_delivery:=(result->>'delivery_id')::uuid;
  IF result->>'fully_delivered' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'O2C delivery did not complete the confirmed order: %',result;
  END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_deliver_so(t,c,b,cycle_so,DATE '2026-06-13',NULL,
      jsonb_build_array(jsonb_build_object('so_line_id',cycle_so_line,'quantity','0.0001','warehouse_id',NULL)));
  EXCEPTION WHEN SQLSTATE '22023' THEN denied:=true;
  END;
  IF NOT denied
     OR (SELECT delivered_qty FROM bmk.sales_order_lines WHERE id=cycle_so_line)<>2
     OR (SELECT count(*) FROM bmk.deliveries WHERE so_id=cycle_so)<>1 THEN
    RAISE EXCEPTION 'O2C excess delivery was accepted or left partial state';
  END IF;
  cycle_so_invoice:=public.bmk_invoice_so(t,c,b,cycle_so,'UAT-SO-CYCLE-INV-001',DATE '2026-06-13',vat_payable,5,
    jsonb_build_array(jsonb_build_object('so_line_id',cycle_so_line,'quantity','2.0000','amount','100.0000')));
  SELECT journal_id INTO cycle_so_invoice_journal FROM bmk.ar_invoices WHERE id=cycle_so_invoice AND status='POSTED';
  cycle_so_receipt:=public.bmk_save_ar_receipt(t,c,b,NULL,customer,'UAT-SO-CYCLE-REC-001',DATE '2026-06-14',cash,'AED',105,
    jsonb_build_array(jsonb_build_object('invoice_id',cycle_so_invoice,'amount','105.0000')));
  cycle_so_receipt_journal:=public.bmk_post_ar_receipt(t,c,b,cycle_so_receipt);

  IF NOT EXISTS (
    SELECT 1 FROM bmk.sales_orders o JOIN bmk.sales_order_lines l
      ON l.tenant_id=o.tenant_id AND l.company_id=o.company_id AND l.so_id=o.id
    WHERE o.id=cycle_so AND o.status='INVOICED' AND l.id=cycle_so_line
      AND l.delivered_qty=2 AND l.invoiced_qty=2
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.deliveries d JOIN bmk.delivery_lines dl
      ON dl.tenant_id=d.tenant_id AND dl.company_id=d.company_id AND dl.delivery_id=d.id
    WHERE d.id=cycle_delivery AND d.so_id=cycle_so AND dl.so_line_id=cycle_so_line AND dl.quantity=2
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.ar_invoices WHERE id=cycle_so_invoice AND status='POSTED'
      AND journal_id=cycle_so_invoice_journal AND total=105 AND tax_amount=5
      AND tax_account_id=vat_payable AND paid_amount=105
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.ar_receipts r JOIN bmk.ar_receipt_allocations al
      ON al.tenant_id=r.tenant_id AND al.company_id=r.company_id AND al.receipt_id=r.id
    WHERE r.id=cycle_so_receipt AND r.status='POSTED' AND r.journal_id=cycle_so_receipt_journal
      AND al.invoice_id=cycle_so_invoice AND al.amount=105
  ) THEN
    RAISE EXCEPTION 'O2C order/delivery/invoice/receipt link or settlement is incomplete';
  END IF;

  denied:=false;
  BEGIN
    PERFORM public.bmk_invoice_so(t,c,b,cycle_so,'UAT-SO-CYCLE-INV-001',DATE '2026-06-13',vat_payable,5,
      jsonb_build_array(jsonb_build_object('so_line_id',cycle_so_line,'quantity','2.0000','amount','100.0000')));
  EXCEPTION WHEN check_violation OR unique_violation THEN denied:=true;
  END;
  IF NOT denied OR (SELECT count(*) FROM bmk.ar_invoices WHERE tenant_id=t AND company_id=c
      AND invoice_number='UAT-SO-CYCLE-INV-001')<>1
     OR (SELECT invoiced_qty FROM bmk.sales_order_lines WHERE id=cycle_so_line)<>2 THEN
    RAISE EXCEPTION 'O2C retry duplicated an invoice or changed billed quantity';
  END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_invoice_so(t,c,b,cycle_so,'UAT-SO-CYCLE-OVERBILL-001',DATE '2026-06-13',vat_payable,5,
      jsonb_build_array(jsonb_build_object('so_line_id',cycle_so_line,'quantity','0.0001','amount','0.0100')));
  EXCEPTION WHEN check_violation THEN denied:=true;
  END;
  IF NOT denied
     OR (SELECT count(*) FROM bmk.ar_invoices WHERE tenant_id=t AND company_id=c
         AND invoice_number IN ('UAT-SO-CYCLE-INV-001','UAT-SO-CYCLE-OVERBILL-001'))<>1
     OR (SELECT invoiced_qty FROM bmk.sales_order_lines WHERE id=cycle_so_line)<>2 THEN
    RAISE EXCEPTION 'O2C over-invoicing exceeded the ordered quantity or left partial state';
  END IF;

  -- P2P: order -> receipt -> posted AP invoice -> allocated payment.
  cycle_po:=public.bmk_save_po(t,c,b,NULL,supplier,'UAT-PO-CYCLE-001',DATE '2026-06-12','AED','UAT P2P cycle',
    jsonb_build_array(jsonb_build_object('item_id',NULL,'description','UAT service','quantity','2.0000',
      'unit_price','40.0000','expense_account_id',expense)));
  SELECT id INTO cycle_po_line FROM bmk.purchase_order_lines WHERE po_id=cycle_po AND line_no=1;
  PERFORM public.bmk_approve_po(t,c,b,cycle_po);
  result:=public.bmk_receive_po(t,c,b,cycle_po,DATE '2026-06-13',expense,
    jsonb_build_array(jsonb_build_object('po_line_id',cycle_po_line,'quantity','2.0000','warehouse_id',NULL)));
  cycle_receipt:=(result->>'goods_receipt_id')::uuid;
  IF result->>'fully_received' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'P2P receipt did not complete the approved order: %',result;
  END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_receive_po(t,c,b,cycle_po,DATE '2026-06-13',expense,
      jsonb_build_array(jsonb_build_object('po_line_id',cycle_po_line,'quantity','0.0001','warehouse_id',NULL)));
  EXCEPTION WHEN SQLSTATE '22023' THEN denied:=true;
  END;
  IF NOT denied
     OR (SELECT received_qty FROM bmk.purchase_order_lines WHERE id=cycle_po_line)<>2
     OR (SELECT count(*) FROM bmk.goods_receipts WHERE po_id=cycle_po)<>1 THEN
    RAISE EXCEPTION 'P2P excess receipt was accepted or left partial state';
  END IF;
  cycle_po_invoice:=public.bmk_invoice_po(t,c,b,cycle_po,'UAT-PO-CYCLE-INV-001',DATE '2026-06-13',NULL,0,expense,
    jsonb_build_array(jsonb_build_object('po_line_id',cycle_po_line,'quantity','2.0000','amount','80.0000')));
  SELECT journal_id INTO cycle_po_invoice_journal FROM bmk.ap_invoices WHERE id=cycle_po_invoice AND status='POSTED';
  cycle_po_payment:=public.bmk_save_ap_payment(t,c,b,NULL,supplier,'UAT-PO-CYCLE-PAY-001',DATE '2026-06-14',cash,'AED',80,
    jsonb_build_array(jsonb_build_object('invoice_id',cycle_po_invoice,'amount','80.0000')));
  cycle_po_payment_journal:=public.bmk_post_ap_payment(t,c,b,cycle_po_payment);

  IF NOT EXISTS (
    SELECT 1 FROM bmk.purchase_orders o JOIN bmk.purchase_order_lines l
      ON l.tenant_id=o.tenant_id AND l.company_id=o.company_id AND l.po_id=o.id
    WHERE o.id=cycle_po AND o.status='INVOICED' AND l.id=cycle_po_line
      AND l.received_qty=2 AND l.invoiced_qty=2
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.goods_receipts r JOIN bmk.goods_receipt_lines rl
      ON rl.tenant_id=r.tenant_id AND rl.company_id=r.company_id AND rl.receipt_id=r.id
    WHERE r.id=cycle_receipt AND r.po_id=cycle_po AND rl.po_line_id=cycle_po_line AND rl.quantity=2
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.ap_invoices WHERE id=cycle_po_invoice AND status='POSTED'
      AND journal_id=cycle_po_invoice_journal AND total=80 AND paid_amount=80
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.ap_payments p JOIN bmk.ap_payment_allocations al
      ON al.tenant_id=p.tenant_id AND al.company_id=p.company_id AND al.payment_id=p.id
    WHERE p.id=cycle_po_payment AND p.status='POSTED' AND p.journal_id=cycle_po_payment_journal
      AND al.invoice_id=cycle_po_invoice AND al.amount=80
  ) THEN
    RAISE EXCEPTION 'P2P order/receipt/invoice/payment link or settlement is incomplete';
  END IF;

  -- Verify document-to-ledger account determination, not only journal balance.
  IF (SELECT count(*) FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_so_invoice_journal)<>3
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_so_invoice_journal
        AND account_id=ar_control AND debit=105 AND credit=0
     )
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_so_invoice_journal
        AND account_id=revenue AND debit=0 AND credit=100
     )
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_so_invoice_journal
        AND account_id=vat_payable AND debit=0 AND credit=5
     )
     OR (SELECT count(*) FROM bmk.journal_lines
         WHERE tenant_id=t AND company_id=c AND journal_id=cycle_so_receipt_journal)<>2
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_so_receipt_journal
        AND account_id=(SELECT gl_account_id FROM bmk.cash_accounts WHERE id=cash)
        AND debit=105 AND credit=0
     )
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_so_receipt_journal
        AND account_id=ar_control AND debit=0 AND credit=105
     )
     OR (SELECT count(*) FROM bmk.journal_lines
         WHERE tenant_id=t AND company_id=c AND journal_id=cycle_po_invoice_journal)<>2
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_po_invoice_journal
        AND account_id=expense AND debit=80 AND credit=0
     )
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_po_invoice_journal
        AND account_id=ap_control AND debit=0 AND credit=80
     )
     OR (SELECT count(*) FROM bmk.journal_lines
         WHERE tenant_id=t AND company_id=c AND journal_id=cycle_po_payment_journal)<>2
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_po_payment_journal
        AND account_id=ap_control AND debit=80 AND credit=0
     )
     OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=cycle_po_payment_journal
        AND account_id=(SELECT gl_account_id FROM bmk.cash_accounts WHERE id=cash)
        AND debit=0 AND credit=80
     ) THEN
    RAISE EXCEPTION 'O2C/P2P document amounts did not post to the expected control, revenue, expense and cash accounts';
  END IF;

  denied:=false;
  BEGIN
    PERFORM public.bmk_invoice_po(t,c,b,cycle_po,'UAT-PO-CYCLE-INV-001',DATE '2026-06-13',NULL,0,expense,
      jsonb_build_array(jsonb_build_object('po_line_id',cycle_po_line,'quantity','2.0000','amount','80.0000')));
  EXCEPTION WHEN check_violation OR unique_violation THEN denied:=true;
  END;
  IF NOT denied OR (SELECT count(*) FROM bmk.ap_invoices WHERE tenant_id=t AND company_id=c
      AND supplier_id=supplier AND invoice_number='UAT-PO-CYCLE-INV-001')<>1
     OR (SELECT invoiced_qty FROM bmk.purchase_order_lines WHERE id=cycle_po_line)<>2 THEN
    RAISE EXCEPTION 'P2P retry duplicated an invoice or changed billed quantity';
  END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_invoice_po(t,c,b,cycle_po,'UAT-PO-CYCLE-OVERBILL-001',DATE '2026-06-13',NULL,0,expense,
      jsonb_build_array(jsonb_build_object('po_line_id',cycle_po_line,'quantity','0.0001','amount','0.0100')));
  EXCEPTION WHEN check_violation THEN denied:=true;
  END;
  IF NOT denied
     OR (SELECT count(*) FROM bmk.ap_invoices WHERE tenant_id=t AND company_id=c
         AND supplier_id=supplier
         AND invoice_number IN ('UAT-PO-CYCLE-INV-001','UAT-PO-CYCLE-OVERBILL-001'))<>1
     OR (SELECT invoiced_qty FROM bmk.purchase_order_lines WHERE id=cycle_po_line)<>2 THEN
    RAISE EXCEPTION 'P2P over-invoicing exceeded the ordered quantity or left partial state';
  END IF;

  IF EXISTS (
    SELECT 1 FROM bmk.journal_entries e
    JOIN bmk.journal_lines l ON l.tenant_id=e.tenant_id AND l.company_id=e.company_id AND l.journal_id=e.id
    WHERE e.id IN (cycle_so_invoice_journal,cycle_so_receipt_journal,cycle_po_invoice_journal,cycle_po_payment_journal)
    GROUP BY e.id HAVING count(l.journal_id)<2 OR sum(l.debit)<>sum(l.credit)
  ) THEN
    RAISE EXCEPTION 'Integrated O2C/P2P posting produced an unbalanced journal';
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

  PERFORM set_config('test.uid',actor_other::text,true);
  denied:=false;
  BEGIN
    result:=public.bmk_ar_workspace(t,c,NULL);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Tenant two user read tenant one AR invoice data'; END IF;
  denied:=false;
  BEGIN
    result:=public.bmk_sales_workspace(t,c,NULL);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Tenant two user read tenant one sales order data'; END IF;

  RAISE NOTICE 'PASS: AR/AP and O2C/P2P cycles, VAT account mapping, retry guards, settlement/GL reconciliation and cross-scope denial';
END $ar_ap$;
ROLLBACK;
