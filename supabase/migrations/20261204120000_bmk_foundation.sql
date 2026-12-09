-- BMK Smart ERP foundation. Journal tables store drafts only.
-- API access is denied until the authorization and ledger workflows are approved.
begin;
create schema bmk;
revoke all on schema bmk from public, anon, authenticated;
create table bmk.currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  decimals smallint not null check(decimals between 0 and 6)
);
alter table bmk.currencies enable row level security;
alter table bmk.currencies force row level security;
create table bmk.languages (
  code text primary key,
  direction text not null check(direction in ('ltr','rtl'))
);
alter table bmk.languages enable row level security;
alter table bmk.languages force row level security;
create table bmk.tenants (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null
);
alter table bmk.tenants enable row level security;
alter table bmk.tenants force row level security;
create table bmk.business_groups (
  tenant_id uuid not null references bmk.tenants,
  id uuid not null default gen_random_uuid(),
  code text not null,
  name text not null,
  primary key(tenant_id,id),
  unique(tenant_id,code)
);
alter table bmk.business_groups enable row level security;
alter table bmk.business_groups force row level security;
create table bmk.companies (
  tenant_id uuid not null,
  id uuid not null default gen_random_uuid(),
  group_id uuid not null,
  code text not null,
  name text not null,
  base_currency text not null references bmk.currencies,
  primary key(tenant_id,id),
  unique(tenant_id,code),
  foreign key(tenant_id,group_id) references bmk.business_groups
);
alter table bmk.companies enable row level security;
alter table bmk.companies force row level security;
create table bmk.branches (
  tenant_id uuid not null,
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  code text not null,
  name text not null,
  primary key(tenant_id,company_id,id),
  unique(tenant_id,company_id,code),
  foreign key(tenant_id,company_id) references bmk.companies
);
alter table bmk.branches enable row level security;
alter table bmk.branches force row level security;
create table bmk.users (
  id uuid primary key default gen_random_uuid(),
  display_name text not null
);
alter table bmk.users enable row level security;
alter table bmk.users force row level security;
create table bmk.user_identities (
  auth_user_id uuid primary key references auth.users(id),
  user_id uuid not null references bmk.users
);
alter table bmk.user_identities enable row level security;
alter table bmk.user_identities force row level security;
create table bmk.tenant_memberships (
  tenant_id uuid not null references bmk.tenants,
  user_id uuid not null references bmk.users,
  active boolean not null default true,
  primary key(tenant_id,user_id)
);
alter table bmk.tenant_memberships enable row level security;
alter table bmk.tenant_memberships force row level security;
create table bmk.roles (
  code text primary key
);
alter table bmk.roles enable row level security;
alter table bmk.roles force row level security;
create table bmk.permissions (
  code text primary key
);
alter table bmk.permissions enable row level security;
alter table bmk.permissions force row level security;
create table bmk.role_permissions (
  role_code text not null references bmk.roles,
  permission_code text not null references bmk.permissions,
  primary key(role_code,permission_code)
);
alter table bmk.role_permissions enable row level security;
alter table bmk.role_permissions force row level security;
create table bmk.role_assignments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  user_id uuid not null,
  role_code text not null references bmk.roles,
  group_id uuid,
  company_id uuid,
  branch_id uuid,
  foreign key(tenant_id,user_id) references bmk.tenant_memberships,
  foreign key(tenant_id,group_id) references bmk.business_groups,
  foreign key(tenant_id,company_id) references bmk.companies,
  foreign key(tenant_id,company_id,branch_id) references bmk.branches,
  check(num_nonnulls(group_id,company_id)<=1 and (branch_id is null or company_id is not null)),
  unique nulls not distinct(tenant_id,user_id,role_code,group_id,company_id,branch_id)
);
alter table bmk.role_assignments enable row level security;
alter table bmk.role_assignments force row level security;
create table bmk.tenant_languages (
  tenant_id uuid not null references bmk.tenants,
  language_code text not null references bmk.languages,
  primary key(tenant_id,language_code)
);
alter table bmk.tenant_languages enable row level security;
alter table bmk.tenant_languages force row level security;
create table bmk.tenant_currencies (
  tenant_id uuid not null references bmk.tenants,
  currency_code text not null references bmk.currencies,
  primary key(tenant_id,currency_code)
);
alter table bmk.tenant_currencies enable row level security;
alter table bmk.tenant_currencies force row level security;
create table bmk.fiscal_years (
  tenant_id uuid not null,
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  code text not null,
  starts_on date not null,
  ends_on date not null,
  check(ends_on>=starts_on),
  primary key(tenant_id,company_id,id),
  unique(tenant_id,company_id,code),
  foreign key(tenant_id,company_id) references bmk.companies
);
alter table bmk.fiscal_years enable row level security;
alter table bmk.fiscal_years force row level security;
create table bmk.fiscal_periods (
  tenant_id uuid not null,
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  fiscal_year_id uuid not null,
  code text not null,
  starts_on date not null,
  ends_on date not null,
  is_open boolean not null default false,
  check(ends_on>=starts_on),
  primary key(tenant_id,company_id,id),
  unique(tenant_id,company_id,fiscal_year_id,code),
  foreign key(tenant_id,company_id,fiscal_year_id) references bmk.fiscal_years
);
alter table bmk.fiscal_periods enable row level security;
alter table bmk.fiscal_periods force row level security;
create table bmk.chart_of_accounts (
  tenant_id uuid not null,
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  parent_id uuid,
  code text not null,
  name text not null,
  active boolean not null default true,
  primary key(tenant_id,company_id,id),
  unique(tenant_id,company_id,code),
  foreign key(tenant_id,company_id) references bmk.companies,
  foreign key(tenant_id,company_id,parent_id) references bmk.chart_of_accounts,
  check(parent_id is distinct from id)
);
alter table bmk.chart_of_accounts enable row level security;
alter table bmk.chart_of_accounts force row level security;
create table bmk.journal_entries (
  tenant_id uuid not null,
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  branch_id uuid not null,
  period_id uuid not null,
  entry_date date not null,
  description text not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key(tenant_id,company_id,id),
  foreign key(tenant_id,company_id,branch_id) references bmk.branches,
  foreign key(tenant_id,company_id,period_id) references bmk.fiscal_periods,
  foreign key(tenant_id,created_by) references bmk.tenant_memberships
);
alter table bmk.journal_entries enable row level security;
alter table bmk.journal_entries force row level security;
create table bmk.journal_lines (
  tenant_id uuid not null,
  company_id uuid not null,
  journal_id uuid not null,
  line_no integer not null check(line_no>0),
  account_id uuid not null,
  debit numeric(20,6) not null default 0,
  credit numeric(20,6) not null default 0,
  check((debit>0 and credit=0) or (credit>0 and debit=0)),
  primary key(tenant_id,company_id,journal_id,line_no),
  foreign key(tenant_id,company_id,journal_id) references bmk.journal_entries,
  foreign key(tenant_id,company_id,account_id) references bmk.chart_of_accounts
);
alter table bmk.journal_lines enable row level security;
alter table bmk.journal_lines force row level security;
create table bmk.audit_events (
  tenant_id uuid not null references bmk.tenants,
  id uuid not null default gen_random_uuid(),
  company_id uuid,
  branch_id uuid,
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  request_id uuid,
  occurred_at timestamptz not null default now(),
  primary key(tenant_id,id),
  foreign key(tenant_id,company_id) references bmk.companies,
  foreign key(tenant_id,company_id,branch_id) references bmk.branches,
  foreign key(tenant_id,actor_id) references bmk.tenant_memberships,
  check(branch_id is null or company_id is not null)
);
alter table bmk.audit_events enable row level security;
alter table bmk.audit_events force row level security;
create table bmk.departments (
  tenant_id uuid not null,
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  code text not null,
  name text not null,
  primary key(tenant_id,company_id,id),
  unique(tenant_id,company_id,code),
  foreign key(tenant_id,company_id) references bmk.companies
);
alter table bmk.departments enable row level security;
alter table bmk.departments force row level security;
create table bmk.cost_centers (
  tenant_id uuid not null,
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  code text not null,
  name text not null,
  primary key(tenant_id,company_id,id),
  unique(tenant_id,company_id,code),
  foreign key(tenant_id,company_id) references bmk.companies
);
alter table bmk.cost_centers enable row level security;
alter table bmk.cost_centers force row level security;
create table bmk.profit_centers (
  tenant_id uuid not null,
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  code text not null,
  name text not null,
  primary key(tenant_id,company_id,id),
  unique(tenant_id,company_id,code),
  foreign key(tenant_id,company_id) references bmk.companies
);
alter table bmk.profit_centers enable row level security;
alter table bmk.profit_centers force row level security;
revoke all on all tables in schema bmk from public, anon, authenticated;
insert into bmk.languages values ('ar','rtl'),('en','ltr');
insert into bmk.currencies values ('AED',2),('USD',2);
commit;
