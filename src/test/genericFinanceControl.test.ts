import { describe, expect, it } from "vitest";
import { dedicatedFinanceDestination, genericActionPlan } from "@/lib/bmk/genericFinanceControl";

describe("generic financial action routing", () => {
  it("routes AR posting and receipts to the typed receivables workspace", () => {
    for (const action of [
      "bmk_save_ar_invoice",
      "bmk_post_ar_invoice",
      "bmk_save_ar_receipt",
      "bmk_post_ar_receipt",
    ] as const) {
      expect(dedicatedFinanceDestination(action, "receivables")).toBe("ar");
    }
  });

  it("routes AP posting and payments to the typed payables workspace", () => {
    for (const action of [
      "bmk_save_ap_invoice",
      "bmk_post_ap_invoice",
      "bmk_save_ap_payment",
      "bmk_post_ap_payment",
    ] as const) {
      expect(dedicatedFinanceDestination(action, "payables")).toBe("ap");
    }
  });

  it("keeps unrelated generic actions and scopes item clearing by area", () => {
    expect(dedicatedFinanceDestination("bmk_save_customer", "receivables")).toBeNull();
    expect(dedicatedFinanceDestination("bmk_clear_items", "receivables")).toBe("ar");
    expect(dedicatedFinanceDestination("bmk_clear_items", "payables")).toBe("ap");
    expect(dedicatedFinanceDestination("bmk_clear_items", "school")).toBeNull();
  });

  it("removes routed actions from generic JSON forms and offers the dedicated destination", () => {
    const plan = genericActionPlan(
      ["bmk_save_customer", "bmk_save_ar_invoice", "bmk_post_ar_invoice", "bmk_clear_items"],
      "receivables",
    );
    expect(plan.actions).toEqual(["bmk_save_customer"]);
    expect(plan.destinations).toEqual(["ar"]);
    expect(plan.blockedActions).toEqual([]);
  });

  it("blocks year close by default until the corrected server migration is verified", () => {
    const actions = ["bmk_setup_fiscal_year", "bmk_close_fiscal_year"] as const;
    expect(genericActionPlan(actions, "reports")).toEqual({
      actions: ["bmk_setup_fiscal_year"],
      destinations: [],
      blockedActions: ["bmk_close_fiscal_year"],
    });
    expect(genericActionPlan(actions, "reports", { yearCloseMigrationVerified: true })).toEqual({
      actions,
      destinations: [],
      blockedActions: [],
    });
  });

  it("blocks commercial approval and fulfillment until quantity guards are verified", () => {
    const actions = [
      "bmk_save_po",
      "bmk_approve_po",
      "bmk_receive_po",
      "bmk_invoice_po",
      "bmk_confirm_so",
      "bmk_deliver_so",
      "bmk_invoice_so",
    ] as const;
    expect(genericActionPlan(actions, "procurement")).toEqual({
      actions: ["bmk_save_po"],
      destinations: [],
      blockedActions: actions.slice(1),
    });
    expect(
      genericActionPlan(actions, "procurement", { commercialQuantityMigrationVerified: true }),
    ).toEqual({ actions, destinations: [], blockedActions: [] });
  });

  it("blocks direct lease period posting from the generic workspace without a checker", () => {
    expect(genericActionPlan(["bmk_save_lease", "bmk_post_lease_period"], "leases")).toEqual({
      actions: ["bmk_save_lease"],
      destinations: [],
      blockedActions: ["bmk_post_lease_period"],
    });
  });

  it("blocks legacy automatic posting actions from generic forms", () => {
    const legacyPostingActions = [
      "bmk_post_lease_period",
      "bmk_run_recurring",
      "bmk_run_allocation",
      "bmk_run_depreciation",
      "bmk_dispose_asset",
    ] as const;
    expect(genericActionPlan(["bmk_save_budget", ...legacyPostingActions], "financials")).toEqual({
      actions: ["bmk_save_budget"],
      destinations: [],
      blockedActions: legacyPostingActions,
    });
  });
});
