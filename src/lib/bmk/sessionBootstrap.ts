type WorkspaceRequest = (
  path: string,
  body: unknown,
  token: string,
  signal?: AbortSignal,
) => Promise<unknown>;

/** Claim email-addressed company/group invitations before resolving the user's authorized scopes. */
export async function requestWorkspaceAfterInviteClaim(
  request: WorkspaceRequest,
  token: string,
  signal?: AbortSignal,
) {
  await request("/rest/v1/rpc/bmk_claim_invite", {}, token, signal);
  return request("/rest/v1/rpc/bmk_session", {}, token, signal);
}
