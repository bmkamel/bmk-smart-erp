-- Disposable PostgreSQL CI only. The replacement RPC is rolled back after assertions.
\set ON_ERROR_STOP on
DO $fixture$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $fixture$;
BEGIN;
\ir candidates/allocation_config_guard.sql
DO $test$
DECLARE
  t1 uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid();
  g1 uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid();
  c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid();
  admin_auth uuid:=gen_random_uuid(); admin_user uuid:=gen_random_uuid();
  reader_auth uuid:=gen_random_uuid(); reader_user uuid:=gen_random_uuid();
  source_account uuid:=gen_random_uuid(); parent_account uuid:=gen_random_uuid();
  child_account uuid:=gen_random_uuid(); inactive_account uuid:=gen_random_uuid();
  other_company_account uuid:=gen_random_uuid(); other_tenant_account uuid:=gen_random_uuid();
  v_rule_id uuid; target1 uuid:=gen_random_uuid(); target2 uuid:=gen_random_uuid();
  rejected boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES
    (t1,'ALLOC-GUARD-'||substr(t1::text,1,8),'Allocation guard tenant one'),
    (t2,'ALLOC-GUARD-'||substr(t2::text,1,8),'Allocation guard tenant two');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES
    (t1,g1,'G1','Group one'),(t2,g2,'G2','Group two');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t1,c1,g1,'C1','Company one','AED'),(t1,c2,g1,'C2','Company two','AED'),
    (t2,c3,g2,'C3','Company three','AED');
  INSERT INTO auth.users(id,email) VALUES
    (admin_auth,'alloc-admin-'||admin_auth::text||'@example.invalid'),
    (reader_auth,'alloc-reader-'||reader_auth::text||'@example.invalid');
  INSERT INTO bmk.users(id) VALUES(admin_user),(reader_user);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES
    (admin_auth,admin_user),(reader_auth,reader_user);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES
    (t1,admin_user,true),(t1,reader_user,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES
    (t1,admin_user,'company_admin',c1),(t1,reader_user,'ledger_reader',c1);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t1,current_date-1,current_date+1,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled)
    VALUES(t1,'gl',true);
  INSERT INTO bmk.chart_of_accounts(
    tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side
  ) VALUES
    (t1,c1,source_account,'5000','Cost pool',true,true,'EXPENSE','D'),
    (t1,c1,parent_account,'5100','Parent',true,false,'EXPENSE','D'),
    (t1,c1,child_account,'5101','Child',true,true,'EXPENSE','D'),
    (t1,c1,inactive_account,'5200','Inactive cost pool',false,true,'EXPENSE','D'),
    (t1,c2,other_company_account,'5000','Other company pool',true,true,'EXPENSE','D'),
    (t2,c3,other_tenant_account,'5000','Other tenant pool',true,true,'EXPENSE','D');
  UPDATE bmk.chart_of_accounts SET parent_id=parent_account WHERE id=child_account;

  -- Company admin can save valid rules with exact 100% allocation.
  PERFORM set_config('test.uid',admin_auth::text,true);
  v_rule_id:=public.bmk_save_allocation(t1,c1,NULL,'ALLOC-1','Valid distribution',
    source_account,NULL,
    jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',60),
                      jsonb_build_object('target_cost_center_id',target2,'pct',40)),true);
  IF NOT EXISTS (SELECT 1 FROM bmk.allocation_rules WHERE id=v_rule_id
      AND tenant_id=t1 AND company_id=c1 AND source_account_id=source_account)
     OR (SELECT round(sum(pct),6) FROM bmk.allocation_targets WHERE allocation_targets.rule_id=v_rule_id)<>100 THEN
    RAISE EXCEPTION 'Authorized allocation rule was not persisted correctly';
  END IF;

  -- A ledger reader cannot create or redirect a financial allocation rule.
  PERFORM set_config('test.uid',reader_auth::text,true);
  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c1,NULL,'READONLY','Unauthorized',source_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',100)),true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected OR EXISTS (SELECT 1 FROM bmk.allocation_rules WHERE code='READONLY') THEN
    RAISE EXCEPTION 'ledger.read actor created a cost-allocation rule';
  END IF;

  -- Company-scoped admin cannot edit a rule using another company/tenant argument.
  PERFORM set_config('test.uid',admin_auth::text,true);
  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c2,v_rule_id,'MOVED','Wrong company',source_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',100)),true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected OR NOT EXISTS (SELECT 1 FROM bmk.allocation_rules WHERE id=v_rule_id AND company_id=c1) THEN
    RAISE EXCEPTION 'Allocation rule update crossed company scope';
  END IF;
  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t2,c3,NULL,'OTHER-TENANT','Wrong tenant',source_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',100)),true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-tenant allocation rule write was accepted'; END IF;

  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c1,NULL,'BAD-SUM','Bad sum',source_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',80)),true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Allocation total other than 100%% was accepted'; END IF;

  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c1,NULL,'NEGATIVE','Negative percent',source_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',-20),
                        jsonb_build_object('target_cost_center_id',target2,'pct',120)),true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Negative allocation percentage was accepted'; END IF;

  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c1,NULL,'BAD-SOURCE','Inactive source',inactive_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',100)),true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Inactive source account was accepted'; END IF;
  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c1,NULL,'NONLEAF-SOURCE','Parent source',parent_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',100)),true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Non-leaf source account was accepted'; END IF;

  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c1,NULL,'FOREIGN-SOURCE','Other company source',other_company_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',100)),true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-company source account was accepted'; END IF;
  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c1,NULL,'FOREIGN-TENANT-SOURCE','Other tenant source',other_tenant_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',100)),true);
  EXCEPTION WHEN SQLSTATE '22023' THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Cross-tenant source account was accepted'; END IF;

  UPDATE bmk.tenant_module_subscriptions SET enabled=false WHERE tenant_id=t1 AND module_code='gl';
  rejected:=false;
  BEGIN
    PERFORM public.bmk_save_allocation(t1,c1,NULL,'NO-GL','Module disabled',source_account,NULL,
      jsonb_build_array(jsonb_build_object('target_cost_center_id',target1,'pct',100)),true);
  EXCEPTION WHEN insufficient_privilege THEN rejected:=true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Allocation writer bypassed GL module entitlement'; END IF;

  IF has_function_privilege('anon',
    'public.bmk_save_allocation(uuid,uuid,uuid,text,text,uuid,uuid,jsonb,boolean)','EXECUTE')
     OR NOT has_function_privilege('authenticated',
    'public.bmk_save_allocation(uuid,uuid,uuid,text,text,uuid,uuid,jsonb,boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'Allocation RPC grants changed unexpectedly';
  END IF;
  RAISE NOTICE 'PASS: cost allocation writer enforces permission, company scope, GL entitlement, active postable source and nonnegative 100%% totals';
END $test$;
ROLLBACK;
