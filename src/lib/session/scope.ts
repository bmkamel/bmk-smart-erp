import type { Company, Session, Tenant } from "./types";

export interface ActiveScope {
  companyId: string | null;
  branchId: string | null;
}

export function isExpired(s: Session, now: number): boolean {
  return s.expiresAt <= now;
}

/** Only companies explicitly assigned to the session appear. */
export function permittedCompanies(s: Session, t: Tenant): Company[] {
  const ids = new Set(s.assignments.map((a) => a.companyId));
  return t.groups.flatMap((g) => g.companies).filter((c) => ids.has(c.id));
}

export function permittedBranches(s: Session, t: Tenant, companyId: string | null) {
  if (!companyId) return [];
  const a = s.assignments.find((x) => x.companyId === companyId);
  const c = permittedCompanies(s, t).find((x) => x.id === companyId);
  if (!a || !c) return [];
  const ids = new Set(a.branchIds);
  return c.branches.filter((b) => ids.has(b.id));
}

export function initialScope(s: Session, t: Tenant): ActiveScope {
  const c = permittedCompanies(s, t)[0];
  return selectCompany(s, t, c?.id ?? null);
}

/** Changing company always resets the branch to the first permitted one in that company. */
export function selectCompany(s: Session, t: Tenant, companyId: string | null): ActiveScope {
  const ok = permittedCompanies(s, t).some((c) => c.id === companyId);
  if (!ok) return { companyId: null, branchId: null };
  return { companyId, branchId: permittedBranches(s, t, companyId)[0]?.id ?? null };
}

export function selectBranch(
  s: Session,
  t: Tenant,
  scope: ActiveScope,
  branchId: string,
): ActiveScope {
  const ok = permittedBranches(s, t, scope.companyId).some((b) => b.id === branchId);
  return ok ? { ...scope, branchId } : scope;
}

export function groupOf(t: Tenant, companyId: string | null) {
  return t.groups.find((g) => g.companies.some((c) => c.id === companyId));
}
