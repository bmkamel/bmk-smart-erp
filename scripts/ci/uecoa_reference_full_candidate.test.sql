\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_group_templates.sql
\ir candidates/uecoa_legacy_write_gate.sql
\ir candidates/uecoa_code_allocator.sql
\ir candidates/uecoa_create_account.sql
\ir candidates/uecoa_template_release.sql
\ir candidates/uecoa_template_apply.sql
\ir candidates/uecoa_reconcile_existing.sql
\ir candidates/uecoa_platform_bootstrap.sql
\ir candidates/uecoa_seed_approved_group.sql
\ir candidates/uecoa_prepare_existing.sql
-- Read the preserved JSON using psql's client-side shell substitution.
\set reference_json `python3 -c 'import json; print(json.dumps(json.load(open("data/finance/BMK_NEXUS_UECOA_V1.1.json")),ensure_ascii=False,separators=(",",":")))' `
SELECT bmk.uecoa_validate_template(:'reference_json'::jsonb);
SELECT set_config('test.uecoa_reference',:'reference_json',true);
DO $test$
DECLARE t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid();
 u uuid:=gen_random_uuid(); au uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid(); au2 uuid:=gen_random_uuid();
 g2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid(); c4 uuid:=gen_random_uuid();
 c5 uuid:=gen_random_uuid(); item record; new_parent uuid; prepared jsonb; before_chart jsonb;
 child_id uuid; child_ref uuid; tid uuid; payload jsonb:=current_setting('test.uecoa_reference')::jsonb; n int; a uuid; ref_id uuid; denied boolean;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Full reference');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','New','AED'),(t,c2,g,'C2','Existing','AED');
 INSERT INTO auth.users(id) VALUES(au),(au2);
 INSERT INTO bmk.users(id) VALUES(u),(u2);
 INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(au,u),(au2,u2);
 INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,u,true),(t,u2,true);
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id) VALUES(t,u,'group_admin',g),(t,u2,'group_admin',g);
 PERFORM set_config('test.uid',au::text,true);
 tid:=bmk.uecoa_register_group_template(t,g,'V1.1',payload);
 PERFORM set_config('test.uid',au2::text,true);
 denied:=false;
 BEGIN PERFORM public.bmk_seed_accounts(t,c); EXCEPTION WHEN object_not_in_prerequisite_state THEN denied:=true; END;
 IF NOT denied OR EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Unapproved seed permitted'; END IF;
 PERFORM bmk.uecoa_approve_template(t,g,tid);
 n:=public.bmk_seed_accounts(t,c);
 IF public.bmk_seed_accounts(t,c)<>0 THEN RAISE EXCEPTION 'Repeated seed changed existing chart'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code !~ '^[0-9]{9}$') THEN RAISE EXCEPTION 'Legacy seed code returned'; END IF;
 IF (SELECT count(*) FROM bmk.translations tr JOIN bmk.chart_of_accounts ac ON ac.tenant_id=tr.tenant_id AND ac.id=tr.entity_id WHERE ac.tenant_id=t AND ac.company_id=c AND tr.entity_type='account' AND tr.field='name' AND tr.lang IN ('ar','en'))<>792 THEN RAISE EXCEPTION 'Seed bilingual coverage mismatch'; END IF;
 IF n<>396 OR (SELECT count(*) FROM bmk.uecoa_company_template_links WHERE tenant_id=t AND company_id=c)<>396
 OR (SELECT count(*) FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND is_postable)<>262
 THEN RAISE EXCEPTION 'Full reference import count mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.chart_of_accounts a JOIN bmk.chart_of_accounts p ON p.id=a.parent_id AND p.tenant_id=t AND p.company_id=c WHERE a.tenant_id=t AND a.company_id=c AND a.code='710000000' AND p.code<>'400000000')
 THEN RAISE EXCEPTION 'Historical hierarchy changed'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.uecoa_code_ranges r JOIN bmk.chart_of_accounts a ON a.id=r.parent_id WHERE r.tenant_id=t AND r.company_id=c AND a.code='400000000') THEN RAISE EXCEPTION 'Exception range configured'; END IF;
 SELECT id INTO STRICT a FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code='110102000';
 PERFORM bmk.uecoa_create_account(t,c,a,'بنك إضافي','Additional bank',true);
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c2,gen_random_uuid(),'100000000','Existing assets',true,false,'ASSET','D') RETURNING id INTO a;
 SELECT (x->>'template_account_id')::uuid INTO ref_id FROM jsonb_array_elements(payload) x WHERE x->>'code'='100000000';
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c2,gen_random_uuid(),a,'110000000','Existing current assets',true,false,'ASSET','D') RETURNING id INTO child_id;
 SELECT (x->>'template_account_id')::uuid INTO child_ref FROM jsonb_array_elements(payload) x WHERE x->>'code'='110000000';
 n:=bmk.uecoa_link_existing_batch(t,c2,g,tid,jsonb_build_array(jsonb_build_object('reference_id',child_ref,'local_id',child_id),jsonb_build_object('reference_id',ref_id,'local_id',a)));
 IF n<>2 THEN RAISE EXCEPTION 'Batch reconciliation count mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE id=a AND name='Existing assets') THEN RAISE EXCEPTION 'Existing master changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bmk.uecoa_company_template_links WHERE tenant_id=t AND company_id=c2 AND account_id=a) THEN RAISE EXCEPTION 'Existing link missing'; END IF;
 IF public.bmk_seed_accounts(t,c2)<>0 OR (SELECT count(*) FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c2)<>2 THEN RAISE EXCEPTION 'Seed overwrote existing chart'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_seed_accounts(gen_random_uuid(),c); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant seed allowed'; END IF;
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g2,'G2','New group');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c3,g2,'C3','Bootstrap','AED'),(t,c4,g2,'C4','Subsidiary','AED');
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id) VALUES(t,u2,'group_admin',g2);
 denied:=false;
 BEGIN PERFORM public.bmk_seed_accounts(t,c3); EXCEPTION WHEN object_not_in_prerequisite_state THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Uninstalled platform default accepted'; END IF;
 INSERT INTO bmk.uecoa_platform_release(version,rows,maker,checker) VALUES('V1.1',payload,u,u2);
 IF public.bmk_seed_accounts(t,c3)<>396 THEN RAISE EXCEPTION 'New group seed failed'; END IF;
 IF public.bmk_seed_accounts(t,c4)<>396 THEN RAISE EXCEPTION 'Subsidiary seed failed'; END IF;
 -- Simulate a pre-engine import by copying the reference chart to a separate company.
 -- Use existing c4 as a fully linked retry fixture and c2 as a partial-chart rejection fixture.
 SELECT jsonb_agg(to_jsonb(ac) ORDER BY ac.code) INTO before_chart FROM bmk.chart_of_accounts ac WHERE ac.tenant_id=t AND ac.company_id=c4;
 SELECT id INTO tid FROM bmk.uecoa_group_templates WHERE tenant_id=t AND group_id=g2;
 prepared:=bmk.uecoa_prepare_existing_chart(t,c4,g2,tid);
 IF prepared->>'linked'<>'0' OR prepared->>'reserved'<>'0' OR prepared->>'ranges_created'<>'0' THEN RAISE EXCEPTION 'Existing complete chart retry changed metadata'; END IF;
 IF before_chart IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(ac) ORDER BY ac.code) FROM bmk.chart_of_accounts ac WHERE ac.tenant_id=t AND ac.company_id=c4) THEN RAISE EXCEPTION 'Existing master mutated'; END IF;
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c5,g2,'C5','Imported existing','AED');
 FOR item IN SELECT ac.*,coalesce(pa.code,'') AS parent_code FROM bmk.chart_of_accounts ac LEFT JOIN bmk.chart_of_accounts pa ON pa.tenant_id=ac.tenant_id AND pa.company_id=ac.company_id AND pa.id=ac.parent_id JOIN jsonb_array_elements(payload) ref ON ref->>'code'=ac.code WHERE ac.tenant_id=t AND ac.company_id=c4 ORDER BY (ref->>'level')::int,ac.code LOOP
 new_parent:=NULL;
 IF item.parent_code<>'' THEN SELECT id INTO STRICT new_parent FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c5 AND code=item.parent_code; END IF;
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,display_code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c5,gen_random_uuid(),new_parent,item.code,item.code,item.name,item.active,item.is_postable,item.account_category,item.normal_side);
 END LOOP;
 SELECT jsonb_agg(to_jsonb(ac) ORDER BY ac.code) INTO before_chart FROM bmk.chart_of_accounts ac WHERE ac.tenant_id=t AND ac.company_id=c5;
 prepared:=bmk.uecoa_prepare_existing_chart(t,c5,g2,tid);
 IF prepared->>'linked'<>'396' OR prepared->>'reserved'<>'396' OR (prepared->>'ranges_created')::int<1 THEN RAISE EXCEPTION 'Existing chart metadata not prepared: %',prepared; END IF;
 IF before_chart IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(ac) ORDER BY ac.code) FROM bmk.chart_of_accounts ac WHERE ac.tenant_id=t AND ac.company_id=c5) THEN RAISE EXCEPTION 'Imported master mutated'; END IF;
 SELECT id INTO STRICT a FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c5 AND code='110102000';
 PERFORM bmk.uecoa_create_account(t,c5,a,'بنك إضافي','Additional bank',true);
 SELECT id INTO tid FROM bmk.uecoa_group_templates WHERE tenant_id=t AND group_id=g;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_prepare_existing_chart(t,c2,g,tid); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Partial chart adoption accepted'; END IF;
 IF public.bmk_seed_accounts(t,c3)<>0 THEN RAISE EXCEPTION 'Bootstrap retry not idempotent'; END IF;
 IF (SELECT count(*) FROM bmk.uecoa_template_releases WHERE tenant_id=t AND group_id=g2)<>1 THEN RAISE EXCEPTION 'Bootstrap release duplicated'; END IF;
 RAISE NOTICE 'PASS approved group seed, platform bootstrap, subsidiaries and repeat safety';
 IF has_function_privilege('authenticated','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE')
 OR has_function_privilege('anon','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Legacy manual save remains exposed'; END IF;
END $test$;
-- Exercise the actual signup RPC, not only direct seed calls.
-- Proposed policy: allow signup without GL; defer chart until GL is enabled.
-- Never grant GL as a side effect of chart provisioning.
DO $signup$
DECLARE au uuid:=gen_random_uuid(); au2 uuid:=gen_random_uuid();
 t uuid; c uuid; g uuid;
 tc text:='UECOA-'||gen_random_uuid()::text; tc2 text:='UECOA-'||gen_random_uuid()::text;
BEGIN
 INSERT INTO auth.users(id) VALUES(au),(au2);
 PERFORM set_config('test.uid',au::text,true);
 t:=public.bmk_signup_group(tc,'UECOA signup','MAIN','UECOA group',
 'مجموعة اختبار','UECOA group','AE','AED',NULL,NULL,30,ARRAY['gl']);
 SELECT id,group_id INTO STRICT c,g FROM bmk.companies WHERE tenant_id=t AND code='MAIN';
 IF (SELECT count(*) FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c)<>396
 OR (SELECT count(*) FROM bmk.uecoa_code_reservations WHERE tenant_id=t AND company_id=c)<>396
 OR (SELECT count(*) FROM bmk.uecoa_code_ranges WHERE tenant_id=t AND company_id=c)<>107
 OR (SELECT count(*) FROM bmk.uecoa_template_releases WHERE tenant_id=t AND group_id=g)<>1
 THEN RAISE EXCEPTION 'Signup chart provisioning incomplete'; END IF;
 IF (SELECT count(*) FROM bmk.translations tr JOIN bmk.chart_of_accounts ac
 ON ac.tenant_id=tr.tenant_id AND ac.id=tr.entity_id WHERE ac.tenant_id=t AND ac.company_id=c
 AND tr.entity_type='account' AND tr.field='name' AND tr.lang IN ('ar','en'))<>792
 THEN RAISE EXCEPTION 'Signup bilingual coverage incomplete'; END IF;
 PERFORM set_config('test.uid',au2::text,true);
 t:=public.bmk_signup_group(tc2,'No GL signup','MAIN','No GL group',
 'مجموعة اختبار','No GL group','AE','AED',NULL,NULL,30,ARRAY['ar']);
 SELECT id,group_id INTO STRICT c,g FROM bmk.companies WHERE tenant_id=t AND code='MAIN';
 IF bmk.company_module_enabled(t,c,'gl') OR EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c)
 OR EXISTS(SELECT 1 FROM bmk.uecoa_template_releases WHERE tenant_id=t AND group_id=g)
 THEN RAISE EXCEPTION 'Deferred signup unexpectedly provisioned GL'; END IF;
 IF public.bmk_seed_accounts(t,c)<>0 THEN RAISE EXCEPTION 'Deferred retry created accounts'; END IF;
 -- Fixture-only subscription change, never done by the seed function.
 INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'gl',true)
 ON CONFLICT(tenant_id,module_code) DO UPDATE SET enabled=true;
 IF public.bmk_seed_accounts(t,c)<>396 THEN RAISE EXCEPTION 'Deferred provisioning failed after GL activation'; END IF;
 IF public.bmk_seed_accounts(t,c)<>0 THEN RAISE EXCEPTION 'Deferred provisioning retry not idempotent'; END IF;
 RAISE NOTICE 'PASS actual signup RPC: full reference and subscription-safe deferred seed';
END $signup$;
ROLLBACK;
