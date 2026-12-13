-- Disposable PostgreSQL only.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_code_allocator.sql
\ir candidates/uecoa_create_account.sql
-- Inject a genuine downstream failure after allocation and account insertion.
CREATE FUNCTION bmk.uecoa_test_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF current_setting('test.uecoa_reject_audit',true)='yes' AND NEW.action='ledger.account.create' THEN
 RAISE EXCEPTION 'Injected downstream audit failure' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER uecoa_test_reject_audit BEFORE INSERT ON bmk.audit_events
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_test_reject_audit();
DO $test$
DECLARE t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); u uuid:=gen_random_uuid();
 result jsonb; aid uuid; denied boolean;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Creation test');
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
 PERFORM set_config('test.uid',a::text,true);
 result:=bmk.uecoa_create_account(t,c,p,'البنك الأول','Bank One',true);
 aid:=(result->>'id')::uuid;
 IF result->>'code' IS DISTINCT FROM '110101001' THEN RAISE EXCEPTION 'Generated code invalid'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE id=aid AND tenant_id=t AND company_id=c AND parent_id=p AND account_category='ASSET' AND normal_side='D' AND is_postable AND display_code='110101001') THEN RAISE EXCEPTION 'Account data incorrect'; END IF;
 IF (SELECT count(*) FROM bmk.translations WHERE tenant_id=t AND entity_type='account' AND entity_id=aid AND field='name' AND ((lang='ar' AND value='البنك الأول') OR (lang='en' AND value='Bank One')))<>2 THEN RAISE EXCEPTION 'Translations missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM bmk.audit_events WHERE tenant_id=t AND company_id=c AND actor_id=u AND entity_id=aid AND action='ledger.account.create') THEN RAISE EXCEPTION 'Audit missing'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_create_account(t,c,p,'','Invalid',true); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Empty name accepted'; END IF;
 PERFORM set_config('test.uecoa_reject_audit','yes',true);
 denied:=false;
 BEGIN PERFORM bmk.uecoa_create_account(t,c,p,'اختبار','Rollback',true); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Injected audit failure did not abort creation'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.uecoa_code_reservations WHERE tenant_id=t AND company_id=c AND code='110101002') THEN RAISE EXCEPTION 'Failed creation retained reservation'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code='110101002') THEN RAISE EXCEPTION 'Failed creation retained account'; END IF;
 PERFORM set_config('test.uecoa_reject_audit','no',true);
 result:=bmk.uecoa_create_account(t,c,p,'البنك الثاني','Bank Two',true);
 IF result->>'code' IS DISTINCT FROM '110101002' THEN RAISE EXCEPTION 'Failed creation consumed sequence'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_create_account(t,gen_random_uuid(),p,'اختبار','Foreign',true); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Foreign company accepted'; END IF;
 DELETE FROM bmk.role_assignments WHERE tenant_id=t AND user_id=u;
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,u,'ledger_reader',c);
 denied:=false;
 BEGIN PERFORM bmk.uecoa_create_account(t,c,p,'اختبار','Reader',true); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Read-only user created account'; END IF;
 IF has_function_privilege('authenticated','bmk.uecoa_create_account(uuid,uuid,uuid,text,text,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Unreviewed creation exposed'; END IF;
 RAISE NOTICE 'PASS UECOA atomic creation and rollback';
END $test$;
ROLLBACK;
