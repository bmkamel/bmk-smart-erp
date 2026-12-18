import { describe, expect, it } from "vitest";
import { AREAS } from "./areas";
import {
  FAMILY_31,
  MODULE_CATALOG,
  MODULE_CODES,
  SETUP_PROFILES,
  applySetupProfile,
  authorizedAreas,
  evaluateAccess,
  type AccessContext,
  type AccessTarget,
} from "./entitlements";

const target: AccessTarget = {
  tenantId: "tenant-1",
  companyId: "company-a",
  branchId: "branch-a",
  module: "gl",
  action: "view",
};

function ctx(overrides: Partial<AccessContext> = {}): AccessContext {
  return {
    today: "2026-12-18",
    subscription: { status: "ACTIVE", startsOn: "2026-01-01", endsOn: "2026-12-31" },
    subscribedModules: [...MODULE_CODES],
    activatedModules: [...MODULE_CODES],
    roleAssignments: [{ permissions: ["view"], scope: { tenantId: "tenant-1" } }],
    ...overrides,
  };
}

describe("module catalog (#301)", () => {
  it("is derived from AREAS with no drift and no invented family-31 code", () => {
    expect(MODULE_CODES).toEqual([
      "ap",
      "ar",
      "education",
      "fixed_assets",
      "gl",
      "inventory",
      "procurement",
      "sales",
      "tax",
      "treasury",
    ]);
    for (const area of AREAS) {
      const entry = MODULE_CATALOG.find((m) => m.code === area.module);
      expect(entry?.areaIds).toContain(area.id);
    }
    expect(MODULE_CATALOG.flatMap((m) => m.areaIds).sort()).toEqual(
      AREAS.map((a) => a.id).sort(),
    );
    expect(FAMILY_31.moduleCode).toBeNull();
    expect(FAMILY_31.ownerConfirmedOn).toBe("2026-12-17");
  });

  it("setup profiles reference only catalog modules", () => {
    for (const profile of SETUP_PROFILES)
      for (const code of profile.modules) expect(MODULE_CODES).toContain(code);
  });
});

describe("AllowedAccess negative tests N1-N8 (#301)", () => {
  it("allows only when every term holds", () => {
    expect(evaluateAccess(ctx(), target)).toEqual({ allowed: true, reasons: [] });
  });

  it("N1: expired subscription denies", () => {
    const decision = evaluateAccess(
      ctx({ subscription: { status: "EXPIRED", startsOn: "2025-01-01", endsOn: "2025-12-31" } }),
      target,
    );
    expect(decision.allowed).toBe(false);
    expect(decision.reasons).toContain("subscription_inactive");
    expect(decision.reasons).toContain("subscription_expired");
  });

  it("N2: module not subscribed denies, unknown module denies", () => {
    expect(
      evaluateAccess(ctx({ subscribedModules: ["tax"] }), target).reasons,
    ).toContain("module_not_subscribed");
    expect(evaluateAccess(ctx(), { ...target, module: "collaboration" }).reasons).toContain(
      "module_unknown",
    );
  });

  it("N3: subscribed but not activated for this company denies only there", () => {
    const decision = evaluateAccess(ctx({ activatedModules: ["tax"] }), target);
    expect(decision.reasons).toEqual(["module_not_activated"]);
    expect(evaluateAccess(ctx(), { ...target, companyId: "company-b" }).allowed).toBe(true);
  });

  it("N4: role scoped to company A cannot act on company B", () => {
    const scoped = ctx({
      roleAssignments: [
        { permissions: ["view"], scope: { tenantId: "tenant-1", companyId: "company-a" } },
      ],
    });
    expect(evaluateAccess(scoped, target).allowed).toBe(true);
    expect(evaluateAccess(scoped, { ...target, companyId: "company-b" }).reasons).toEqual([
      "scope_mismatch",
    ]);
  });

  it("N5: role scoped to branch A cannot act on branch B; missing permission is role_denied", () => {
    const scoped = ctx({
      roleAssignments: [
        {
          permissions: ["create_journal"],
          scope: { tenantId: "tenant-1", companyId: "company-a", branchId: "branch-a" },
        },
      ],
    });
    const create = { ...target, action: "create_journal" };
    expect(evaluateAccess(scoped, create).allowed).toBe(true);
    expect(evaluateAccess(scoped, { ...create, branchId: "branch-b" }).reasons).toEqual([
      "scope_mismatch",
    ]);
    expect(evaluateAccess(scoped, target).reasons).toEqual(["role_denied"]);
  });

  it("N6: foreign tenant never matches scope, even with wildcard permission", () => {
    const foreign = ctx({
      roleAssignments: [{ permissions: ["*"], scope: { tenantId: "tenant-2" } }],
    });
    expect(evaluateAccess(foreign, target).reasons).toEqual(["scope_mismatch"]);
  });

  it("N7: trial past ends_on denies as trial_expired; renewal restores", () => {
    const trial = { status: "TRIAL", startsOn: "2026-12-01", endsOn: "2026-12-14", trial: true };
    expect(evaluateAccess(ctx({ subscription: trial }), target).reasons).toEqual([
      "trial_expired",
    ]);
    const renewed = { status: "ACTIVE", startsOn: "2026-12-15", endsOn: "2027-12-14" };
    expect(evaluateAccess(ctx({ subscription: renewed }), target).allowed).toBe(true);
    expect(evaluateAccess(ctx({ subscription: null }), target).reasons).toEqual([
      "subscription_missing",
    ]);
  });

  it("N8: setup profile preserves an explicitly disabled module (PLT-008)", () => {
    const result = applySetupProfile("core_finance", [...MODULE_CODES], { tax: false });
    expect(result.activations.tax).toBe(false);
    expect(result.preservedDisabled).toEqual(["tax"]);
    expect(result.activations.gl).toBe(true);
  });
});

describe("setup profiles vs pricing tiers", () => {
  it("a profile activates only subscribed modules and reports the rest", () => {
    const result = applySetupProfile("trading", ["gl", "tax", "sales"]);
    expect(result.activations.gl).toBe(true);
    expect(result.activations.sales).toBe(true);
    expect(result.activations.inventory).toBe(false);
    expect(result.skippedNotSubscribed).toEqual([
      "treasury",
      "ar",
      "ap",
      "procurement",
      "inventory",
    ]);
  });

  it("rejects an unknown profile instead of guessing", () => {
    expect(() => applySetupProfile("platinum", [...MODULE_CODES])).toThrow(
      /unknown setup profile/,
    );
  });

  it("authorizedAreas offers only areas passing the full rule", () => {
    const areas = authorizedAreas(ctx({ activatedModules: ["gl", "tax"] }), {
      tenantId: "tenant-1",
      companyId: "company-a",
      branchId: "branch-a",
    });
    expect(areas.map((a) => a.id)).toContain("chart");
    expect(areas.map((a) => a.id)).toContain("tax");
    expect(areas.map((a) => a.id)).not.toContain("inventory");
    expect(authorizedAreas(ctx({ subscription: null }), target)).toEqual([]);
  });
});
