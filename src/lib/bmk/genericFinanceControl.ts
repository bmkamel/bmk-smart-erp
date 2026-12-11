import type { RpcName } from "./contract";

const AR_ACTIONS = new Set<RpcName>([
  "bmk_save_ar_invoice",
  "bmk_post_ar_invoice",
  "bmk_save_ar_receipt",
  "bmk_post_ar_receipt",
]);

const AP_ACTIONS = new Set<RpcName>([
  "bmk_save_ap_invoice",
  "bmk_post_ap_invoice",
  "bmk_save_ap_payment",
  "bmk_post_ap_payment",
]);

/** Financial documents use typed workspaces for exact amounts and source validation. */
export function dedicatedFinanceDestination(action: RpcName, areaId: string): "ar" | "ap" | null {
  if (AR_ACTIONS.has(action)) return "ar";
  if (AP_ACTIONS.has(action)) return "ap";
  if (action === "bmk_clear_items") {
    if (areaId === "receivables") return "ar";
    if (areaId === "payables") return "ap";
  }
  return null;
}

export function genericActionPlan(
  actions: readonly RpcName[],
  areaId: string,
  yearCloseMigrationVerified = false,
) {
  const destinations = new Set<"ar" | "ap">();
  const blockedActions: RpcName[] = [];
  const available = actions.filter((action) => {
    if (action === "bmk_close_fiscal_year" && !yearCloseMigrationVerified) {
      blockedActions.push(action);
      return false;
    }
    const destination = dedicatedFinanceDestination(action, areaId);
    if (destination) destinations.add(destination);
    return destination === null;
  });
  return { actions: available, destinations: [...destinations], blockedActions };
}
