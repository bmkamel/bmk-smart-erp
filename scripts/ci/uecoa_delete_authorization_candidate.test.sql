-- Disposable database only; all changes roll back.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_delete_authorization.sql
DO $test$
DECLARE
 t uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid();
 g uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid(); g3 uuid:=gen_random_uuid();
 c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid(); c4 uuid:=gen_random_uuid();
 u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); target record; denied boolean;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Tenant A'),(t2,'TEST-'||t2,'Tenant B');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group A'),(t,g2,'G2','Group B'),(t2,g3,'G','Group C');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
 (t,c,g,'C','Company A','AED'),(t,c2,g,'C2','Company B','AED'),
 (t,c3,g2,'C3','Company C','AED'),(t2,c4,g3,'C','Company D','AED');
 INSERT INTO auth.users(id) VALUES(a);
 INSERT INTO bmk.users(id) VALUES(u);
 INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(a,u);
 INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,u,true);
 PERFORM set_config('test.uid',a::text,true);
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,u,'company_admin',c);
 IF bmk.uecoa_delete_actor(t,c) IS DISTINCT FROM u THEN RAISE EXCEPTION 'Company admin denied'; END IF;
 FOR target IN SELECT * FROM (VALUES(t,c2),(t,c3),(t2,c4),(t,c4),(t,NULL::uuid),(NULL::uuid,c)) x(tenant,company) LOOP
   denied:=false;
   BEGIN PERFORM bmk.uecoa_delete_actor(target.tenant,target.company);
   EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
   IF NOT denied THEN RAISE EXCEPTION 'Company admin escaped scope: %',target; END IF;
 END LOOP;
 DELETE FROM bmk.role_assignments WHERE user_id=u AND tenant_id=t;
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id) VALUES(t,u,'group_admin',g);
 IF bmk.uecoa_delete_actor(t,c2) IS DISTINCT FROM u THEN RAISE EXCEPTION 'Group admin denied'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_delete_actor(t,c3); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Group admin escaped group'; END IF;
 DELETE FROM bmk.role_assignments WHERE user_id=u AND tenant_id=t;
 INSERT INTO bmk.roles(code) VALUES('test_coa_delete_delegate');
 INSERT INTO bmk.role_permissions(role_code,permission_code) VALUES('test_coa_delete_delegate','coa.delete');
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,u,'test_coa_delete_delegate',c);
 IF bmk.uecoa_delete_actor(t,c) IS DISTINCT FROM u THEN RAISE EXCEPTION 'Delegate denied'; END IF;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_delete_actor(t,c2); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Delegate escaped company'; END IF;
 INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status) VALUES(t,current_date-1,current_date+1,'ACTIVE');
 INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'gl',true);
 IF bmk.uecoa_delete_actor(t,c) IS DISTINCT FROM u THEN RAISE EXCEPTION 'Active subscription denied'; END IF;
 INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES(t,c,'gl',false);
 denied:=false;
 BEGIN PERFORM bmk.uecoa_delete_actor(t,c); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Disabled GL accepted'; END IF;
 DELETE FROM bmk.company_module_activations WHERE tenant_id=t AND company_id=c AND module_code='gl';
 UPDATE bmk.tenant_subscriptions SET starts_on=current_date-2,ends_on=current_date-1 WHERE tenant_id=t;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_delete_actor(t,c); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Expired subscription accepted'; END IF;
 UPDATE bmk.tenant_subscriptions SET starts_on=current_date-1,ends_on=current_date+1 WHERE tenant_id=t;
 UPDATE bmk.tenant_memberships SET active=false WHERE tenant_id=t AND user_id=u;
 denied:=false;
 BEGIN PERFORM bmk.uecoa_delete_actor(t,c); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Inactive membership accepted'; END IF;
 UPDATE bmk.tenant_memberships SET active=true WHERE tenant_id=t AND user_id=u;
 DELETE FROM bmk.role_assignments WHERE user_id=u AND tenant_id=t;
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,u,'ledger_reader',c);
 denied:=false;
 BEGIN PERFORM bmk.uecoa_delete_actor(t,c); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Reader accepted'; END IF;
 PERFORM set_config('test.uid','',true);
 denied:=false;
 BEGIN PERFORM bmk.uecoa_delete_actor(t,c); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Anonymous accepted'; END IF;
 IF has_function_privilege('authenticated','bmk.uecoa_delete_actor(uuid,uuid)','EXECUTE')
 OR has_function_privilege('anon','bmk.uecoa_delete_actor(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected direct grants'; END IF;
 RAISE NOTICE 'PASS deletion authorization candidate';
END $test$;
ROLLBACK;
