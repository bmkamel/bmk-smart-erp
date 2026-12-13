-- Run only after the disposable migration chain; no live execution.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_usage_registry.sql
DO $test$
DECLARE
 t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
 a uuid:=gen_random_uuid(); j uuid:=gen_random_uuid(); blocked boolean;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-'||t,'Usage test');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,a,'110101001','Cash',true,true,'ASSET','D');
 INSERT INTO bmk.journal_entries(tenant_id,company_id,id,status,entry_date,description)
 VALUES(t,c,j,'DRAFT',current_date,'Usage test');
 INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
 VALUES(t,c,j,1,a,1,0);
 DELETE FROM bmk.journal_lines WHERE tenant_id=t AND company_id=c AND journal_id=j;
 IF NOT EXISTS (SELECT 1 FROM bmk.uecoa_usage_registry WHERE tenant_id=t AND company_id=c AND account_id=a)
 THEN RAISE EXCEPTION 'Usage lost after draft deletion'; END IF;
 blocked:=false;
 BEGIN DELETE FROM bmk.uecoa_usage_registry WHERE account_id=a;
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Usage history deletion permitted'; END IF;
 blocked:=false;
 BEGIN UPDATE bmk.uecoa_usage_registry SET first_recorded_at=now() WHERE account_id=a;
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Usage history modification permitted'; END IF;
 blocked:=false;
 BEGIN TRUNCATE bmk.uecoa_usage_registry;
 EXCEPTION WHEN insufficient_privilege THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Usage history truncation permitted'; END IF;
 IF has_table_privilege('authenticated','bmk.uecoa_usage_registry','INSERT')
 OR has_table_privilege('anon','bmk.uecoa_usage_registry','SELECT')
 THEN RAISE EXCEPTION 'Unexpected direct grants'; END IF;
 RAISE NOTICE 'PASS journal usage retention and immutability';
END $test$;
ROLLBACK;
