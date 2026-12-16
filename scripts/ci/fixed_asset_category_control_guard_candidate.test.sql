-- Disposable PostgreSQL CI only. The replacement function is rolled back after assertions.
\set ON_ERROR_STOP on
DO $fixture$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $fixture$;
BEGIN;
\ir candidates/fixed_asset_category_control_guard.sql
DO $test$
DECLARE
  t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid();
  g1 uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid();
  c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid();
  admin_auth uuid:=gen_random_uuid(); admin_user uuid:=gen_random_uuid();
  reader_auth uuid:=gen_random_uuid(); reader_user uuid:=gen_random_uuid();
  account_asset uuid:=gen_random_uuid(); account_accum uuid:=gen_random_uuid();
  account_expense uuid:=gen_random_uuid(); account_other_company uuid:=gen_random_uuid();
  account_other_tenant uuid:=gen_random_uuid();
  account_inactive uuid:=gen_random_uuid(); account_parent uuid:=gen_random_uuid();
  account_child uuid:=gen_random_uuid(); category_id uuid; rejected boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES (t1,'ASSET-CAT-'||substr(t1::text,1,8),'Asset category tenant 1'),
    (t2,'ASSET-CAT-'||substr(t2::text,1,8),'Asset category tenant 2');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES
    (t1,g1,'G1','Group one'),(t2,g2,'G2','Group two');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t1,c1,g1,'C1','Company one','AED'),(t1,c2,g1,'C2','Company two','AED'),(t2,c3,g2,'C3','Company three','AED');
  INSERT INTO auth.users(id,email) VALUES
    (admin_auth,'asset-admin-'||admin_auth::text||'@example.invalid'),
    (reader_auth,'asset-reader-'||reader_auth::text||'@example.invalid');
  INSERT INTO bmk.users(id) VALUES (admin_user),(reader_user);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES (admin_auth,admin_user),(reader_auth,reader_user);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES
    (t1,admin_user,true),(t1,reader_user,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES
    (t1,admin_user,'company_admin',c1),(t1,reader_user,'ledger_reader',c1);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES (t1,current_date-1,current_date+1,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled)
    VALUES (t1,'fixed_assets',true);

  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side) VALUES
    (t1,c1,account_asset,'1500','Asset cost',true,true,'ASSET','D'),
    (t1,c1,account_accum,'1590','Accumulated depreciation',true,true,'ASSET','C'),
    (t1,c1,account_expense,'6100','Depreciation expense',true,true,'EXPENSE','D'),
    (t1,c2,account_other_company,'1500','Other company control',true,true,'ASSET','D'),
    (t1,c1,account_inactive,'1510','Inactive control',false,true,'ASSET','D'),
    (t1,c1,account_parent,'1520','Parent control',true,false,'ASSET','D'),
    (t1,c1,account_child,'1521','Child control',true,true,'ASSET','D'),
    (t2,c3,account_other_tenant,'1500','Other tenant control',true,true,'ASSET','D');
  UPDATE bmk.chart_of_accounts SET parent_id=account_parent WHERE id=account_child;

  -- An authorized company administrator can save valid mappings and retains defaults.
  PERFORM set_config('test.uid',admin_auth::text,true);
  category_id:=public.bmk_save_asset_category(t1,c1,NULL,'VEHICLE','Vehicles',
    account_asset,account_accum,account_expense,'STRAIGHT_LINE',0,10,true);
  IF NOT EXISTS (SELECT 1 FROM bmk.asset_categories WHERE id=category_id AND tenant_id=t1
      AND company_id=c1 AND useful_life_months=60 AND salvage_pct=10) THEN
    RAISE EXCEPTION 'Valid category was not saved with compatible defaults';
  END IF;

  rejected:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t1,c2,category_id,'RELOCATED','Wrong company',
    account_asset,account_accum,account_expense,'STRAIGHT_LINE',60,0,true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected OR NOT EXISTS (SELECT 1 FROM bmk.asset_categories WHERE id=category_id AND company_id=c1) THEN
    RAISE EXCEPTION 'Category update crossed company scope';
  END IF;

  -- Read-only ledger membership must not permit changing control accounts.
  PERFORM set_config('test.uid',reader_auth::text,true);
  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_asset_category(t1,c1,NULL,'READONLY','Unauthorized',
      account_asset,account_accum,account_expense,'STRAIGHT_LINE',60,0,true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected OR EXISTS (SELECT 1 FROM bmk.asset_categories WHERE code='READONLY') THEN
    RAISE EXCEPTION 'ledger.read actor changed fixed-asset control mappings';
  END IF;

  PERFORM set_config('test.uid',admin_auth::text,true);
  rejected:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t1,c1,NULL,'FOREIGN','Foreign mapping',
    account_other_company,account_accum,account_expense,'STRAIGHT_LINE',60,0,true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-company control account mapping was accepted'; END IF;

  rejected:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t1,c1,NULL,'FOREIGN-TENANT','Foreign tenant mapping',
    account_other_tenant,account_accum,account_expense,'STRAIGHT_LINE',60,0,true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-tenant control account mapping was accepted'; END IF;

  rejected:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t1,c1,NULL,'INACTIVE','Inactive mapping',
    account_inactive,account_accum,account_expense,'STRAIGHT_LINE',60,0,true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Inactive control account mapping was accepted'; END IF;

  rejected:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t1,c1,NULL,'NONLEAF','Parent mapping',
    account_parent,account_accum,account_expense,'STRAIGHT_LINE',60,0,true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Non-postable/non-leaf control account mapping was accepted'; END IF;

  rejected:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t1,c1,NULL,'BADLIFE','Negative life',
    account_asset,account_accum,account_expense,'STRAIGHT_LINE',-1,0,true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Negative useful life was accepted'; END IF;

  rejected:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t1,c1,NULL,'BADSALVAGE','Bad salvage',
    account_asset,account_accum,account_expense,'STRAIGHT_LINE',60,100.01,true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Out-of-range salvage percentage was accepted'; END IF;

  UPDATE bmk.tenant_module_subscriptions SET enabled=false WHERE tenant_id=t1 AND module_code='fixed_assets';
  rejected:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t1,c1,NULL,'DISABLED','Module disabled',
    account_asset,account_accum,account_expense,'STRAIGHT_LINE',60,0,true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Fixed-asset category write bypassed module entitlement'; END IF;

  IF has_function_privilege('anon',
    'public.bmk_save_asset_category(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,int,numeric,boolean)','EXECUTE')
     OR NOT has_function_privilege('authenticated',
    'public.bmk_save_asset_category(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,int,numeric,boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'Asset category RPC grants changed unexpectedly';
  END IF;
  RAISE NOTICE 'PASS: fixed-asset category writer enforces management permission, company/account scope, module entitlement and financial bounds';
END $test$;
ROLLBACK;
