-- Rollback-only integration of reference validation, group scope, company planning and posting eligibility.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_group_templates.sql
\ir candidates/uecoa_company_template_plan.sql
\ir candidates/uecoa_posting_account_check.sql
DO $test$
DECLARE t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid();
 c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); au uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); tid uuid; root jsonb; leaf jsonb; rows jsonb; result jsonb; denied boolean;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Template test');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group'),(t,g2,'G2','Other');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED'),(t,c2,g2,'C2','Other','AED');
 INSERT INTO auth.users(id) VALUES(au);
 INSERT INTO bmk.users(id) VALUES(u);
 INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(au,u);
 INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,u,true);
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id) VALUES(t,u,'group_admin',g);
 PERFORM set_config('test.uid',au::text,true);
 root:=jsonb_build_object('code','100000000','name_ar','الأصول','name_en','Assets','parent_code','','level',1,'category','asset','normal_balance','N/A','is_active',true,'is_postable',false,'legacy_only',false,'is_contra',false,'subledger_hint','','control_candidate',false,'intercompany_candidate',false,'statement_hint','','ifrs18_hint','','cashflow_policy','','reference_hint','','version','V1','template_account_id',gen_random_uuid()::text,'origin','test','approval','draft');
 leaf:=root||jsonb_build_object('code','110000000','name_ar','النقدية','name_en','Cash','parent_code','100000000','level',2,'normal_balance','D','is_postable',true,'template_account_id',gen_random_uuid()::text);
 rows:=jsonb_build_array(leaf,root);
 tid:=bmk.uecoa_register_group_template(t,g,'V1',rows);
 result:=bmk.uecoa_company_template_plan(t,c,g,tid);
 IF result->'ready_to_apply' IS DISTINCT FROM 'false'::jsonb OR result->'rows'->0->>'code' IS DISTINCT FROM '100000000'
 OR result->'rows'->1->>'status' IS DISTINCT FROM 'missing' THEN RAISE EXCEPTION 'Plan incorrect'; END IF;
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,p,'100000000','Assets',true,false,'ASSET','D');
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,a,p,'110000000','Cash',true,true,'ASSET','D');
 result:=bmk.uecoa_company_template_plan(t,c,g,tid);
 IF result->'rows'->1->>'status' IS DISTINCT FROM 'review_match' THEN RAISE EXCEPTION 'Matching account missed'; END IF;
 PERFORM bmk.uecoa_check_posting_account(t,c,a,'ASSET');
 UPDATE bmk.chart_of_accounts SET active=false WHERE tenant_id=t AND company_id=c AND id=a;
 result:=bmk.uecoa_company_template_plan(t,c,g,tid);
 IF result->'rows'->1->>'status' IS DISTINCT FROM 'conflict' OR result->'rows'->1->'activity_conflict' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'Status conflict missed'; END IF;
 UPDATE bmk.chart_of_accounts SET active=true WHERE tenant_id=t AND company_id=c AND id=a;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_check_posting_account(t,c,p,'ASSET'); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Header accepted'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_company_template_plan(t,c2,g,tid); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Foreign group company accepted'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_validate_template(jsonb_build_array(root,leaf||jsonb_build_object('level',3))); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Invalid hierarchy accepted'; END IF;
 denied:=false;
 BEGIN UPDATE bmk.uecoa_group_templates SET version='V2' WHERE id=tid; EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Template mutated'; END IF;
 RAISE NOTICE 'PASS UECOA group templates and scoped company planning';
END $test$;
ROLLBACK;
