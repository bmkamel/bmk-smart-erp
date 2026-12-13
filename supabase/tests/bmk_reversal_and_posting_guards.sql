-- Run as administrator against an isolated BMK test database.
-- All four result values should be true. The transaction rolls back the fixtures.
begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
insert into bmk.users values('00000000-0000-4000-8000-000000000003','Fixture A'),('00000000-0000-4000-8000-000000000004','Unassigned');
insert into bmk.user_identities values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000004');
insert into bmk.tenants values('00000000-0000-4000-8000-000000000010','r1-fixture-a','A'),('00000000-0000-4000-8000-000000000020','r1-fixture-b','B');
insert into bmk.business_groups values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000011','A','A'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000019','AX','AX'),('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000021','B','B');
insert into bmk.companies (tenant_id,id,group_id,code,name,base_currency) values
('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000011','A','A','AED'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000011','AY','AY','AED'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000016','00000000-0000-4000-8000-000000000019','AX','AX','AED'),('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000021','B','B','AED');
insert into bmk.branches values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013','A1','A1'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000014','A2','A2'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000017','AY','AY'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000016','00000000-0000-4000-8000-000000000018','AX','AX'),('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000023','B1','B1');
insert into bmk.tenant_memberships values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000003',true);
insert into bmk.role_assignments (tenant_id,user_id,role_code,company_id,branch_id) values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000003','company_admin','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013');

insert into auth.users(id) values('00000000-0000-4000-8000-000000000030'),('00000000-0000-4000-8000-000000000031');
insert into bmk.users values('00000000-0000-4000-8000-000000000032','Checker'),('00000000-0000-4000-8000-000000000033','Poster');
insert into bmk.user_identities values('00000000-0000-4000-8000-000000000030','00000000-0000-4000-8000-000000000032'),('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000033');
insert into bmk.tenant_memberships values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000032',true),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000033',true);
insert into bmk.role_assignments(tenant_id,user_id,role_code,company_id) values
('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000003','journal_maker','00000000-0000-4000-8000-000000000012'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000032','journal_checker','00000000-0000-4000-8000-000000000012'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000033','journal_poster','00000000-0000-4000-8000-000000000012');
insert into bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on) values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000040','2026','2026-01-01','2026-12-31');
insert into bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open) values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000041','00000000-0000-4000-8000-000000000040','12','2026-12-01','2026-12-31',true);
insert into bmk.chart_of_accounts(tenant_id,company_id,id,code,name) values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000042','1000','Cash'),('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000043','3000','Equity');
insert into bmk.role_assignments(tenant_id,user_id,role_code,company_id,branch_id) values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000033','ledger_reader','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013');
create temp table ledger_test (entry_id uuid, ledger_ok boolean, balance_ok boolean);
grant select, insert on ledger_test to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
insert into ledger_test(entry_id) select public.bmk_create_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000041','2026-12-04','Fixture','00000000-0000-4000-8000-000000000050','[{"account_id":"00000000-0000-4000-8000-000000000042","debit":100},{"account_id":"00000000-0000-4000-8000-000000000043","credit":100}]');
insert into ledger_test(entry_id) select public.bmk_create_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000041','2026-12-04','Fixture','00000000-0000-4000-8000-000000000050','[{"account_id":"00000000-0000-4000-8000-000000000042","debit":100},{"account_id":"00000000-0000-4000-8000-000000000043","credit":100}]');
select public.bmk_transition_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',(select entry_id from ledger_test limit 1),'submit');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000030',true);
select public.bmk_transition_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',(select entry_id from ledger_test limit 1),'approve');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000031',true);
select public.bmk_transition_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',(select entry_id from ledger_test limit 1),'post');
select public.bmk_transition_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',(select entry_id from ledger_test limit 1),'post');
insert into ledger_test(ledger_ok,balance_ok)
select (select count(*)=2 from public.bmk_general_ledger('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000041')),
 (select sum(total_debit)=100 and sum(total_credit)=100 and sum(net_movement)=0 from public.bmk_trial_balance('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000041'));
reset role;
create function pg_temp.expect_post_error(entry uuid, expected text)
returns boolean language plpgsql as $$
begin
 perform public.bmk_transition_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',entry,'post');
 return false;
exception when sqlstate '22023' then return SQLERRM=expected;
end;
$$;
alter table ledger_test add column reversal uuid, add column locked_ok boolean, add column unbalanced_ok boolean;
grant update on ledger_test to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
insert into ledger_test(reversal) select public.bmk_create_reversal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',
 (select entry_id from ledger_test where entry_id is not null limit 1),'00000000-0000-4000-8000-000000000041','2026-12-04','Reversal fixture','00000000-0000-4000-8000-000000000051');
select public.bmk_transition_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',(select reversal from ledger_test where reversal is not null),'submit');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000030',true);
select public.bmk_transition_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',(select reversal from ledger_test where reversal is not null),'approve');
reset role;
update bmk.fiscal_periods set is_open=false where id='00000000-0000-4000-8000-000000000041';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000031',true);
update ledger_test set locked_ok=pg_temp.expect_post_error(reversal,'Posting period is closed or invalid') where reversal is not null;
reset role;
update bmk.fiscal_periods set is_open=true where id='00000000-0000-4000-8000-000000000041';
update bmk.journal_lines set credit=99 where journal_id=(select reversal from ledger_test where reversal is not null) and credit=100;
set local role authenticated;
update ledger_test set unbalanced_ok=pg_temp.expect_post_error(reversal,'Journal balance, account, or currency precision invalid') where reversal is not null;
reset role;
update bmk.journal_lines set credit=100 where journal_id=(select reversal from ledger_test where reversal is not null) and credit=99;
set local role authenticated;
select public.bmk_transition_journal('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000013',(select reversal from ledger_test where reversal is not null),'post');
reset role;
select locked_ok,unbalanced_ok,
 (select reverses_id=(select entry_id from ledger_test where entry_id is not null limit 1) and status='POSTED'
  from bmk.journal_entries where id=reversal) as posted_reversal_linked,
 (select bool_and(net=0) from (select sum(debit-credit) net
  from bmk.journal_lines where tenant_id='00000000-0000-4000-8000-000000000010' group by account_id) balances) as original_offset
from ledger_test where reversal is not null;
rollback;