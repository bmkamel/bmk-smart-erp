// Replaceable session contract. The demo adapter implements it with fixtures;
// a later Supabase Auth + Worker API adapter must implement the same interface.
export type Role = "system_admin" | "group_admin" | "company_admin";

export interface Branch {
  id: string;
  code: string;
  name: { en: string; ar: string };
}
export interface Company {
  id: string;
  code: string;
  name: { en: string; ar: string };
  branches: Branch[];
}
export interface Group {
  id: string;
  code: string;
  name: { en: string; ar: string };
  companies: Company[];
}
export interface Tenant {
  id: string;
  code: string;
  name: { en: string; ar: string };
  groups: Group[];
}

export interface ScopeAssignment {
  companyId: string;
  branchIds: string[];
}

export interface Session {
  userId: string;
  displayName: { en: string; ar: string };
  role: Role;
  tenantId: string;
  assignments: ScopeAssignment[];
  expiresAt: number;
  isDemo: true;
}

export interface Persona {
  id: string;
  session: Omit<Session, "expiresAt">;
  note: { en: string; ar: string };
}

export interface SessionProvider {
  readonly kind: "demo";
  listPersonas(): Persona[];
  getTenant(tenantId: string): Tenant | undefined;
  signIn(personaId: string, now: number): Session;
  restore(now: number): Session | null;
  signOut(): void;
  expireNow(): Session | null;
}
