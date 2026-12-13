-- Disposable PostgreSQL only. No production writes.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_usage_registry.sql
\ir candidates/uecoa_delete_diagnostics.sql
CREATE TABLE bmk.uecoa_test_mapping (tenant_id uuid, company_id uuid, payload jsonb);
DO $test$
DECLARE
 t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
 a uuid:=gen_random_uuid(); child uuid:=gen_random_uuid(); j uuid:=gen_random_uuid();
 result jsonb; denied boolean;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Diagnostics');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,a,'110101001','Cash',true,true,'ASSET','D');
 result:=bmk.uecoa_delete_diagnostics(t,c,a);
 IF result->'can_delete' IS DISTINCT FROM 'false'::jsonb THEN RAISE EXCEPTION 'Unverified history permitted deletion'; END IF;
 INSERT INTO bmk.uecoa_test_mapping VALUES(t,c,jsonb_build_object('nested',jsonb_build_array(jsonb_build_object('account',a::text))));
 result:=bmk.uecoa_delete_diagnostics(t,c,a);
 IF NOT (result->'possible_references' @> '[{"relation":"uecoa_test_mapping"}]'::jsonb) THEN RAISE EXCEPTION 'Nested UUID mapping missed'; END IF;
 UPDATE bmk.uecoa_test_mapping SET payload=jsonb_build_object('nested',jsonb_build_object('code','110101001'));
 result:=bmk.uecoa_delete_diagnostics(t,c,a);
 IF NOT (result->'possible_references' @> '[{"relation":"uecoa_test_mapping"}]'::jsonb) THEN RAISE EXCEPTION 'Nested code mapping missed'; END IF;
 DELETE FROM bmk.uecoa_test_mapping;
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,child,a,'110101002','Child',true,true,'ASSET','D');
 result:=bmk.uecoa_delete_diagnostics(t,c,a);
 IF NOT (result->'possible_references' @> '[{"relation":"chart_of_accounts"}]'::jsonb) THEN RAISE EXCEPTION 'Child account missed'; END IF;
 DELETE FROM bmk.chart_of_accounts WHERE id=child;
 INSERT INTO bmk.journal_entries(tenant_id,company_id,id,status,entry_date,description)
 VALUES(t,c,j,'DRAFT',current_date,'Diagnostics');
 INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
 VALUES(t,c,j,1,a,1,0);
 result:=bmk.uecoa_delete_diagnostics(t,c,a);
 IF NOT (result->'possible_references' @> '[{"relation":"journal_lines"}]'::jsonb) THEN RAISE EXCEPTION 'Journal line missed'; END IF;
 DELETE FROM bmk.journal_lines WHERE journal_id=j AND tenant_id=t AND company_id=c;
 result:=bmk.uecoa_delete_diagnostics(t,c,a);
 IF NOT (result->'possible_references' @> '[{"relation":"uecoa_usage_registry"}]'::jsonb) THEN RAISE EXCEPTION 'Historical usage missed'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_delete_diagnostics(t,gen_random_uuid(),a);
 EXCEPTION WHEN no_data_found THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Wrong company accepted'; END IF;
 IF has_function_privilege('authenticated','bmk.uecoa_delete_diagnostics(uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('anon','bmk.uecoa_delete_diagnostics(uuid,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected direct grants'; END IF;
 RAISE NOTICE 'PASS UECOA dependency diagnostics and historical usage integration';
END $test$;
ROLLBACK;
