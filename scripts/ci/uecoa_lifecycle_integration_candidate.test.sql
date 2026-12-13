-- Full disposable integrated candidate test; all changes roll back.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_usage_registry.sql
\ir candidates/uecoa_delete_diagnostics.sql
\ir candidates/uecoa_code_allocator.sql
\ir candidates/uecoa_create_account.sql
\ir candidates/uecoa_delete_authorization.sql
\ir candidates/uecoa_account_lifecycle.sql
\ir candidates/uecoa_deletion_audit.sql
\ir candidates/uecoa_delete_gate.sql
\ir candidates/uecoa_batch_create.sql
\ir candidates/uecoa_management_api.sql
\ir candidates/uecoa_chart_localization.sql
DO $test$
DECLARE t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); aid uuid;
 result jsonb; denied boolean; snapshot jsonb; attempt text;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Lifecycle');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,p,'110101000','Banks',true,false,'ASSET','D');
 INSERT INTO bmk.uecoa_code_ranges VALUES(t,c,p,'110101',3,0,1);
 INSERT INTO auth.users(id) VALUES(a);
 INSERT INTO bmk.users(id) VALUES(u);
 INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(a,u);
 INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,u,true);
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,u,'company_admin',c);
 INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status) VALUES(t,current_date-1,current_date+30,'ACTIVE');
 INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'gl',true);
 PERFORM set_config('test.uid',a::text,true);
 result:=bmk.uecoa_batch_create(t,c,p,'[{"name_ar":"بنك أول","name_en":"Bank One","postable":true},{"name_ar":"بنك ثان","name_en":"Bank Two","postable":true}]');
 IF jsonb_array_length(result)<>2 OR result->0->>'code' IS DISTINCT FROM '110101001' OR result->1->>'code' IS DISTINCT FROM '110101002' THEN RAISE EXCEPTION 'Batch allocation failed'; END IF;
 aid:=(result->0->>'id')::uuid;
 PERFORM bmk.uecoa_rename_account(t,c,aid,'بنك جديد','New Bank');
 IF NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE id=aid AND code='110101001' AND parent_id=p AND name='New Bank') THEN RAISE EXCEPTION 'Rename mutated identity'; END IF;
 PERFORM bmk.uecoa_set_account_active(t,c,aid,false);
 IF EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE id=aid AND active) THEN RAISE EXCEPTION 'Deactivation failed'; END IF;
 PERFORM bmk.uecoa_set_account_active(t,c,aid,true);
 IF NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE id=aid AND active) THEN RAISE EXCEPTION 'Reactivation failed'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_set_account_active(t,c,p,false); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Active parent disabled'; END IF;
 IF bmk.uecoa_delete_status(t,c,aid)->'can_delete' IS DISTINCT FROM 'false'::jsonb THEN RAISE EXCEPTION 'Uncertified deletion permitted'; END IF;
 IF bmk.uecoa_delete_status(t,c,p)->'has_children' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'Child dependency missed'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_request_delete(t,c,aid,'test'); EXCEPTION WHEN object_not_in_prerequisite_state THEN denied:=true; END;
 IF NOT denied OR NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE id=aid) THEN RAISE EXCEPTION 'Deletion gate failed'; END IF;
 SELECT to_jsonb(x) INTO snapshot FROM bmk.chart_of_accounts x WHERE id=aid;
 INSERT INTO bmk.uecoa_deletion_audit(tenant_id,company_id,account_id,actor_id,reason,account_snapshot)
 VALUES(t,c,aid,u,'Synthetic audit fixture, no deletion',snapshot);
 FOREACH attempt IN ARRAY ARRAY['UPDATE bmk.uecoa_deletion_audit SET reason=''changed''','DELETE FROM bmk.uecoa_deletion_audit','TRUNCATE bmk.uecoa_deletion_audit'] LOOP
 denied:=false;
 BEGIN EXECUTE attempt; EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Audit mutation allowed: %',attempt; END IF;
 END LOOP;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_batch_create(t,c,p,'[{"name_ar":"اختبار","name_en":"Valid","postable":true},{"name_ar":"اختبار","name_en":"Invalid","postable":true,"code":"999999999"}]'); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied OR EXISTS(SELECT 1 FROM bmk.uecoa_code_reservations WHERE tenant_id=t AND company_id=c AND code='110101003') THEN RAISE EXCEPTION 'Batch rollback failed'; END IF;
 result:=public.bmk_uecoa_manage(t,c,'create',jsonb_build_object('parent_id',p,'name_ar','حساب جديد','name_en','New account','postable',true));
 IF result->>'code' IS DISTINCT FROM '110101003' THEN RAISE EXCEPTION 'API generated code mismatch'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_uecoa_manage(t,c,'create',jsonb_build_object('parent_id',p,'name_ar','اختبار','name_en','Test','postable',true,'code','999999999')); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'API accepted manual code'; END IF;
 IF has_function_privilege('anon','public.bmk_uecoa_manage(uuid,uuid,text,jsonb)','EXECUTE') OR NOT has_function_privilege('authenticated','public.bmk_uecoa_manage(uuid,uuid,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'API grants invalid'; END IF;
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,u,'ledger_reader',c);
 SELECT value INTO result FROM jsonb_array_elements(public.bmk_chart_workspace(t,c)->'accounts') WHERE value->>'id'=aid::text;
 IF result->>'name_ar' IS DISTINCT FROM 'بنك جديد' OR result->>'name_en' IS DISTINCT FROM 'New Bank' OR result->>'name' IS DISTINCT FROM 'New Bank' THEN RAISE EXCEPTION 'Localized chart response failed'; END IF;
 DELETE FROM bmk.role_assignments WHERE tenant_id=t AND user_id=u;
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,u,'ledger_reader',c);
 denied:=false;
 BEGIN PERFORM bmk.uecoa_rename_account(t,c,aid,'اختبار','Reader'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Reader renamed account'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_uecoa_manage(t,c,'set_active',jsonb_build_object('account_id',aid,'active',false)); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Reader API mutation allowed'; END IF;
 RAISE NOTICE 'PASS UECOA integrated creation, lifecycle, audit, deletion gate and batch rollback';
END $test$;
ROLLBACK;
