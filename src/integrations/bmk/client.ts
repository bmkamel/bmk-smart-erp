// Supabase client bound to the live `bmk` schema (project `sikkyanfesooqbapvrrv`).
//
// This is the SOLE source of ERP data (Phase 1: read-only via RLS). It is separate
// from `src/integrations/supabase/client.ts`, which targets the Lovable Cloud
// backend (public schema) and is kept out of the ERP data path.
//
// Security invariants:
//   - Publishable (anon) key only; never service_role (enforced at runtime).
//   - All reads run as the `authenticated` role under RLS + FORCE RLS.
//   - No tenant_id/company_id from the client is trusted for isolation; RLS and the
//     Worker enforce scope server-side.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { BmkDatabase } from "./types";
import {
  BMK_SUPABASE_URL,
  BMK_SUPABASE_PUBLISHABLE_KEY,
  assertPublishableKey,
  isBmkConfigured,
} from "@/lib/config/env";

export type BmkClient = SupabaseClient<BmkDatabase, "bmk">;

function createBmkClient(): BmkClient {
  if (!isBmkConfigured()) {
    throw new Error(
      "[bmk] Not configured. Set VITE_BMK_SUPABASE_URL and VITE_BMK_SUPABASE_PUBLISHABLE_KEY " +
        "(the publishable key of the bmk project sikkyanfesooqbapvrrv) as Lovable secrets. " +
        "Never commit key values to the repository.",
    );
  }
  // Enforce "no service_role in the frontend".
  assertPublishableKey(BMK_SUPABASE_PUBLISHABLE_KEY);

  return createClient<BmkDatabase, "bmk">(BMK_SUPABASE_URL!, BMK_SUPABASE_PUBLISHABLE_KEY!, {
    db: { schema: "bmk" },
    auth: {
      // Distinct storage key so the bmk ERP session never collides with the
      // Lovable Cloud client's auth session.
      storageKey: "bmk-erp-auth",
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

let _bmk: BmkClient | undefined;

/** Returns the lazily-created bmk client. Throws if the bmk env is not configured. */
export function getBmkClient(): BmkClient {
  if (!_bmk) _bmk = createBmkClient();
  return _bmk;
}

// Usage: import { bmk } from "@/integrations/bmk/client";
export const bmk = new Proxy({} as BmkClient, {
  get(_, prop, receiver) {
    return Reflect.get(getBmkClient(), prop, receiver);
  },
});
