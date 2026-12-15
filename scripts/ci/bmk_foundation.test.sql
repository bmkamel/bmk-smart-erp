-- Local mirror of the live Lovable `bmk` foundation, for validating bmk RPCs.
-- Columns match the live schema (read-only introspected 2026-12-10).
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text);
-- Test harness: auth.uid() reads a settable GUC so we can simulate users.
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $f$
  SELECT nullif(current_setting('test.uid', true), '')::uuid
$f$;

CREATE SCHEMA IF NOT EXISTS bmk;

CREATE TABLE bmk.tenants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text UNIQUE, name text);
CREATE TABLE bmk.business_groups (tenant_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text, name text);
CREATE TABLE bmk.companies (tenant_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid, code text, name text, base_currency text);
CREATE TABLE bmk.branches (tenant_id uuid, company_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text, name text);
CREATE TABLE bmk.fiscal_years (tenant_id uuid, company_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text, starts_on date, ends_on date);
CREATE TABLE bmk.fiscal_periods (tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), fiscal_year_id uuid, code text, starts_on date, ends_on date, is_open boolean DEFAULT true, PRIMARY KEY (tenant_id, company_id, id));
CREATE TABLE bmk.chart_of_accounts (tenant_id uuid, company_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(), parent_id uuid, code text, name text, active boolean DEFAULT true, UNIQUE (company_id, code));
CREATE TABLE bmk.currencies (code text PRIMARY KEY, decimals smallint DEFAULT 2);
CREATE TABLE bmk.tenant_currencies (tenant_id uuid, currency_code text, PRIMARY KEY (tenant_id, currency_code));
CREATE TABLE bmk.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), display_name text);
CREATE TABLE bmk.user_identities (auth_user_id uuid PRIMARY KEY, user_id uuid);
CREATE TABLE bmk.tenant_memberships (tenant_id uuid, user_id uuid, active boolean DEFAULT true, PRIMARY KEY (tenant_id, user_id));
CREATE TABLE bmk.roles (code text PRIMARY KEY);
CREATE TABLE bmk.permissions (code text PRIMARY KEY);
CREATE TABLE bmk.role_permissions (role_code text, permission_code text, PRIMARY KEY (role_code, permission_code));
CREATE TABLE bmk.role_assignments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid, user_id uuid, role_code text, group_id uuid, company_id uuid, branch_id uuid);
CREATE TABLE bmk.audit_events (tenant_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid, branch_id uuid, actor_id uuid, action text, entity_type text, entity_id uuid, request_id uuid, occurred_at timestamptz DEFAULT now());
CREATE TABLE bmk.journal_entries (tenant_id uuid, company_id uuid, id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid, period_id uuid, entry_date date, description text, created_by uuid, created_at timestamptz DEFAULT now(), status text DEFAULT 'DRAFT', request_key uuid, approved_by uuid, posted_by uuid, posted_at timestamptz, reverses_id uuid);
CREATE TABLE bmk.journal_lines (tenant_id uuid, company_id uuid, journal_id uuid, line_no int, account_id uuid, debit numeric, credit numeric, PRIMARY KEY (journal_id, line_no));

INSERT INTO bmk.roles(code) VALUES ('company_admin'),('group_admin'),('journal_maker'),('journal_checker'),('journal_poster'),('ledger_reader'),('system_admin');
INSERT INTO bmk.permissions(code) VALUES ('journal.check'),('journal.make'),('journal.post'),('ledger.read'),('workspace.access');
INSERT INTO bmk.role_permissions(role_code,permission_code) VALUES
  ('company_admin','workspace.access'),('group_admin','workspace.access'),('system_admin','workspace.access'),
  ('journal_maker','journal.make'),('journal_checker','journal.check'),('journal_poster','journal.post'),('ledger_reader','ledger.read');

-- journal_actor exactly as live.
CREATE OR REPLACE FUNCTION bmk.journal_actor(t uuid, c uuid, b uuid, p text) RETURNS uuid LANGUAGE sql STABLE SET search_path TO '' AS $f$
  select m.user_id
  from bmk.user_identities i
  join bmk.tenant_memberships m on m.user_id=i.user_id and m.active and m.tenant_id=t
  where i.auth_user_id=auth.uid()
  and exists (
    select 1 from bmk.role_assignments a
    join bmk.role_permissions rp on rp.role_code=a.role_code and rp.permission_code=p
    where a.tenant_id=t and a.user_id=m.user_id and a.company_id=c
      and (a.branch_id is null or a.branch_id=b)
  );
$f$;
