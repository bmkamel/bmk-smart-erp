// Unified session contract that both the fixture demo adapter and the real
// Supabase Auth + Worker API adapter can satisfy, so the UI can swap providers
// without structural changes. The demo `Session` in ./types.ts stays as-is for the
// current demo UI; this generalizes it (isDemo becomes a boolean, permissions are
// first-class, role is open).
import type { ScopeAssignment, Tenant } from "./types";

export type SessionKind = "demo" | "supabase";

export interface SignInCredentials {
  email: string;
  password: string;
}

export interface AppSession {
  kind: SessionKind;
  userId: string;
  displayName: { en: string; ar: string };
  role: string | null;
  tenantId: string;
  assignments: ScopeAssignment[];
  permissions: string[];
  expiresAt: number;
  isDemo: boolean;
}

/** Minimal contract every provider implements. */
export interface AsyncSessionProvider {
  readonly kind: SessionKind;
  restore(now: number): Promise<AppSession | null>;
  signOut(): Promise<void>;
  /** Builds the tenant/org tree the scope selectors render. */
  loadTenant(tenantId: string): Promise<Tenant | undefined>;
}
