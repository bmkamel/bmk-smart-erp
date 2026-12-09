// Hand-written TypeScript types for the live `bmk` schema (Supabase project
// `sikkyanfesooqbapvrrv`), derived from the project DB catalog snapshot
// (2026-11-23, 28 tables). PROVISIONAL: column types/nullability may change in a
// later migration — regenerate with Supabase type generation against the `bmk`
// schema once it is exposed in the Data API, then replace this file.
//
// Phase 1 is read-only: `authenticated` has SELECT on all 28 tables and zero
// write grants. Insert/Update shapes are intentionally partial and unused here.

export type Uuid = string;
export type IsoTimestamp = string;
export type IsoDate = string;

type ReadTable<Row> = {
  Row: Row;
  Insert: Partial<Row>;
  Update: Partial<Row>;
  Relationships: [];
};

// ----- Audit -----
export interface AuditEventRow {
  audit_event_id: Uuid;
  tenant_id: Uuid | null;
  actor_user_id: Uuid | null;
  actor_kind: string;
  action_code: string;
  entity_type: string;
  entity_id: string | null;
  occurred_at: IsoTimestamp;
  correlation_id: Uuid | null;
  source_ip: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown>;
}

// ----- Organization -----
export interface TenantRow {
  tenant_id: Uuid;
  tenant_code: string;
  tenant_name: string;
  tenant_slug: string;
  default_language_code: string;
  time_zone: string;
  tenant_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface BusinessGroupRow {
  group_id: Uuid;
  tenant_id: Uuid;
  group_code: string;
  group_name: string;
  reporting_currency_code: string | null;
  group_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface CompanyRow {
  company_id: Uuid;
  tenant_id: Uuid;
  group_id: Uuid | null;
  company_code: string;
  legal_name: string;
  display_name: string;
  country_code: string | null;
  base_currency_code: string;
  default_language_code: string;
  time_zone: string;
  fiscal_year_start_month: number;
  fiscal_year_start_day: number;
  company_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface BranchRow {
  branch_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  branch_code: string;
  branch_name: string;
  time_zone: string | null;
  is_head_office: boolean;
  branch_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface DepartmentRow {
  department_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  parent_department_id: Uuid | null;
  department_code: string;
  department_name: string;
  department_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface CostCenterRow {
  cost_center_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  parent_cost_center_id: Uuid | null;
  cost_center_code: string;
  cost_center_name: string;
  cost_center_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface ProfitCenterRow {
  profit_center_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  parent_profit_center_id: Uuid | null;
  profit_center_code: string;
  profit_center_name: string;
  profit_center_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

// ----- Identity & Access -----
export interface UserRow {
  user_id: Uuid;
  email_normalized: string;
  display_name: string;
  account_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface UserIdentityRow {
  user_identity_id: Uuid;
  user_id: Uuid;
  provider_code: string;
  issuer: string;
  subject: string;
  linked_at: IsoTimestamp;
}

export interface UserPreferenceRow {
  user_id: Uuid;
  language_code: string;
  time_zone: string;
  date_format: string;
  number_format: string;
  updated_at: IsoTimestamp;
}

export interface TenantMembershipRow {
  tenant_id: Uuid;
  user_id: Uuid;
  membership_status: string;
  joined_at: IsoTimestamp;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface UserGroupAccessRow {
  tenant_id: Uuid;
  user_id: Uuid;
  group_id: Uuid;
  granted_at: IsoTimestamp;
}

export interface UserCompanyAccessRow {
  tenant_id: Uuid;
  user_id: Uuid;
  company_id: Uuid;
  access_mode: string;
  granted_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface UserBranchAccessRow {
  tenant_id: Uuid;
  user_id: Uuid;
  company_id: Uuid;
  branch_id: Uuid;
  granted_at: IsoTimestamp;
}

export interface RoleRow {
  role_id: Uuid;
  tenant_id: Uuid;
  role_code: string;
  role_name: string;
  is_system_role: boolean;
  is_active: boolean;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface PermissionRow {
  permission_code: string;
  domain_code: string;
  description: string | null;
  is_sensitive: boolean;
  created_at: IsoTimestamp;
}

export interface RolePermissionRow {
  tenant_id: Uuid;
  role_id: Uuid;
  permission_code: string;
  granted_at: IsoTimestamp;
}

export interface UserRoleAssignmentRow {
  assignment_id: Uuid;
  tenant_id: Uuid;
  user_id: Uuid;
  role_id: Uuid;
  group_id: Uuid | null;
  company_id: Uuid | null;
  branch_id: Uuid | null;
  valid_from: IsoTimestamp | null;
  valid_until: IsoTimestamp | null;
  created_at: IsoTimestamp;
}

// ----- Localization -----
export interface LanguageRow {
  language_code: string;
  english_name: string;
  native_name: string;
  text_direction: string;
  is_active: boolean;
  created_at: IsoTimestamp;
}

export interface CurrencyRow {
  currency_code: string;
  english_name: string;
  minor_unit: number;
  is_active: boolean;
  created_at: IsoTimestamp;
}

export interface TenantLanguageRow {
  tenant_id: Uuid;
  language_code: string;
  is_enabled: boolean;
  is_default: boolean;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface TenantCurrencyRow {
  tenant_id: Uuid;
  currency_code: string;
  is_enabled: boolean;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

// ----- Finance & Accounting -----
export interface FiscalYearRow {
  fiscal_year_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  year_code: string;
  start_date: IsoDate;
  end_date: IsoDate;
  year_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface FiscalPeriodRow {
  fiscal_period_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  fiscal_year_id: Uuid;
  period_number: number;
  period_name: string;
  start_date: IsoDate;
  end_date: IsoDate;
  period_status: string;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface ChartOfAccountRow {
  account_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  parent_account_id: Uuid | null;
  account_code: string;
  account_name: string;
  account_name_ar: string | null;
  account_type: string;
  normal_balance: string;
  is_control_account: boolean;
  allow_manual_posting: boolean;
  is_active: boolean;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface JournalEntryRow {
  journal_entry_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  branch_id: Uuid | null;
  fiscal_period_id: Uuid;
  journal_number: string;
  journal_date: IsoDate;
  document_date: IsoDate | null;
  reference_number: string | null;
  description: string | null;
  source_module: string;
  entry_status: string;
  total_debit: number;
  total_credit: number;
  created_by: Uuid | null;
  posted_by: Uuid | null;
  posted_at: IsoTimestamp | null;
  reversal_of_entry_id: Uuid | null;
  created_at: IsoTimestamp;
  updated_at: IsoTimestamp;
}

export interface JournalLineRow {
  journal_line_id: Uuid;
  tenant_id: Uuid;
  company_id: Uuid;
  journal_entry_id: Uuid;
  line_number: number;
  account_id: Uuid;
  description: string | null;
  debit_amount: number;
  credit_amount: number;
  currency_code: string;
  exchange_rate: number;
  base_debit_amount: number;
  base_credit_amount: number;
  cost_center_id: Uuid | null;
  profit_center_id: Uuid | null;
  created_at: IsoTimestamp;
}

export type BmkDatabase = {
  bmk: {
    Tables: {
      audit_events: ReadTable<AuditEventRow>;
      tenants: ReadTable<TenantRow>;
      business_groups: ReadTable<BusinessGroupRow>;
      companies: ReadTable<CompanyRow>;
      branches: ReadTable<BranchRow>;
      departments: ReadTable<DepartmentRow>;
      cost_centers: ReadTable<CostCenterRow>;
      profit_centers: ReadTable<ProfitCenterRow>;
      users: ReadTable<UserRow>;
      user_identities: ReadTable<UserIdentityRow>;
      user_preferences: ReadTable<UserPreferenceRow>;
      tenant_memberships: ReadTable<TenantMembershipRow>;
      user_group_access: ReadTable<UserGroupAccessRow>;
      user_company_access: ReadTable<UserCompanyAccessRow>;
      user_branch_access: ReadTable<UserBranchAccessRow>;
      roles: ReadTable<RoleRow>;
      permissions: ReadTable<PermissionRow>;
      role_permissions: ReadTable<RolePermissionRow>;
      user_role_assignments: ReadTable<UserRoleAssignmentRow>;
      languages: ReadTable<LanguageRow>;
      currencies: ReadTable<CurrencyRow>;
      tenant_languages: ReadTable<TenantLanguageRow>;
      tenant_currencies: ReadTable<TenantCurrencyRow>;
      fiscal_years: ReadTable<FiscalYearRow>;
      fiscal_periods: ReadTable<FiscalPeriodRow>;
      chart_of_accounts: ReadTable<ChartOfAccountRow>;
      journal_entries: ReadTable<JournalEntryRow>;
      journal_lines: ReadTable<JournalLineRow>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
