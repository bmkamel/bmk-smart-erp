\set ON_ERROR_STOP on
BEGIN;
DO $fixture$
DECLARE t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Code guard');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,code,name,account_category,normal_side) VALUES(t,c,'1300','Legacy inventory','ASSET','D');
 PERFORM set_config('test.uecoa_t',t::text,true);
 PERFORM set_config('test.uecoa_c',c::text,true);
END $fixture$;
\ir candidates/uecoa_nine_digit_guard.sql
DO $test$
DECLARE t uuid:=current_setting('test.uecoa_t')::uuid; c uuid:=current_setting('test.uecoa_c')::uuid; bad text; denied boolean;
BEGIN
 FOREACH bad IN ARRAY ARRAY['1234','1234567890','12345678A','١٢٣٤٥٦٧٨٩','12345678 '] LOOP
 denied:=false;
 BEGIN INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,code,name) VALUES(t,c,bad,'Invalid'); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Invalid code accepted: %',bad; END IF;
 END LOOP;
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,code,display_code,name) VALUES(t,c,'110101001','110101001','Valid');
 denied:=false;
 BEGIN UPDATE bmk.chart_of_accounts SET code='110101002' WHERE tenant_id=t AND company_id=c AND code='110101001'; EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Code mutation accepted'; END IF;
 UPDATE bmk.chart_of_accounts SET name='Preserved historical inventory' WHERE tenant_id=t AND company_id=c AND code='1300';
 IF NOT FOUND THEN RAISE EXCEPTION 'Legacy account missing'; END IF;
END $test$;
ROLLBACK;
