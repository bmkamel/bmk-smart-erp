import type { RpcName } from "./contract";

/**
 * Legacy single-actor writers stay blocked in the browser until each has a
 * verified server-side Maker/Checker workflow. This does not replace database
 * authorization; direct API callers remain subject to server-side ACLs.
 */
export const LEGACY_AUTOMATIC_POSTING_RPCS = [
  "bmk_post_lease_period",
  "bmk_run_recurring",
  "bmk_run_allocation",
  "bmk_run_depreciation",
  "bmk_dispose_asset",
] as const satisfies readonly RpcName[];

const blockedRpcNames: ReadonlySet<string> = new Set(LEGACY_AUTOMATIC_POSTING_RPCS);

export function isLegacyAutomaticPostingRpc(name: string): boolean {
  return blockedRpcNames.has(name);
}
