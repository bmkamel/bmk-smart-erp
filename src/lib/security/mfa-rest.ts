// TOTP MFA enrollment over the GoTrue REST API, using the live session token.
//
// Why REST instead of supabase.auth.mfa: the real sign-in path
// (ManagedWorkspace) issues the session through POST /auth/v1/token and keeps
// the access token itself; the Supabase JS client only holds a session after
// OAuth. Calling auth.mfa.* on that client would fail for password users.
// These calls therefore follow the same pattern as ManagedWorkspace's
// request(): publishable key + Bearer session token, https origin only.
//
// Scope: enrollment management for the signed-in user (list / enroll /
// verify / unenroll). This does NOT enforce MFA at sign-in and does NOT make
// MFA "live": enforcement still needs every admin enrolled, a role signal in
// the real sign-in path, and server-side AAL2 checks for admin RPCs
// (see docs/AI_STATE.md). The enrollment secret is returned once by enroll()
// for display to the user; it is never logged or persisted here.
import { resolveRpcConfiguration } from "@/lib/bmk/rpc";

export interface MfaFactorInfo {
  id: string;
  factorType: string;
  status: string;
  friendlyName: string | null;
  createdAt: string | null;
}

export interface MfaEnrollment {
  factorId: string;
  /** SVG data URI from GoTrue, safe to render as an <img> source. */
  qrCode: string;
  /** Manual-entry secret, shown once to the enrolling user only. */
  secret: string;
  uri: string;
}

export class MfaRestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "MfaRestError";
  }
  get denied() {
    return this.status === 401 || this.status === 403;
  }
}

/** Transport seam so tests never touch the network. */
export type MfaTransport = (
  path: string,
  init: { method: string; body?: unknown },
) => Promise<unknown>;

export interface MfaRestClient {
  listFactors(): Promise<MfaFactorInfo[]>;
  enroll(friendlyName?: string): Promise<MfaEnrollment>;
  /** Challenge + verify in one step; resolves when the factor is verified. */
  verifyCode(factorId: string, code: string): Promise<void>;
  unenroll(factorId: string): Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseFactor(value: unknown): MfaFactorInfo | null {
  if (!isRecord(value) || typeof value["id"] !== "string") return null;
  return {
    id: value["id"],
    factorType: typeof value["factor_type"] === "string" ? value["factor_type"] : "",
    status: typeof value["status"] === "string" ? value["status"] : "",
    friendlyName: typeof value["friendly_name"] === "string" ? value["friendly_name"] : null,
    createdAt: typeof value["created_at"] === "string" ? value["created_at"] : null,
  };
}

export function createMfaRestClient(transport: MfaTransport): MfaRestClient {
  return {
    async listFactors() {
      const user = await transport("/auth/v1/user", { method: "GET" });
      if (!isRecord(user)) throw new MfaRestError(0, "Unexpected user response");
      const factors = Array.isArray(user["factors"]) ? user["factors"] : [];
      return factors
        .map(parseFactor)
        .filter((f): f is MfaFactorInfo => f !== null && f.factorType === "totp");
    },

    async enroll(friendlyName = "Nexus Cloud ERP") {
      const data = await transport("/auth/v1/factors", {
        method: "POST",
        body: { factor_type: "totp", friendly_name: friendlyName },
      });
      if (!isRecord(data) || typeof data["id"] !== "string" || !isRecord(data["totp"])) {
        throw new MfaRestError(0, "Unexpected enroll response");
      }
      const { qr_code, secret, uri } = data["totp"] as Record<string, unknown>;
      if (typeof qr_code !== "string" || typeof secret !== "string" || typeof uri !== "string") {
        throw new MfaRestError(0, "Unexpected enroll response");
      }
      // Only render QR payloads GoTrue issued as data URIs; never arbitrary URLs.
      if (!qr_code.startsWith("data:image/")) {
        throw new MfaRestError(0, "Unexpected QR payload");
      }
      return { factorId: data["id"], qrCode: qr_code, secret, uri };
    },

    async verifyCode(factorId, code) {
      const trimmed = code.trim();
      if (!/^\d{6}$/.test(trimmed)) {
        throw new MfaRestError(0, "TOTP code must be exactly 6 digits");
      }
      const challenge = await transport(
        `/auth/v1/factors/${encodeURIComponent(factorId)}/challenge`,
        {
          method: "POST",
          body: {},
        },
      );
      if (!isRecord(challenge) || typeof challenge["id"] !== "string") {
        throw new MfaRestError(0, "Unexpected challenge response");
      }
      await transport(`/auth/v1/factors/${encodeURIComponent(factorId)}/verify`, {
        method: "POST",
        body: { challenge_id: challenge["id"], code: trimmed },
      });
    },

    async unenroll(factorId) {
      await transport(`/auth/v1/factors/${encodeURIComponent(factorId)}`, { method: "DELETE" });
    },
  };
}

const projectUrl = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const publicKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;

/** Production client bound to the current session token. */
export function mfaClientForToken(token: string): MfaRestClient {
  const transport: MfaTransport = async (path, init) => {
    const { origin, publishableKey } = resolveRpcConfiguration(projectUrl, publicKey);
    const res = await fetch(new URL(path, origin), {
      method: init.method,
      redirect: "error",
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
    if (!res.ok) {
      // Never surface server bodies that might echo sensitive material.
      throw new MfaRestError(res.status, `MFA request failed (${res.status})`);
    }
    if (res.status === 204) return null;
    return (await res.json()) as unknown;
  };
  return createMfaRestClient(transport);
}

/**
 * Display-only AAL read from the access token claims. The server remains the
 * authority; this never gates access by itself.
 */
export function tokenAssuranceLevel(token: string): "aal1" | "aal2" | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = (parts[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
    const claims = JSON.parse(atob(padded)) as { aal?: unknown };
    return claims.aal === "aal2" ? "aal2" : claims.aal === "aal1" ? "aal1" : null;
  } catch {
    return null;
  }
}
