// Sign-in MFA decision for the real ManagedWorkspace path.
//
// AI_STATE next-task #3, challenge half: enrollment shipped earlier, but
// sign-in never challenged, so a verified factor protected nothing. This
// pure decision is the policy the sign-in flow applies before a session
// opens; ManagedWorkspace supplies the inputs (token AAL claim, verified
// factor count from GoTrue REST, admin signal, enforcement flag).
//
// Policy:
// - A session already at AAL2 opens.
// - Any account with a verified TOTP factor must complete the challenge,
//   admin or not, flag or not: enrolling a factor is the opt-in, and not
//   challenging would make enrollment security theatre.
// - Without a verified factor, only enforced admins are blocked (they must
//   enroll first). The admin signal covers all three admin tiers through
//   server-authorized RPCs: platform and group overview, plus
//   bmk_company_settings_get per company in the user's scopes, which the
//   server restricts to platform/group/company admins (can_admin_company,
//   migration 0011). There is still no server-side AAL2 check for admin
//   RPCs, so enforcement stays behind the flag and MFA must not be
//   described as fully live until that lands and every admin is enrolled.
// - When enforcement is on and the admin signal cannot be determined, fail
//   closed: an unverifiable admin state never opens a session.

export type AdminSignal = "admin" | "not_admin" | "unknown";

export type SignInMfaAction = "allow" | "challenge" | "block_enroll" | "block_unverified";

export interface SignInMfaInput {
  /** Assurance level claim of the freshly issued token ("aal1" | "aal2" | null). */
  aal: string | null | undefined;
  /** Verified TOTP factors enrolled for the account. */
  verifiedFactorCount: number;
  /** Admin signal; only consulted when enforced and no verified factor. */
  adminSignal: AdminSignal;
  /** VITE_BMK_ADMIN_MFA_ENFORCED, parsed by isAdminMfaEnforced. */
  enforced: boolean;
}

export interface SignInMfaDecision {
  action: SignInMfaAction;
  reason: string;
}

/** Only the exact string "true" enables enforcement; anything else is off. */
export function isAdminMfaEnforced(value: string | undefined): boolean {
  return value === "true";
}

export function decideSignInMfa(input: SignInMfaInput): SignInMfaDecision {
  if (input.aal === "aal2") {
    return { action: "allow", reason: "session already at AAL2" };
  }
  if (input.verifiedFactorCount > 0) {
    return {
      action: "challenge",
      reason: "verified TOTP factor enrolled; challenge required before the session opens",
    };
  }
  if (!input.enforced) {
    return {
      action: "allow",
      reason: "no verified factor and admin MFA enforcement is off",
    };
  }
  if (input.adminSignal === "admin") {
    return {
      action: "block_enroll",
      reason: "admin without a verified factor while enforcement is on; enrollment required",
    };
  }
  if (input.adminSignal === "unknown") {
    return {
      action: "block_unverified",
      reason: "admin state could not be verified while enforcement is on; failing closed",
    };
  }
  return { action: "allow", reason: "not an admin session" };
}

export interface AdminProbeScope {
  tenant_id: string;
  company_id: string;
}

/**
 * Unique (tenant, company) pairs to probe for the company_admin signal.
 * Session scopes repeat a company once per branch; probing each branch
 * would multiply sign-in requests without adding evidence, so dedupe
 * while preserving first-seen order. Cross-tenant companies stay distinct:
 * the same company id under another tenant is a different authorization.
 */
export function companyAdminProbeScopes(scopes: readonly AdminProbeScope[]): AdminProbeScope[] {
  const seen = new Set<string>();
  const unique: AdminProbeScope[] = [];
  for (const scope of scopes) {
    const key = `${scope.tenant_id}\u0000${scope.company_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push({ tenant_id: scope.tenant_id, company_id: scope.company_id });
  }
  return unique;
}

/**
 * Aggregates admin-probe outcomes (platform overview, group overview per
 * tenant, company settings per company). Any success proves admin; only
 * definitive denials prove not-admin; any other failure leaves the
 * signal unknown.
 */
export function aggregateAdminSignal(
  results: readonly ("admin" | "denied" | "error")[],
): AdminSignal {
  if (results.some((r) => r === "admin")) return "admin";
  if (results.length > 0 && results.every((r) => r === "denied")) return "not_admin";
  return "unknown";
}
