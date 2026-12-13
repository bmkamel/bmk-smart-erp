\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_group_templates.sql
\ir candidates/uecoa_legacy_write_gate.sql
\ir candidates/uecoa_code_allocator.sql
\ir candidates/uecoa_create_account.sql
\ir candidates/uecoa_template_release.sql
\ir candidates/uecoa_template_apply.sql
\ir candidates/uecoa_reconcile_existing.sql
\ir candidates/uecoa_seed_approved_group.sql
-- Read the preserved JSON using psql's client-side shell substitution.
\set reference_json `python3 -c 'import json; print(json.dumps(json.load(open("data/finance/BMK_NEXUS_UECOA_V1.1.json")),ensure_ascii=False,separators=(",",":")))' `
SELECT bmk.uecoa_validate_template(:'reference_json'::jsonb);
SELECT set_config('test.uecoa_reference',:'reference_json',true);
DO $test$
DECLARE t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid();
 u uuid:=gen_random_uuid(); au uuid:=gen_random_uuid(); u2 uuid:=gen_random_uuid(); au2 uuid:=gen_random_uuid();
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
 IF EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code !~ '^[0-9]{9}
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
 RAISE NOTICE 'PASS full 396-row approved group seed, repeat safety and non-destructive reconciliation';
 IF has_function_privilege('authenticated','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE')
 OR has_function_privilege('anon','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Legacy manual save remains exposed'; END IF;
END $test$;
ROLLBACK;
) THEN RAISE EXCEPTION 'Legacy seed code returned'; END IF;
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
 RAISE NOTICE 'PASS full 396-row reference import and non-destructive reconciliation';
 IF has_function_privilege('authenticated','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE')
 OR has_function_privilege('anon','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Legacy manual save remains exposed'; END IF;
END $test$;
ROLLBACK;
