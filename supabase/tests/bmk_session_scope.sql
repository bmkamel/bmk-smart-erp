-- Run against an isolated BMK test database as an administrator.
-- Test results must all be true. All fixtures are rolled back.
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
create temp table r1_results(case_name text, passed boolean not null);
grant insert on r1_results to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
insert into r1_results values ('branch scope', (public.bmk_session()->'scopes')->0->>'branch_id'='00000000-0000-4000-8000-000000000013' and jsonb_array_length((public.bmk_session()->'scopes'))=1);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
insert into r1_results values ('no assignment', (public.bmk_session()->'scopes')='[]'::jsonb);
reset role;
insert into bmk.role_assignments (tenant_id,user_id,role_code,group_id) values('00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000003','group_admin','00000000-0000-4000-8000-000000000011');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
insert into r1_results values ('group scope', (select array_agg(v->>'branch_code' order by v->>'branch_code') from jsonb_array_elements((public.bmk_session()->'scopes')) v)=array['A1','A2','AY']);
reset role;
update bmk.tenant_memberships set active=false where user_id='00000000-0000-4000-8000-000000000003';
set local role authenticated;
insert into r1_results values ('inactive membership', (public.bmk_session()->'scopes')='[]'::jsonb);
reset role;
select * from r1_results order by case_name;
rollback;