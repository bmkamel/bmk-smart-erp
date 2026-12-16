import { describe, expect, test } from "vitest";
import { assessSetup, type SetupDraft, type SetupEntity } from "@/lib/bmk/setupDraft";
import { parseTrialSignupReferenceLists } from "@/lib/bmk/trialSignup";

const catalog = {
  countries: new Set(["AE", "US"]),
  currencies: new Set(["AED", "USD"]),
  modules: new Set(["gl", "inventory", "consolidation"]),
};

function entity(code: string, parentCode = ""): SetupEntity {
  return {
    code,
    name: `Legal entity ${code}`,
    parentCode,
    country: "AE",
    currency: "AED",
    accountingFramework: "ifrs",
    frameworkDetails: "",
  };
}

function draft(entities: SetupEntity[], structure: SetupDraft["structure"] = "group"): SetupDraft {
  return {
    profile: structure === "group" ? "enterprise" : "express",
    structure,
    industry: "services",
    size: "medium",
    entities,
    accounting: "existing",
    migration: "none",
    modules: ["gl"],
  };
}

describe("assessSetup legal entity hierarchy", () => {
  test("accepts one connected tree and orders the approval preview parent-first", () => {
    const result = assessSetup(
      draft([
        entity("AE01"),
        entity("AE03", "AE02"),
        entity("AE02", "AE01"),
        entity("AE04", "AE01"),
      ]),
      catalog,
    );

    expect(result.valid).toBe(true);
    expect(result.validHierarchy).toBe(true);
    expect(result.orderedEntities.map(({ entity: row, depth }) => [row.code, depth])).toEqual([
      ["AE01", 0],
      ["AE02", 1],
      ["AE03", 2],
      ["AE04", 1],
    ]);
  });

  test.each([
    ["orphan parent", [entity("AE01"), entity("AE02", "missing")]],
    ["multiple roots", [entity("AE01"), entity("AE02")]],
    ["cycle", [entity("AE01", "AE02"), entity("AE02", "AE01")]],
    ["self parent", [entity("AE01", "AE01")]],
  ])("rejects %s without treating the plan as valid", (_case, entities) => {
    const result = assessSetup(draft(entities), catalog);

    expect(result.validHierarchy).toBe(false);
    expect(result.validEntities).toBe(false);
    expect(result.valid).toBe(false);
  });

  test("rejects duplicate codes regardless of letter case", () => {
    const result = assessSetup(draft([entity("AE01"), entity("ae01", "AE01")]), catalog);

    expect(result.duplicateEntities).toBe(true);
    expect(result.valid).toBe(false);
  });

  test("requires country, currency, and framework details for each legal entity", () => {
    const invalidCountry = { ...entity("AE01"), country: "XX" };
    const invalidCurrency = { ...entity("AE01"), currency: "XXX" };
    const unspecifiedFramework = {
      ...entity("AE01"),
      accountingFramework: "other" as const,
      frameworkDetails: "  ",
    };

    for (const invalidEntity of [invalidCountry, invalidCurrency, unspecifiedFramework]) {
      const result = assessSetup(draft([invalidEntity]), catalog);
      expect(result.validEntityFields).toBe(false);
      expect(result.valid).toBe(false);
    }
  });

  test("keeps a single-company plan flat and rejects multiple entities outside a group", () => {
    const oneCompany = assessSetup(draft([entity("AE01")], "company"), catalog);
    const twoCompanies = assessSetup(
      draft([entity("AE01"), entity("AE02", "AE01")], "company"),
      catalog,
    );

    expect(oneCompany.valid).toBe(true);
    expect(oneCompany.orderedEntities.map(({ depth }) => depth)).toEqual([0]);
    expect(twoCompanies.validHierarchy).toBe(false);
    expect(twoCompanies.valid).toBe(false);
  });

  test("validates deep groups iteratively without recursive stack growth", () => {
    const entities = Array.from({ length: 5_000 }, (_, index) =>
      entity(`AE${index}`, index === 0 ? "" : `AE${index - 1}`),
    );

    const result = assessSetup(draft(entities), catalog);

    expect(result.valid).toBe(true);
    expect(result.orderedEntities).toHaveLength(5_000);
    expect(result.orderedEntities.at(-1)?.depth).toBe(4_999);
  });
});

