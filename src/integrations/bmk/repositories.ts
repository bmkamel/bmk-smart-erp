// Read-only data access for Phase 1 screens, over the live `bmk` schema.
//
// Every function issues a SELECT only. RLS + FORCE RLS enforce real isolation
// server-side; any company_id/branch_id passed here is a convenience filter for
// presentation, NOT a security boundary. Writes are out of scope for Phase 1 and
// will go exclusively through Worker RPC later.
import { getBmkClient } from "./client";
import type {
  AuditEventRow,
  BranchRow,
  BusinessGroupRow,
  ChartOfAccountRow,
  CompanyRow,
  CostCenterRow,
  CurrencyRow,
  DepartmentRow,
  FiscalPeriodRow,
  FiscalYearRow,
  JournalEntryRow,
  JournalLineRow,
  LanguageRow,
  PermissionRow,
  ProfitCenterRow,
  RolePermissionRow,
  RoleRow,
  TenantRow,
  UserRoleAssignmentRow,
  UserRow,
} from "./types";

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(`[bmk] query failed: ${result.error.message}`);
  return (result.data ?? []) as T;
}

// ----- Organization -----
export async function listTenants(): Promise<TenantRow[]> {
  return unwrap(await getBmkClient().from("tenants").select("*").order("tenant_name"));
}

export async function listBusinessGroups(): Promise<BusinessGroupRow[]> {
  return unwrap(await getBmkClient().from("business_groups").select("*").order("group_name"));
}

export async function listCompanies(): Promise<CompanyRow[]> {
  return unwrap(await getBmkClient().from("companies").select("*").order("display_name"));
}

export async function listBranches(companyId?: string): Promise<BranchRow[]> {
  let q = getBmkClient().from("branches").select("*").order("branch_name");
  if (companyId) q = q.eq("company_id", companyId);
  return unwrap(await q);
}

export async function listDepartments(companyId?: string): Promise<DepartmentRow[]> {
  let q = getBmkClient().from("departments").select("*").order("department_name");
  if (companyId) q = q.eq("company_id", companyId);
  return unwrap(await q);
}

export async function listCostCenters(companyId?: string): Promise<CostCenterRow[]> {
  let q = getBmkClient().from("cost_centers").select("*").order("cost_center_name");
  if (companyId) q = q.eq("company_id", companyId);
  return unwrap(await q);
}

export async function listProfitCenters(companyId?: string): Promise<ProfitCenterRow[]> {
  let q = getBmkClient().from("profit_centers").select("*").order("profit_center_name");
  if (companyId) q = q.eq("company_id", companyId);
  return unwrap(await q);
}

// ----- Identity & Access -----
export async function listUsers(): Promise<UserRow[]> {
  return unwrap(await getBmkClient().from("users").select("*").order("display_name"));
}

export async function listRoles(): Promise<RoleRow[]> {
  return unwrap(await getBmkClient().from("roles").select("*").order("role_name"));
}

export async function listPermissions(): Promise<PermissionRow[]> {
  return unwrap(
    await getBmkClient()
      .from("permissions")
      .select("*")
      .order("domain_code")
      .order("permission_code"),
  );
}

export async function listRolePermissions(roleId?: string): Promise<RolePermissionRow[]> {
  let q = getBmkClient().from("role_permissions").select("*");
  if (roleId) q = q.eq("role_id", roleId);
  return unwrap(await q);
}

export async function listUserRoleAssignments(userId?: string): Promise<UserRoleAssignmentRow[]> {
  let q = getBmkClient().from("user_role_assignments").select("*");
  if (userId) q = q.eq("user_id", userId);
  return unwrap(await q);
}

// ----- Localization -----
export async function listLanguages(): Promise<LanguageRow[]> {
  return unwrap(await getBmkClient().from("languages").select("*").order("language_code"));
}

export async function listCurrencies(): Promise<CurrencyRow[]> {
  return unwrap(await getBmkClient().from("currencies").select("*").order("currency_code"));
}

// ----- Finance & Accounting -----
export async function listFiscalYears(companyId?: string): Promise<FiscalYearRow[]> {
  let q = getBmkClient().from("fiscal_years").select("*").order("start_date", { ascending: false });
  if (companyId) q = q.eq("company_id", companyId);
  return unwrap(await q);
}

export async function listFiscalPeriods(
  opts: {
    companyId?: string;
    fiscalYearId?: string;
  } = {},
): Promise<FiscalPeriodRow[]> {
  let q = getBmkClient().from("fiscal_periods").select("*").order("period_number");
  if (opts.companyId) q = q.eq("company_id", opts.companyId);
  if (opts.fiscalYearId) q = q.eq("fiscal_year_id", opts.fiscalYearId);
  return unwrap(await q);
}

export async function listChartOfAccounts(companyId?: string): Promise<ChartOfAccountRow[]> {
  let q = getBmkClient().from("chart_of_accounts").select("*").order("account_code");
  if (companyId) q = q.eq("company_id", companyId);
  return unwrap(await q);
}

export async function listJournalEntries(
  opts: {
    companyId?: string;
    fiscalPeriodId?: string;
    status?: string;
    limit?: number;
  } = {},
): Promise<JournalEntryRow[]> {
  let q = getBmkClient()
    .from("journal_entries")
    .select("*")
    .order("journal_date", { ascending: false })
    .order("journal_number", { ascending: false });
  if (opts.companyId) q = q.eq("company_id", opts.companyId);
  if (opts.fiscalPeriodId) q = q.eq("fiscal_period_id", opts.fiscalPeriodId);
  if (opts.status) q = q.eq("entry_status", opts.status);
  q = q.limit(opts.limit ?? 100);
  return unwrap(await q);
}

export async function getJournalEntry(journalEntryId: string): Promise<JournalEntryRow | null> {
  const result = await getBmkClient()
    .from("journal_entries")
    .select("*")
    .eq("journal_entry_id", journalEntryId)
    .maybeSingle();
  if (result.error) throw new Error(`[bmk] query failed: ${result.error.message}`);
  return result.data;
}

export async function listJournalLines(journalEntryId: string): Promise<JournalLineRow[]> {
  return unwrap(
    await getBmkClient()
      .from("journal_lines")
      .select("*")
      .eq("journal_entry_id", journalEntryId)
      .order("line_number"),
  );
}

// ----- Audit -----
export async function listAuditEvents(
  opts: {
    entityType?: string;
    actionCode?: string;
    limit?: number;
  } = {},
): Promise<AuditEventRow[]> {
  let q = getBmkClient()
    .from("audit_events")
    .select("*")
    .order("occurred_at", { ascending: false });
  if (opts.entityType) q = q.eq("entity_type", opts.entityType);
  if (opts.actionCode) q = q.eq("action_code", opts.actionCode);
  q = q.limit(opts.limit ?? 100);
  return unwrap(await q);
}
