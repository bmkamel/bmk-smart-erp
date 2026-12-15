import { describe, expect, test } from "vitest";
import { assessSetup, type SetupDraft, type SetupEntity } from "@/lib/bmk/setupDraft";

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
    profile: "enterprise",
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