describe("assessSetup catalog dependency graph", () => {
  const completeDependencies = new Map([
    ["gl", []],
    ["inventory", ["gl"]],
    ["consolidation", ["inventory"]],
  ]);

  test("uses complete catalog relationships for transitive dependency-first order", () => {
    const result = assessSetup(
      { ...draft([entity("AE01")], "company"), modules: ["consolidation", "inventory", "gl"] },
      { ...catalog, moduleDependencies: completeDependencies },
    );

    expect(result.dependencyMetadataComplete).toBe(true);
    expect(result.missing).toEqual([]);
    expect(result.ordered).toEqual(["gl", "inventory", "consolidation"]);
    expect(result.valid).toBe(true);
  });

  test("reports transitive prerequisites that are available but not selected", () => {
    const result = assessSetup(
      { ...draft([entity("AE01")], "company"), modules: ["inventory"] },
      { ...catalog, moduleDependencies: completeDependencies },
    );

    expect(result.missing).toEqual([{ module: "inventory", dependency: "gl", available: true }]);
    expect(result.valid).toBe(false);
  });

  test("fails closed for unavailable prerequisites and dependency cycles", () => {
    const unavailable = assessSetup(
      { ...draft([entity("AE01")], "company"), modules: ["inventory"] },
      {
        ...catalog,
        moduleDependencies: new Map([
          ["gl", []],
          ["inventory", ["warehouse"]],
          ["consolidation", []],
        ]),
      },
    );
    expect(unavailable.missing).toEqual([
      { module: "inventory", dependency: "warehouse", available: false },
    ]);
    expect(unavailable.valid).toBe(false);

    const cycle = assessSetup(
      { ...draft([entity("AE01")], "company"), modules: ["inventory"] },
      {
        ...catalog,
        moduleDependencies: new Map([
          ["gl", []],
          ["inventory", ["consolidation"]],
          ["consolidation", ["inventory"]],
        ]),
      },
    );
    expect(cycle.dependencyCycle).toBe(true);
    expect(cycle.valid).toBe(false);
  });

  test("rejects duplicate selected module codes", () => {
    const result = assessSetup(
      { ...draft([entity("AE01")], "company"), modules: ["gl", "gl"] },
      catalog,
    );

    expect(result.duplicateModules).toBe(true);
    expect(result.valid).toBe(false);
  });
});

describe("trial signup catalog dependency metadata", () => {
  const base = {
    countries: [{ code: "AE", name_en: "UAE", name_ar: null, default_currency: "AED" }],
    currencies: [{ code: "AED", decimals: 2, name_en: "Dirham", name_ar: null }],
  };

  test("keeps optional catalog dependencies without requiring them from the current RPC", () => {
    expect(
      parseTrialSignupReferenceLists({
        ...base,
        modules: [{ code: "gl", name: "General Ledger" }],
      }).modules[0]?.dependencies,
    ).toBeUndefined();
    expect(
      parseTrialSignupReferenceLists({
        ...base,
        modules: [{ code: "sales", name: "Sales", dependencies: ["inventory"] }],
      }).modules[0]?.dependencies,
    ).toEqual(["inventory"]);
  });

  test("rejects malformed or duplicate dependency codes from an API response", () => {
    expect(() =>
      parseTrialSignupReferenceLists({
        ...base,
        modules: [{ code: "sales", name: "Sales", dependencies: ["bad-code"] }],
      }),
    ).toThrow();
    expect(() =>
      parseTrialSignupReferenceLists({
        ...base,
        modules: [{ code: "sales", name: "Sales", dependencies: ["inventory", "inventory"] }],
      }),
    ).toThrow();
  });
});

describe("assessSetup profile structure requirements", () => {
  test("Express accepts only one company", () => {
    const valid = assessSetup(
      { ...draft([entity("AE01")], "company"), profile: "express" },
      catalog,
    );
    expect(valid.profileConflict).toBe(false);
    expect(valid.valid).toBe(true);

    for (const structure of ["branches", "group"] as const) {
      const invalid = assessSetup(
        { ...draft([entity("AE01")], structure), profile: "express" },
        catalog,
      );
      expect(invalid.profileConflict).toBe(true);
      expect(invalid.valid).toBe(false);
    }
  });

  test("Professional accepts company or branches but not a legal-entity group", () => {
    for (const structure of ["company", "branches"] as const) {
      const valid = assessSetup(
        { ...draft([entity("AE01")], structure), profile: "professional" },
        catalog,
      );
      expect(valid.profileConflict).toBe(false);
      expect(valid.valid).toBe(true);
    }

    const invalid = assessSetup(
      {
        ...draft([entity("AE01"), entity("AE02", "AE01")], "group"),
        profile: "professional",
      },
      catalog,
    );
    expect(invalid.profileConflict).toBe(true);
    expect(invalid.valid).toBe(false);
  });

  test("Enterprise requires a group with at least two legal entities", () => {
    const valid = assessSetup(
      {
        ...draft([entity("AE01"), entity("AE02", "AE01")], "group"),
        profile: "enterprise",
      },
      catalog,
    );
    expect(valid.profileConflict).toBe(false);
    expect(valid.valid).toBe(true);

    for (const structure of ["company", "branches"] as const) {
      const invalid = assessSetup(
        { ...draft([entity("AE01")], structure), profile: "enterprise" },
        catalog,
      );
      expect(invalid.profileConflict).toBe(true);
      expect(invalid.valid).toBe(false);
    }

    const oneEntityGroup = assessSetup(
      { ...draft([entity("AE01")], "group"), profile: "enterprise" },
      catalog,
    );
    expect(oneEntityGroup.profileConflict).toBe(true);
    expect(oneEntityGroup.valid).toBe(false);
  });
});
