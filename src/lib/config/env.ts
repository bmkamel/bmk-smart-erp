// Typed access to the frontend runtime configuration for the live BMK ERP data path.
//
// The ERP data source is the live `bmk` schema in the Supabase project
// `sikkyanfesooqbapvrrv` (read-only in Phase 1 via RLS), plus a Cloudflare Worker
// API for session bootstrap and (later) write RPCs. This is a DIFFERENT project
// from the Lovable Cloud backend that `src/integrations/supabase/*` targets; that
// Drizzle/public-schema backend is intentionally kept out of the ERP data path.
//
// Values are provided as Lovable-managed secrets / environment variables. Never
// commit key values to the repository. Only the publishable (anon) key may reach
// the browser — the service_role/secret key must never be exposed client-side.

// Vite inlines `import.meta.env` as an object of all VITE_* vars at build time,
// so dynamic key access is safe on the client. `process.env` covers SSR / Node.
const CLIENT_ENV: Record<string, string | undefined> =
  typeof import.meta !== "undefined" &&
  (import.meta as { env?: Record<string, string | undefined> }).env
    ? (import.meta as { env: Record<string, string | undefined> }).env
    : {};

function readEnv(key: string): string | undefined {
  const fromClient = CLIENT_ENV[key];
  if (typeof fromClient === "string" && fromClient.length > 0) return fromClient;
  if (typeof process !== "undefined" && process.env) {
    const fromServer = process.env[key];
    if (typeof fromServer === "string" && fromServer.length > 0) return fromServer;
  }
  return undefined;
}

/** Live BMK Supabase project URL (project `sikkyanfesooqbapvrrv`). */
export const BMK_SUPABASE_URL = readEnv("VITE_BMK_SUPABASE_URL");
/** Publishable (anon) key for the BMK Supabase project. Never the service_role key. */
export const BMK_SUPABASE_PUBLISHABLE_KEY = readEnv("VITE_BMK_SUPABASE_PUBLISHABLE_KEY");
/** Base URL of the Cloudflare Worker API (session bootstrap, later write RPCs). */
export const WORKER_API_URL = readEnv("VITE_WORKER_API_URL");

/** True when the live BMK Supabase read path is configured. */
export function isBmkConfigured(): boolean {
  return Boolean(BMK_SUPABASE_URL && BMK_SUPABASE_PUBLISHABLE_KEY);
}

/** True when the Worker API (session bootstrap / write RPCs) is configured. */
export function isWorkerConfigured(): boolean {
  return Boolean(WORKER_API_URL);
}

/**
 * True when real sign-in can replace the demo SessionProvider: both the BMK read
 * client and the Worker session bootstrap are configured. Until then the UI stays
 * on the fixture-only demo adapter.
 */
export function isRealAuthConfigured(): boolean {
  return isBmkConfigured() && isWorkerConfigured();
}

function base64Decode(input: string): string {
  let normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  // Restore padding so both atob and Buffer decode reliably.
  while (normalized.length % 4 !== 0) normalized += "=";
  if (typeof atob === "function") return atob(normalized);
  // Node / SSR fallback.
  return Buffer.from(normalized, "base64").toString("binary");
}

/**
 * Detects a Supabase service_role / secret key. New-style secret keys are prefixed
 * `sb_secret_`; legacy keys are JWTs whose payload carries `"role":"service_role"`.
 */
export function looksLikeServiceRoleKey(key: string | undefined): boolean {
  if (!key) return false;
  if (key.startsWith("sb_secret_")) return true;
  const parts = key.split(".");
  if (parts.length === 3 && parts[1]) {
    try {
      const payload = JSON.parse(base64Decode(parts[1])) as { role?: string };
      if (payload?.role === "service_role") return true;
    } catch {
      // Not a decodable JWT — fall through.
    }
  }
  return false;
}

/**
 * Guards the "no service_role in the frontend" rule. Throws if the key handed to a
 * browser-side Supabase client is a service_role / secret key.
 */
export function assertPublishableKey(key: string | undefined): void {
  if (looksLikeServiceRoleKey(key)) {
    throw new Error(
      "[bmk] Refusing a service_role/secret key in browser code. Configure VITE_BMK_SUPABASE_PUBLISHABLE_KEY with the publishable (anon) key only.",
    );
  }
}
