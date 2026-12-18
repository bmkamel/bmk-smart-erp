// Admin MFA (TOTP) policy and client adapter.
//
// AI_STATE next-task #3: "MFA for admins". This module is the enforceable
// core: a pure, fail-closed gate decision plus a structural adapter over the
// Supabase Auth MFA API (auth.mfa.*), so it is unit-testable without a live
// project and carries no import coupling to a specific client instance.
//
// Enforcement is gated by VITE_BMK_ADMIN_MFA_ENFORCED (default off). Turning
// it on before every admin has enrolled a verified TOTP factor would lock
// admins out of sign-in, so the flag must only be set after enrollment is
// confirmed for all admin accounts. Client-side gating is presentation /
// sign-in flow only; the server must also require AAL2 for admin RPCs
// (RLS / Worker check on the JWT `aal` claim) before this is claimed live.

/** Roles that must complete MFA before an admin session is usable. */
export const MFA_REQUIRED_ROLES = ["system_admin", "group_admin", "company_admin"] as const;

export type MfaGateAction = "allow" | "enroll" | "challenge";

export interface MfaGateInput {
  /** Authoritative role from session bootstrap (null when unknown). */
  role: string | null | undefined;
  /** Granted permission codes from session bootstrap. */
  permissions?: readonly string[] | undefined;
  /** Current authenticator assurance level ("aal1" | "aal2" | null). */
  currentLevel: string | null | undefined;
  /** Highest level reachable with enrolled factors ("aal1" | "aal2" | null). */
  nextLevel: string | null | undefined;
  /** Number of verified TOTP factors enrolled for the user. */
  verifiedFactorCount: number;
}

export interface MfaGateDecision {
  action: MfaGateAction;
  required: boolean;
  reason: string;
}

/**
 * True when the session belongs to an administrator: an admin role, or any
 * granted permission whose final segment is `admin` (e.g. "system.admin").
 * Unknown/absent role with no admin permission is not an admin session.
 */
export function requiresAdminMfa(
  role: string | null | undefined,
  permissions: readonly string[] = [],
): boolean {
  if (role && (MFA_REQUIRED_ROLES as readonly string[]).includes(role)) return true;
  return permissions.some((code) => code === "admin" || code.endsWith(".admin"));
}

/**
 * Fail-closed gate decision for an admin session.
 * - Non-admin sessions are always allowed (MFA optional for them).
 * - Admin at AAL2 is allowed.
 * - Admin below AAL2 with a verified factor must complete a challenge.
 * - Admin below AAL2 without a verified factor must enroll first.
 * - Missing/unknown assurance data for an admin never allows: it routes to
 *   enroll/challenge based on factor presence, never to "allow".
 */
export function evaluateAdminMfaGate(input: MfaGateInput): MfaGateDecision {
  const required = requiresAdminMfa(input.role, input.permissions ?? []);
  if (!required) {
    return { action: "allow", required: false, reason: "not an admin session" };
  }
  if (input.currentLevel === "aal2") {
    return { action: "allow", required: true, reason: "admin session already at AAL2" };
  }
  if (input.verifiedFactorCount > 0 || input.nextLevel === "aal2") {
    return {
      action: "challenge",
      required: true,
      reason: "admin session below AAL2 with a verified factor; TOTP challenge required",
    };
  }
  return {
    action: "enroll",
    required: true,
    reason: "admin session below AAL2 without a verified factor; TOTP enrollment required",
  };
}

/** Thrown by the session provider when an admin must enroll or challenge. */
export class AdminMfaRequiredError extends Error {
  readonly action: Exclude<MfaGateAction, "allow">;
  constructor(action: Exclude<MfaGateAction, "allow">, reason: string) {
    super(`[mfa] ${reason}`);
    this.name = "AdminMfaRequiredError";
    this.action = action;
  }
}

// --- Structural adapter over Supabase Auth MFA (auth.mfa.*) ----------------

export interface MfaFactor {
  id: string;
  factor_type: string;
  status: string;
}

interface MfaResult<T> {
  data: T | null;
  error: { message: string } | null;
}

export interface MfaAuthApi {
  getAuthenticatorAssuranceLevel(): Promise<
    MfaResult<{ currentLevel: string | null; nextLevel: string | null }>
  >;
  listFactors(): Promise<MfaResult<{ totp: MfaFactor[]; all: MfaFactor[] }>>;
  enroll(params: {
    factorType: "totp";
    friendlyName?: string;
  }): Promise<MfaResult<{ id: string; totp: { qr_code: string; secret: string; uri: string } }>>;
  challenge(params: { factorId: string }): Promise<MfaResult<{ id: string }>>;
  verify(params: {
    factorId: string;
    challengeId: string;
    code: string;
  }): Promise<MfaResult<{ access_token: string }>>;
  unenroll(params: { factorId: string }): Promise<MfaResult<{ id: string }>>;
}

function unwrap<T>(result: MfaResult<T>, step: string): T {
  if (result.error || result.data === null) {
    throw new Error(`[mfa] ${step} failed: ${result.error?.message ?? "no data returned"}`);
  }
  return result.data;
}

/** Verified TOTP factors only; unverified enrollments never satisfy the gate. */
export async function listVerifiedTotpFactors(mfa: MfaAuthApi): Promise<MfaFactor[]> {
  const data = unwrap(await mfa.listFactors(), "listFactors");
  return (data.totp ?? []).filter((f) => f.factor_type === "totp" && f.status === "verified");
}

/**
 * Reads live assurance state and evaluates the gate. Any API failure for an
 * admin session fails closed (enroll/challenge), never allows.
 */
export async function checkAdminMfaGate(
  mfa: MfaAuthApi,
  session: { role: string | null | undefined; permissions?: readonly string[] | undefined },
): Promise<MfaGateDecision> {
  if (!requiresAdminMfa(session.role, session.permissions ?? [])) {
    return { action: "allow", required: false, reason: "not an admin session" };
  }
  try {
    const [aal, factors] = await Promise.all([
      mfa.getAuthenticatorAssuranceLevel().then((r) => unwrap(r, "getAuthenticatorAssuranceLevel")),
      listVerifiedTotpFactors(mfa),
    ]);
    return evaluateAdminMfaGate({
      role: session.role,
      permissions: session.permissions,
      currentLevel: aal.currentLevel,
      nextLevel: aal.nextLevel,
      verifiedFactorCount: factors.length,
    });
  } catch {
    return {
      action: "challenge",
      required: true,
      reason: "admin MFA state could not be verified; failing closed",
    };
  }
}

/** Starts TOTP enrollment; returns the QR/secret payload for the UI to render. */
export async function enrollAdminTotp(mfa: MfaAuthApi, friendlyName = "Nexus Cloud ERP admin") {
  return unwrap(await mfa.enroll({ factorType: "totp", friendlyName }), "enroll");
}

/** Challenges a verified factor and verifies the 6-digit code in one step. */
export async function verifyAdminTotpCode(
  mfa: MfaAuthApi,
  factorId: string,
  code: string,
): Promise<void> {
  const trimmed = code.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    throw new Error("[mfa] TOTP code must be exactly 6 digits");
  }
  const challenge = unwrap(await mfa.challenge({ factorId }), "challenge");
  unwrap(await mfa.verify({ factorId, challengeId: challenge.id, code: trimmed }), "verify");
}
