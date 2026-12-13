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
const COMMERCIAL_GUARDED_ACTIONS = new Set<RpcName>([
  "bmk_approve_po",
  "bmk_receive_po",
  "bmk_invoice_po",
  "bmk_confirm_so",
  "bmk_deliver_so",
  "bmk_invoice_so",
]);
// The legacy lease RPC posts a journal immediately without an independent checker.
// Keep it out of the generic workspace until a server-side maker-checker flow exists.
const LEASE_POSTING_ACTIONS = new Set<RpcName>(["bmk_post_lease_period"]);

export type GenericActionGuards = {
  yearCloseMigrationVerified?: boolean;
  commercialQuantityMigrationVerified?: boolean;
};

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
  guards: GenericActionGuards = {},
) {
  const destinations = new Set<"ar" | "ap">();
  const blockedActions: RpcName[] = [];
  const available = actions.filter((action) => {
    if (LEASE_POSTING_ACTIONS.has(action)) {
      blockedActions.push(action);
      return false;
    }
    if (action === "bmk_close_fiscal_year" && guards.yearCloseMigrationVerified !== true) {
      blockedActions.push(action);
      return false;
    }
    if (
      COMMERCIAL_GUARDED_ACTIONS.has(action) &&
      guards.commercialQuantityMigrationVerified !== true
    ) {
      blockedActions.push(action);
      return false;
    }
    const destination = dedicatedFinanceDestination(action, areaId);
    if (destination) destinations.add(destination);
    return destination === null;
  });
  return { actions: available, destinations: [...destinations], blockedActions };
}
