-- Disposable PostgreSQL fixture only.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_code_allocator.sql
DO $test$
DECLARE t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
 p uuid:=gen_random_uuid(); q uuid:=gen_random_uuid(); generated text; blocked boolean;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Numbering');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,p,'110101000','Banks',true,false,'ASSET','D'),(t,c,q,'110102000','Cash',true,false,'ASSET','D');
 INSERT INTO bmk.uecoa_code_ranges VALUES(t,c,p,'110101',3,0,1),(t,c,q,'110102',3,0,1);
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,gen_random_uuid(),p,'110101001','Existing',true,true,'ASSET','D');
 generated:=bmk.uecoa_allocate_code(t,c,p);
 IF generated IS DISTINCT FROM '110101002' THEN RAISE EXCEPTION 'Existing code not skipped: %',generated; END IF;
 IF bmk.uecoa_allocate_code(t,c,p) IS DISTINCT FROM '110101003' THEN RAISE EXCEPTION 'Sequence incorrect'; END IF;
 IF bmk.uecoa_allocate_code(t,c,q) IS DISTINCT FROM '110102001' THEN RAISE EXCEPTION 'Parent sequence incorrect'; END IF;
 UPDATE bmk.uecoa_code_ranges SET next_value=2 WHERE parent_id=p;
 IF bmk.uecoa_allocate_code(t,c,p) IS DISTINCT FROM '110101004' THEN RAISE EXCEPTION 'Reserved code reused'; END IF;
 blocked:=false;
 BEGIN DELETE FROM bmk.uecoa_code_reservations WHERE tenant_id=t; EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Reservation deletion allowed'; END IF;
 blocked:=false;
 BEGIN PERFORM bmk.uecoa_allocate_code(t,gen_random_uuid(),p); EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Foreign company accepted'; END IF;
 UPDATE bmk.uecoa_code_ranges SET prefix='210101' WHERE parent_id=p;
 blocked:=false;
 BEGIN PERFORM bmk.uecoa_allocate_code(t,c,p); EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Mismatching prefix accepted'; END IF;
 UPDATE bmk.uecoa_code_ranges SET prefix='110101',next_value=1000 WHERE parent_id=p;
 blocked:=false;
 BEGIN PERFORM bmk.uecoa_allocate_code(t,c,p); EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Exhausted range accepted'; END IF;
 UPDATE bmk.chart_of_accounts SET active=false WHERE id=q;
 blocked:=false;
 BEGIN PERFORM bmk.uecoa_allocate_code(t,c,q); EXCEPTION WHEN invalid_parameter_value THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Inactive parent accepted'; END IF;
 IF has_function_privilege('authenticated','bmk.uecoa_allocate_code(uuid,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Internal allocator exposed'; END IF;
 RAISE NOTICE 'PASS UECOA parent-scoped numbering';
END $test$;
ROLLBACK;
