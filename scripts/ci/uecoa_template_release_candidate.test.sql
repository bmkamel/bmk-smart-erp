-- Rollback-only release/application integration.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_group_templates.sql
\ir candidates/uecoa_code_allocator.sql
\ir candidates/uecoa_create_account.sql
\ir candidates/uecoa_template_release.sql
\ir candidates/uecoa_template_apply.sql
\ir candidates/uecoa_usage_registry.sql
\ir candidates/uecoa_delete_diagnostics.sql
\ir candidates/uecoa_account_lifecycle.sql
\ir candidates/uecoa_posting_account_check.sql
\ir candidates/uecoa_posting_rules.sql
DO $test$
DECLARE t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid();
 c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); au uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); tid uuid; root jsonb; leaf jsonb; rows jsonb; result jsonb; denied boolean; u2 uuid:=gen_random_uuid(); au2 uuid:=gen_random_uuid(); imported int; aid uuid;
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
 denied:=false;
 BEGIN PERFORM bmk.uecoa_approve_template(t,g,tid); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Self approval accepted'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_apply_empty_chart(t,c,g,tid); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Unapproved import accepted'; END IF;
 INSERT INTO auth.users(id) VALUES(au2);
 INSERT INTO bmk.users(id) VALUES(u2);
 INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(au2,u2);
 INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,u2,true);
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id) VALUES(t,u2,'group_admin',g);
 PERFORM set_config('test.uid',au2::text,true);
 PERFORM bmk.uecoa_approve_template(t,g,tid);
 imported:=bmk.uecoa_apply_empty_chart(t,c,g,tid);
 IF imported<>2 OR (SELECT count(*) FROM bmk.uecoa_company_template_links WHERE tenant_id=t AND company_id=c)<>2 THEN RAISE EXCEPTION 'Import/link count wrong'; END IF;
 SELECT id INTO STRICT aid FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code='110000000';
 PERFORM bmk.uecoa_set_posting_rule(t,c,'gl.cash',aid);
 IF NOT EXISTS(SELECT 1 FROM bmk.uecoa_posting_rules WHERE tenant_id=t AND company_id=c AND rule_key='gl.cash' AND account_id=aid) THEN RAISE EXCEPTION 'Rule missing'; END IF;
 IF bmk.uecoa_resolve_posting_rule(t,c,'gl.cash') IS DISTINCT FROM aid THEN RAISE EXCEPTION 'Rule resolution mismatch'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_resolve_posting_rule(t,c,'gl.retained_earnings'); EXCEPTION WHEN object_not_in_prerequisite_state THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Unconfigured rule resolved'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_set_posting_rule(t,c,'gl.retained_earnings',aid); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Wrong category accepted'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_apply_empty_chart(t,c,g,tid); EXCEPTION WHEN object_not_in_prerequisite_state THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Existing chart overwritten'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_apply_empty_chart(t,c2,g,tid); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Foreign company imported'; END IF;
 RAISE NOTICE 'PASS approved reference import, stable links and posting-rule checks';
END $test$;
ROLLBACK;
