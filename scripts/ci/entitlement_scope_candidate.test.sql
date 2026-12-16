-- Disposable CI database ONLY; the proposal is rolled back after tests.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $guard$;
SELECT to_regprocedure('public.bmk_session()') IS NULL AS need_session \gset
\if :need_session
\ir ../../supabase/migrations/20261204121000_bmk_session.sql
\endif
BEGIN;
\ir ../../drizzle/migrations/0055_bmk_entitlement_scope.sql
\ir candidates/entitlement_scope.sql

DO $test$
DECLARE
  t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid();
  g1 uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid(); g3 uuid:=gen_random_uuid();
  c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid();
  b1 uuid:=gen_random_uuid(); b2 uuid:=gen_random_uuid(); b3 uuid:=gen_random_uuid();
  a1 uuid:=gen_random_uuid(); u1 uuid:=gen_random_uuid(); a2 uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid();
  a3 uuid:=gen_random_uuid(); u3 uuid:=gen_random_uuid(); a4 uuid:=gen_random_uuid(); u4 uuid:=gen_random_uuid();
  a5 uuid:=gen_random_uuid(); a6 uuid:=gen_random_uuid();
  row_data jsonb; target record; denied boolean; invite_id uuid; invite_scope record; new_company uuid;
  unsafe_rpc text;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t1,'TEST-'||t1,'Tenant A'),(t2,'TEST-'||t2,'Tenant B');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t1,g1,'G1','Group A'),(t1,g2,'G2','Group B'),(t2,g3,'G3','Group C');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t1,c1,g1,'C1','Company A','AED'),(t1,c2,g2,'C2','Company B','KWD'),(t2,c3,g3,'C3','Company C','USD');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES(t1,c1,b1,'B1','Branch A'),(t1,c2,b2,'B2','Branch B'),(t2,c3,b3,'B3','Branch C');
  INSERT INTO auth.users(id) VALUES(a1),(a2),(a3),(a4),(a5),(a6);
  INSERT INTO bmk.users(id) VALUES(u1),(u2),(u3),(u4);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(a1,u1),(a2,u2),(a3,u3),(a4,u4);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t1,u1,true),(t1,u2,true),(t1,u3,true),(t1,u4,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t1,u1,'company_admin',c1);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id) VALUES(t1,u2,'group_admin',g1);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id,branch_id)
    VALUES(t1,u3,'journal_maker',c1,b1);
  INSERT INTO bmk.platform_admins(auth_user_id,display_name,active)
    VALUES(a5,'Active platform admin',true),(a6,'Inactive platform admin',false);
  PERFORM set_config('test.uid',a1::text,true);
  row_data:=public.bmk_my_entitlements(t1,c1);
  IF (row_data->>'managed')::boolean IS DISTINCT FROM false OR (row_data->>'subscription_active')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Unmanaged company compatibility failed';
  END IF;
  PERFORM set_config('test.uid',a3::text,true);
  row_data:=public.bmk_my_entitlements(t1,c1);
  IF row_data->>'managed' IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'Company-scoped finance role could not read its entitlement';
  END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_my_entitlements(t1,c2); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Finance role accessed another company entitlement'; END IF;
  PERFORM set_config('test.uid',a4::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_my_entitlements(t1,c1); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Tenant member without a company role accessed entitlement'; END IF;
  PERFORM set_config('test.uid',a5::text,true);
  row_data:=public.bmk_my_entitlements(t2,c3);
  IF row_data IS NULL THEN RAISE EXCEPTION 'Active platform admin could not inspect an existing company'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_my_entitlements(t2,gen_random_uuid()); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Platform admin read entitlement for a nonexistent company'; END IF;
  PERFORM set_config('test.uid',a6::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_my_entitlements(t1,c1); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Inactive platform admin accessed entitlement'; END IF;
  PERFORM set_config('test.uid',a1::text,true);
  PERFORM public.bmk_set_company_settings(t1,c1,NULL,NULL,NULL);
  IF public.bmk_company_settings_get(t1,c1)->>'company_id' IS DISTINCT FROM c1::text THEN
    RAISE EXCEPTION 'Company admin could not access its company settings';
  END IF;
  FOR target IN SELECT * FROM (VALUES (t1,c2),(t2,c3),(t1,c3),(t2,c1),(t1,gen_random_uuid()),(t1,NULL::uuid),(NULL::uuid,c1)) AS x(tenant,company) LOOP
    denied:=false;
    BEGIN PERFORM public.bmk_my_entitlements(target.tenant,target.company);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
    IF NOT denied THEN RAISE EXCEPTION 'Unauthorized entitlement lookup: %',target; END IF;
  END LOOP;
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status) VALUES(t1,current_date-1,current_date+1,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t1,'gl',true);
  row_data:=public.bmk_my_entitlements(t1,c1);
  IF (row_data->>'subscription_active')::boolean IS DISTINCT FROM true OR (row_data->>'managed')::boolean IS DISTINCT FROM true
     OR NOT (row_data->'enabled_modules' ? 'gl') THEN RAISE EXCEPTION 'Active subscribed module missing'; END IF;
  INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES(t1,c1,'gl',false);
  IF public.bmk_my_entitlements(t1,c1)->'enabled_modules' ? 'gl' THEN RAISE EXCEPTION 'Disabled company module exposed'; END IF;
  PERFORM set_config('test.uid',a2::text,true);
  PERFORM public.bmk_set_company_modules(t1,c1,ARRAY['gl']);
  denied:=false;
  BEGIN PERFORM public.bmk_set_company_modules(t1,c2,ARRAY['gl']); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin changed another group company modules'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_set_company_modules(t2,c3,ARRAY['gl']); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin changed another tenant company modules'; END IF;
  invite_id:=public.bmk_invite_admin(t1,'group-peer-'||t1||'@example.test','group_admin',c1);
  SELECT group_id,company_id INTO invite_scope FROM bmk.admin_invites WHERE id=invite_id;
  IF invite_scope.group_id IS DISTINCT FROM g1 OR invite_scope.company_id IS NOT NULL THEN
    RAISE EXCEPTION 'Group admin invite was not restricted to the selected group';
  END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_invite_admin(t1,'other-group-'||t1||'@example.test','company_admin',c2);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin invited an admin into another group'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_invite_admin(t1,'unscoped-'||t1||'@example.test','group_admin',NULL);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin created an unscoped group admin invite'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_invite_admin(t1,'other-tenant-'||t1||'@example.test','company_admin',c3);
  EXCEPTION WHEN SQLSTATE '22023' THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin invited an admin into another tenant'; END IF;
  row_data:=public.bmk_group_overview(t1);
  IF jsonb_array_length(row_data->'groups')<>1 OR jsonb_array_length(row_data->'companies')<>1
    OR NOT EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(row_data->'companies') company WHERE company->>'id'=c1::text)
    OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_array_elements(row_data->'companies') company WHERE company->>'id'=c2::text) THEN
    RAISE EXCEPTION 'Group overview exposed data outside the assigned group';
  END IF;
  new_company:=public.bmk_group_create_company(t1,g1,'OWN-'||t1,'Owned company','AED','OWN-B','Owned branch');
  IF NOT EXISTS (SELECT 1 FROM bmk.companies WHERE id=new_company AND tenant_id=t1 AND group_id=g1) THEN
    RAISE EXCEPTION 'Group admin could not create a company in its own group';
  END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_group_create_company(t1,g2,'OTHER-'||t1,'Other company','AED','OTHER-B','Other branch');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin created a company in another group'; END IF;
  PERFORM public.bmk_set_company_settings(t1,c1,NULL,NULL,NULL);
  IF public.bmk_company_settings_get(t1,c1)->>'company_id' IS DISTINCT FROM c1::text THEN
    RAISE EXCEPTION 'Group admin could not access its company settings';
  END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_company_settings_get(t1,c2); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin read company settings outside the assigned group'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_set_company_settings(t1,c2,NULL,NULL,NULL); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin changed company settings outside the assigned group'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_company_settings_get(t2,c3); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin read another tenant company settings'; END IF;
  UPDATE bmk.tenant_subscriptions SET ends_on=current_date-1, starts_on=current_date-2 WHERE tenant_id=t1;
  row_data:=public.bmk_my_entitlements(t1,c1);
  IF (row_data->>'subscription_active')::boolean IS DISTINCT FROM false OR jsonb_array_length(row_data->'enabled_modules')<>0 THEN RAISE EXCEPTION 'Expired entitlement active'; END IF;
  PERFORM public.bmk_my_entitlements(t1,c1);
  denied:=false;
  BEGIN PERFORM public.bmk_my_entitlements(t1,c2); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Group admin accessed another group'; END IF;
  UPDATE bmk.tenant_memberships SET active=false WHERE tenant_id=t1 AND user_id=u1;
  PERFORM set_config('test.uid',a1::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_my_entitlements(t1,c1); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Inactive member accepted'; END IF;
  PERFORM set_config('test.uid','',true);
  denied:=false;
  BEGIN PERFORM public.bmk_my_entitlements(t1,c1); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Anonymous lookup accepted'; END IF;
  IF has_function_privilege('anon','public.bmk_my_entitlements(uuid,uuid)','EXECUTE') OR
    NOT has_function_privilege('authenticated','public.bmk_my_entitlements(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Incorrect RPC grants'; END IF;
  SELECT p.oid::regprocedure::text INTO unsafe_rpc
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public'
    AND pg_catalog.left(p.proname,4)='bmk_'
    AND p.prosecdef
    AND (pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
      OR pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE'))
    AND NOT EXISTS (
      SELECT 1
      FROM pg_catalog.unnest(coalesce(p.proconfig,ARRAY[]::text[])) AS setting(value)
      WHERE setting.value = 'search_path=""'
    )
  LIMIT 1;
  IF unsafe_rpc IS NOT NULL THEN
    RAISE EXCEPTION 'API-exposed SECURITY DEFINER RPC must pin an empty search_path: %',unsafe_rpc;
  END IF;
  RAISE NOTICE 'PASS entitlement scope: company/group/branch roles, roleless and inactive members, tenant isolation, subscription and RPC grants; related scope candidate RPCs';
END $test$;
ROLLBACK;
