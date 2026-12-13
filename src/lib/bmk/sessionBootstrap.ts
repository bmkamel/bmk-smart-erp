import { buildTrialSignupPayload } from "@/lib/bmk/trialSignup";

type WorkspaceRequest = (
  path: string,
  body: unknown,
  token?: string,
  signal?: AbortSignal,
) => Promise<unknown>;

export class PublicSignupGateError extends Error {
  constructor(readonly reason: "disabled" | "unavailable") {
    super("Public signup is not available");
  }
}

/** Check the server's public-signup switch before creating an auth-only account. */
export async function requestPublicAccountSignup(
  request: WorkspaceRequest,
  input: { email: string; password: string; redirectUri: string },
) {
  let enabled: unknown;
  try {
    enabled = await request("/rest/v1/rpc/bmk_public_signup_enabled", {});
  } catch {
    throw new PublicSignupGateError("unavailable");
  }
  if (enabled !== true) {
    throw new PublicSignupGateError(enabled === false ? "disabled" : "unavailable");
  }
  return request(`/auth/v1/signup?redirect_to=${encodeURIComponent(input.redirectUri)}`, {
    email: input.email.trim(),
    password: input.password,
  });
}

/** Claim email-addressed company/group invitations before resolving the user's authorized scopes. */
export async function requestWorkspaceAfterInviteClaim(
  request: WorkspaceRequest,
  token: string,
  signal?: AbortSignal,
) {
  await request("/rest/v1/rpc/bmk_claim_invite", {}, token, signal);
  return request("/rest/v1/rpc/bmk_session", {}, token, signal);
}

/** Use the server-governed public trial path; require explicit module choices. */
export async function requestWorkspaceSignup(
  request: WorkspaceRequest,
  token: string,
  input: {
    name: string;
    currency: string;
    suffix: string;
    modules: string[];
    signal?: AbortSignal;
  },
) {
  const name = input.name.trim();
  const currency = input.currency.trim().toUpperCase();
  if (
    !name ||
    !/^[A-Z]{3}$/.test(currency) ||
    !/^[A-Z0-9]{1,5}$/.test(input.suffix) ||
    !Array.isArray(input.modules) ||
    input.modules.length === 0
  ) {
    throw new Error("Invalid workspace signup input");
  }
  const payload = {
    ...buildTrialSignupPayload(
      {
        nameEn: name,
        nameAr: "",
        country: "",
        currency,
        email: "",
        phone: "",
      },
      input.suffix,
      input.modules,
    ),
    p_email: null,
    p_phone: null,
  };
  const tenantId = await request("/rest/v1/rpc/bmk_signup_group", payload, token, input.signal);
  if (
    typeof tenantId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)
  ) {
    throw new Error("The server did not return a tenant identifier");
  }
  const workspace = await request("/rest/v1/rpc/bmk_session", {}, token, input.signal);
  return { tenantId, workspace };
}
