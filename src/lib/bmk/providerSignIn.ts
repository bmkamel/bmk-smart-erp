export type OAuthProvider = "google" | "microsoft";

type OAuthResult = { error?: unknown } | null | undefined;

/** Convert provider transport failures and rejected promises into the same safe UI failure. */
export async function completeProviderSignIn(
  provider: OAuthProvider,
  redirectUri: string,
  signIn: (
    provider: OAuthProvider,
    options: { redirect_uri: string },
  ) => Promise<OAuthResult>,
): Promise<boolean> {
  try {
    const result = await signIn(provider, { redirect_uri: redirectUri });
    return Boolean(result && !result.error);
  } catch {
    return false;
  }
}
