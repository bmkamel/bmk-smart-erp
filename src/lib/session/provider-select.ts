// Chooses the active session provider from runtime config. Real Supabase + Worker
// auth is used only when both are configured; otherwise the UI stays on the
// fixture-only demo adapter. This keeps the demo working until the owner adds the
// bmk and Worker secrets in Lovable.
import { isRealAuthConfigured } from "@/lib/config/env";
import type { SessionKind } from "./real-types";

export function activeSessionKind(): SessionKind {
  return isRealAuthConfigured() ? "supabase" : "demo";
}

export function isDemoMode(): boolean {
  return activeSessionKind() === "demo";
}
