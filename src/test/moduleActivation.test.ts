import { describe, expect, it } from "vitest";
import {
  companyModuleSelection,
  type ModuleCatalog,
  type CompanyEntitlements,
} from "@/lib/bmk/moduleActivation";

const catalog: ModuleCatalog = {
  is_trial: false,
  modules: [
    { code: "gl", name: "Ledger", category: "Finance", enabled: true },
    { code: "ap", name: "Payables", category: "Finance", enabled: true },
    { code: "hr", name: "HR", category: "HR", enabled: false },
  ],
};
const active: CompanyEntitlements = {
  managed: true,
  subscription_active: true,
  enabled_modules: ["gl"],
};
describe("company activation selection", () => {
  it("does not restore modules disabled at company level", () =>
    expect(companyModuleSelection(catalog, active)).toEqual(["gl"]));
  it("never selects an unsubscribed module even if returned in company data", () =>
    expect(companyModuleSelection(catalog, { ...active, enabled_modules: ["gl", "hr"] })).toEqual([
      "gl",
    ]));
  it("preserves a company with all modules disabled", () =>
    expect(companyModuleSelection(catalog, { ...active, enabled_modules: [] })).toEqual([]));
  it("keeps two companies independent", () =>
    expect(companyModuleSelection(catalog, { ...active, enabled_modules: ["ap"] })).toEqual([
      "ap",
    ]));
  it("rejects expired subscriptions", () =>
    expect(() =>
      companyModuleSelection(catalog, { ...active, subscription_active: false }),
    ).toThrow());
  it("rejects unmanaged subscriptions", () =>
    expect(() => companyModuleSelection(catalog, { ...active, managed: false })).toThrow());
  it("rejects malformed or duplicate module rows", () =>
    expect(() =>
      companyModuleSelection(
        { ...catalog, modules: [...catalog.modules, catalog.modules[0]!] },
        active,
      ),
    ).toThrow());
});
