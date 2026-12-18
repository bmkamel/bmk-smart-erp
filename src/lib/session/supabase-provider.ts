// Real session provider: Supabase Auth (bmk project) for the JWT, Worker /api/session
// for the authoritative tenant/scope/permissions, and bmk reads to build the org
// tree the scope selectors render. Implements the same AsyncSessionProvider contract
// as the demo adapter so the UI can swap without structural changes.
//
// Activation requires the bmk Supabase env AND the Worker env (see env.ts). Until
// then the selector keeps the UI on the demo adapter.
import { getBmkClient } from "@/integrations/bmk/client";
import { bootstrapSession, type SessionBootstrap } from "@/lib/api/worker-client";
import {
  listBranches,
  listBusinessGroups,
  listCompanies,
  listTenants,
} from "@/integrations/bmk/repositories";
import type { AppSession, AsyncSessionProvider, SignInCredentials } from "./real-types";
import type { Branch, Company, Group, Tenant } from "./types";
import {
  AdminMfaRequiredError,
  checkAdminMfaGate,
  type MfaAuthApi,
} from "@/lib/security/admin-mfa";

const DEFAULT_TTL_MS = 30 * 60 * 1000;
const UNGROUPED_ID = "grp-ungrouped";

function bilingual(name: string): { en: string; ar: string } {
  // Foundation org tables carry a single name column; Arabic display names for orgs
  // are not yet in the schema, so the same value renders in both directions.
  return { en: name, ar: name };
}

function toAppSession(boot: SessionBootstrap, expiresAt: number): AppSession {
  return {
    kind: "supabase",
    userId: boot.userId,
    displayName: boot.displayName,
    role: boot.role ?? null,
    tenantId: boot.tenantId,
    assignments: boot.assignments.map((a) => ({ companyId: a.companyId, branchIds: a.branchIds })),
    permissions: boot.permissions ?? [],
    expiresAt: boot.expiresAt ?? expiresAt,
    isDemo: false,
  };
}

/** Supabase `expires_at` is unix seconds; convert to ms, with a sane fallback. */
function sessionExpiryMs(expiresAtSeconds: number | undefined, now: number): number {
  return expiresAtSeconds ? expiresAtSeconds * 1000 : now + DEFAULT_TTL_MS;
}

/**
 * Admin MFA gate (AI_STATE next-task #3). Enforced only when
 * VITE_BMK_ADMIN_MFA_ENFORCED="true" — set that ONLY after every admin has a
 * verified TOTP factor, or admins below AAL2 cannot finish sign-in. When the
 * gate blocks, the Supabase session is intentionally left in place so the UI
 * can run enrollment/challenge (auth.mfa.*) and then retry; the AppSession
 * is never handed out below AAL2. Server-side AAL2 enforcement for admin
 * RPCs is still required before claiming MFA live.
 */
const ADMIN_MFA_ENFORCED =
  typeof import.meta !== "undefined" &&
  (import.meta as { env?: Record<string, string | undefined> }).env?.[
    "VITE_BMK_ADMIN_MFA_ENFORCED"
  ] === "true";

async function assertAdminMfaSatisfied(boot: SessionBootstrap): Promise<void> {
  if (!ADMIN_MFA_ENFORCED) return;
  const mfa = getBmkClient().auth.mfa as unknown as MfaAuthApi;
  const decision = await checkAdminMfaGate(mfa, {
    role: boot.role ?? null,
    permissions: boot.permissions ?? [],
  });
  if (decision.action !== "allow") {
    throw new AdminMfaRequiredError(decision.action, decision.reason);
  }
}

export interface SupabaseSessionProvider extends AsyncSessionProvider {
  readonly kind: "supabase";
  signInWithPassword(credentials: SignInCredentials, now: number): Promise<AppSession>;
}

export const supabaseSessionProvider: SupabaseSessionProvider = {
  kind: "supabase",

  async signInWithPassword(credentials, now) {
    const { data, error } = await getBmkClient().auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });
    if (error || !data.session) {
      throw new Error(`[session] Sign-in failed: ${error?.message ?? "no session returned"}`);
    }
    const boot = await bootstrapSession(data.session.access_token);
    await assertAdminMfaSatisfied(boot);
    return toAppSession(boot, sessionExpiryMs(data.session.expires_at, now));
  },

  async restore(now) {
    const { data, error } = await getBmkClient().auth.getSession();
    if (error || !data.session) return null;
    const boot = await bootstrapSession(data.session.access_token);
    await assertAdminMfaSatisfied(boot);
    return toAppSession(boot, sessionExpiryMs(data.session.expires_at, now));
  },

  async signOut() {
    await getBmkClient().auth.signOut();
  },

  async loadTenant(tenantId) {
    const [tenants, groups, companies] = await Promise.all([
      listTenants(),
      listBusinessGroups(),
      listCompanies(),
    ]);
    const tenantRow = tenants.find((t) => t.tenant_id === tenantId);
    if (!tenantRow) return undefined;

    const scopedCompanies = companies.filter((c) => c.tenant_id === tenantId);
    const branchRows = (
      await Promise.all(scopedCompanies.map((c) => listBranches(c.company_id)))
    ).flat();

    const branchesByCompany = new Map<string, Branch[]>();
    for (const b of branchRows) {
      const list = branchesByCompany.get(b.company_id) ?? [];
      list.push({ id: b.branch_id, code: b.branch_code, name: bilingual(b.branch_name) });
      branchesByCompany.set(b.company_id, list);
    }

    const companiesByGroup = new Map<string, Company[]>();
    for (const c of scopedCompanies) {
      const groupKey = c.group_id ?? UNGROUPED_ID;
      const company: Company = {
        id: c.company_id,
        code: c.company_code,
        name: bilingual(c.display_name),
        branches: branchesByCompany.get(c.company_id) ?? [],
      };
      const list = companiesByGroup.get(groupKey) ?? [];
      list.push(company);
      companiesByGroup.set(groupKey, list);
    }

    const tenantGroups: Group[] = groups
      .filter((g) => g.tenant_id === tenantId)
      .map((g) => ({
        id: g.group_id,
        code: g.group_code,
        name: bilingual(g.group_name),
        companies: companiesByGroup.get(g.group_id) ?? [],
      }));

    const ungrouped = companiesByGroup.get(UNGROUPED_ID);
    if (ungrouped && ungrouped.length > 0) {
      tenantGroups.push({
        id: UNGROUPED_ID,
        code: "—",
        name: bilingual(tenantRow.tenant_name),
        companies: ungrouped,
      });
    }

    return {
      id: tenantRow.tenant_id,
      code: tenantRow.tenant_code,
      name: bilingual(tenantRow.tenant_name),
      groups: tenantGroups,
    } satisfies Tenant;
  },
};
