/** A platform privilege is valid only for the exact access token it was checked with. */
export function hasPlatformAdminSession(
  sessionToken: string | null,
  verifiedAdminToken: string | null,
) {
  return sessionToken !== null && sessionToken === verifiedAdminToken;
}
