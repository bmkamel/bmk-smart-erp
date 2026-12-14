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
// These legacy RPCs post directly with the requesting actor and bypass the
// journal Maker/Checker/Poster lifecycle. Keep them out of generic forms until
// each has a verified server-side approval workflow. This is only a UI guard;
// the database must continue to enforce the authorization boundary.
const LEGACY_AUTOMATIC_POSTING_ACTIONS = new Set<RpcName>([
  "bmk_post_lease_period",
  "bmk_run_recurring",
  "bmk_run_allocation",
  "bmk_run_depreciation",
  "bmk_dispose_asset",
]);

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
    if (LEGACY_AUTOMATIC_POSTING_ACTIONS.has(action)) {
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
