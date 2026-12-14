import type { RpcName } from "./contract";

/**
 * Legacy single-actor writers stay blocked in the browser until each has a
 * verified server-side Maker/Checker workflow. This does not replace database
 * authorization; direct API callers remain subject to server-side ACLs.
 */
export const LEGACY_AUTOMATIC_POSTING_RPCS = [
  "bmk_enter_opening_balances",
  "bmk_post_lease_period",
  "bmk_run_recurring",
  "bmk_run_allocation",
  "bmk_run_depreciation",
  "bmk_dispose_asset",
] as const satisfies readonly RpcName[];

/** The obsolete arbitrary bootstrap RPC must never be sent from the browser. */
export const LEGACY_UNSAFE_PROVISIONING_RPCS = [
  "bmk_provision_company",
] as const satisfies readonly RpcName[];

const legacyAutomaticPostingRpcNames: ReadonlySet<string> = new Set(LEGACY_AUTOMATIC_POSTING_RPCS);
const browserBlockedRpcNames: ReadonlySet<string> = new Set([
  ...LEGACY_AUTOMATIC_POSTING_RPCS,
  ...LEGACY_UNSAFE_PROVISIONING_RPCS,
]);

/** Browser defense in depth only; server ACLs remain the authorization boundary. */
export function isLegacyClientBlockedRpc(name: string): boolean {
  return browserBlockedRpcNames.has(name);
}

export function isLegacyAutomaticPostingRpc(name: string): boolean {
  return legacyAutomaticPostingRpcNames.has(name);
}
