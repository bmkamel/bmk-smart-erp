-- 0083 Lovable Security 18-finding regression. Rollback-only.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  b1 uuid:=gen_random_uuid(); b2 uuid:=gen_random_uuid();
  auth_reader uuid:=gen_random_uuid(); reader_u uuid:=gen_random_uuid();
  auth_checker uuid:=gen_random_uuid(); checker_u uuid:=gen_random_uuid();
  supplier uuid:=gen_random_uuid(); acct uuid:=gen_random_uuid();
  item uuid:=gen_random_uuid(); wh1 uuid:=gen_random_uuid(); wh2 uuid:=gen_random_uuid();
  tr_null uuid:=gen_random_uuid(); tr_b2 uuid:=gen_random_uuid();
  denied boolean; src text; fn text;
BEGIN
  -- Catalog: record-branch actor gate on every posting/approval/draft-edit RPC.
  FOREACH fn IN ARRAY ARRAY['bmk_post_ap_invoice','bmk_post_ar_invoice','bmk_post_stock_transfer',
      'bmk_post_stock_movement','bmk_approve_stock_transfer','bmk_save_so','bmk_confirm_so',
      'bmk_save_po','bmk_save_ap_invoice','bmk_save_ar_invoice','bmk_save_ap_payment','bmk_save_ar_receipt'] LOOP
    SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname=fn;
    IF src IS NULL OR src NOT LIKE '%actor_can_branch%' THEN
      RAISE EXCEPTION '% missing record-branch actor gate', fn; END IF;
  END LOOP;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_create_stock_movement';
  IF src NOT LIKE '%warehouse branch%' THEN RAISE EXCEPTION 'create movement warehouse branch gate missing'; END IF;
  -- Catalog: write permission + module gates, no ledger.read writers left.
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_save_allocation';
  IF src LIKE '%ledger.read%' OR src NOT LIKE '%masterdata.manage%'
     OR src NOT LIKE '%require_module(t,c,''gl'')%' OR src NOT LIKE '%cost_centers%' THEN
    RAISE EXCEPTION 'save_allocation still read-only-writable/ungated/unscoped'; END IF;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_save_po';
  IF src LIKE '%ledger.read%' OR src NOT LIKE '%procurement.manage%'
     OR src NOT LIKE '%require_module(t,c,''procurement'')%' OR src NOT LIKE '%Supplier outside company%' THEN
    RAISE EXCEPTION 'save_po still read-only-writable/ungated/unscoped'; END IF;
  FOREACH fn IN ARRAY ARRAY['bmk_balances_by_dimension','bmk_open_items_workspace'] LOOP
    SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
     WHERE n.nspname='public' AND p.proname=fn;
    IF src NOT LIKE '%require_module(t,c,''gl'')%' THEN RAISE EXCEPTION '% missing gl gate', fn; END IF;
  END LOOP;
  -- Catalog: education scoping.
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_promote_students';
  IF src NOT LIKE '%UPDATE bmk.enrollments SET status=v_action WHERE student_id=v_student AND academic_year_id=p_from_year AND tenant_id=t AND company_id=c%' THEN
    RAISE EXCEPTION 'promote enrollment update unscoped'; END IF;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_record_attendance';
  IF src NOT LIKE '%Section outside company%' OR src NOT LIKE '%attendance.tenant_id=t%' THEN
    RAISE EXCEPTION 'attendance unscoped'; END IF;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_enter_result';
  IF src NOT LIKE '%Student outside company%' THEN RAISE EXCEPTION 'enter_result student unscoped'; END IF;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_bill_student_fee';
  IF src NOT LIKE '%Academic year outside company%' THEN RAISE EXCEPTION 'bill_student_fee year unscoped'; END IF;
  -- fx_rate: member-only body and no client grant.
  IF has_function_privilege('authenticated','bmk.fx_rate(uuid,text,text,date)','EXECUTE')
     OR has_function_privilege('anon','bmk.fx_rate(uuid,text,text,date)','EXECUTE') THEN
    RAISE EXCEPTION 'fx_rate still client-executable'; END IF;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='bmk' AND p.proname='fx_rate';
  IF src NOT LIKE '%tenant_memberships%' THEN RAISE EXCEPTION 'fx_rate membership gate missing'; END IF;

  -- Behavior fixtures.
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'LS18-'||left(t::text,8),'Security 18');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES(t,c,b1,'B1','Branch 1'),(t,c,b2,'B2','Branch 2');
  INSERT INTO auth.users(id,email) VALUES(auth_reader,'reader18@example.invalid'),(auth_checker,'checker18@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(reader_u,'Reader'),(checker_u,'Checker');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(auth_reader,reader_u),(auth_checker,checker_u);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,reader_u,true),(t,checker_u,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id,company_id,branch_id) VALUES
    (t,reader_u,'ledger_reader',g,c,NULL),(t,checker_u,'journal_checker',g,c,b1);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status) VALUES(t,current_date-1,current_date+30,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES
    (t,'gl',true),(t,'procurement',true),(t,'inventory',true),(t,'education',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active) VALUES(t,c,acct,'1000','Cash',true);
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name) VALUES(t,c,supplier,'S1','Supplier');
  INSERT INTO bmk.items(tenant_id,company_id,id,sku,name) VALUES(t,c,item,'I1','Item');
  INSERT INTO bmk.warehouses(tenant_id,company_id,id,branch_id,code,name) VALUES
    (t,c,wh1,b1,'W1','WH 1'),(t,c,wh2,b2,'W2','WH 2');
  INSERT INTO bmk.stock_transfers(tenant_id,company_id,id,branch_id,transfer_number,request_key,transfer_date,
      item_id,from_warehouse_id,to_warehouse_id,quantity,status,created_by)
    VALUES(t,c,tr_null,NULL,'TR-N',gen_random_uuid(),current_date,item,wh1,wh2,1,'DRAFT',reader_u),
          (t,c,tr_b2,b2,'TR-B2',gen_random_uuid(),current_date,item,wh1,wh2,1,'DRAFT',reader_u);

  -- Read-only ledger user cannot write allocations or purchase orders.
  PERFORM set_config('test.uid',auth_reader::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_save_allocation(t,c,NULL,'A1','Alloc',acct,NULL,'[]'::jsonb,true);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'reader wrote allocation rule'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_po(t,c,NULL,NULL,supplier,'PO1',current_date,'AED',NULL,'[]'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'reader wrote purchase order'; END IF;

  -- Branch-scoped checker cannot approve a company-wide or other-branch transfer,
  -- even by supplying the transfer branch as b.
  PERFORM set_config('test.uid',auth_checker::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_approve_stock_transfer(t,c,NULL,tr_null);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'branch checker approved company-wide transfer'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_approve_stock_transfer(t,c,b2,tr_b2);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'branch checker approved other-branch transfer'; END IF;
  RAISE NOTICE 'PASS: 0083 18-finding scope';
END $test$;
ROLLBACK;
