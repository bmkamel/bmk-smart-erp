-- 0082 Lovable Security current-findings regression. Rollback-only.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  auth_reader uuid:=gen_random_uuid(); reader_u uuid:=gen_random_uuid();
  cust uuid:=gen_random_uuid(); denied boolean; src text;
BEGIN
  -- Catalog: every 0082 gate is present in the live function bodies.
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='bmk' AND p.proname='edu_can_write';
  IF src LIKE '%ledger.read%' OR src NOT LIKE '%education.manage%' THEN
    RAISE EXCEPTION 'edu_can_write still grants read-only writers'; END IF;
  FOR src IN SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN
      ('bmk_save_exchange_rate','bmk_fx_revalue') LOOP
    IF src NOT LIKE '%require_module(t,c,''gl'')%' THEN RAISE EXCEPTION 'FX gate missing'; END IF;
  END LOOP;
  FOR src IN SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN
      ('bmk_save_warehouse','bmk_save_item','bmk_create_stock_movement',
       'bmk_post_stock_movement','bmk_inventory_workspace') LOOP
    IF src NOT LIKE '%require_module(t,c,''inventory'')%' THEN RAISE EXCEPTION 'inventory gate missing'; END IF;
  END LOOP;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_tax_workspace';
  IF src NOT LIKE '%require_module(t,c,''tax'')%' THEN RAISE EXCEPTION 'tax gate missing'; END IF;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_partners_workspace';
  IF src NOT LIKE '%company_module_enabled(t,c,''ar'')%' THEN RAISE EXCEPTION 'partners gate missing'; END IF;
  SELECT pg_get_functiondef(p.oid) INTO src FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND p.proname='bmk_save_so';
  IF src LIKE '%ledger.read%' OR src NOT LIKE '%sales.manage%'
     OR src NOT LIKE '%Customer outside company%' THEN
    RAISE EXCEPTION 'save_so still read-only-writable or unscoped'; END IF;

  -- Behavior: ledger_reader cannot write education or sales.
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'LS82-'||left(t::text,8),'Security current');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
  INSERT INTO auth.users(id,email) VALUES(auth_reader,'reader82@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(reader_u,'Reader');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(auth_reader,reader_u);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,reader_u,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id,company_id,branch_id)
    VALUES(t,reader_u,'ledger_reader',g,c,NULL);
  INSERT INTO bmk.customers(tenant_id,company_id,id,code,name) VALUES(t,c,cust,'CU','Customer');
  PERFORM set_config('test.uid',auth_reader::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_save_term(t,c,NULL,gen_random_uuid(),'T1','Term',current_date,current_date+30);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'reader wrote education term'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_so(t,c,NULL,NULL,cust,'SO1',current_date,'AED',NULL,'[]'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'reader wrote sales order'; END IF;
  RAISE NOTICE 'PASS: 0082 current-finding scope';
END $test$;
ROLLBACK;
