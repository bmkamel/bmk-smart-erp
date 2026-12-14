export const setupProfiles = ["express", "professional", "enterprise"] as const;
export type SetupProfile = (typeof setupProfiles)[number];

export const accountingFrameworks = ["ifrs", "us_gaap", "local_gaap", "other"] as const;
export type AccountingFramework = (typeof accountingFrameworks)[number];

export type SetupEntity = {
  code: string;
  name: string;
  country: string;
  currency: string;
  accountingFramework: AccountingFramework;
  frameworkDetails: string;
};

export type SetupDraft = {
  profile: SetupProfile;
  structure: "company" | "branches" | "group";
  industry: "services" | "trade" | "manufacturing" | "other";
  size: "small" | "medium" | "large";
  entities: SetupEntity[];
  accounting: "existing" | "new" | "deferred";
  migration: "none" | "opening" | "history";
  modules: string[];
};

// Planning prerequisites only. This does not define entitlements or activate modules.
const prerequisites = new Map([
  ["consolidation", ["gl"]],
  ["fixed_assets", ["gl"]],
  ["manufacturing", ["inventory"]],
]);

export function assessSetup(
  draft: SetupDraft,
  catalog: { countries: Set<string>; currencies: Set<string>; modules: Set<string> },
) {
  const selected = new Set(draft.modules);
  const missing = draft.modules.flatMap((module) =>
    (prerequisites.get(module) ?? [])
      .filter((dependency) => !selected.has(dependency))
      .map((dependency) => ({ module, dependency, available: catalog.modules.has(dependency) })),
  );
  const placement =
    draft.profile === "express" ? "core" : draft.profile === "professional" ? "staged" : "pilot";
  const ordered = new Set<string>();
  for (const module of draft.modules) {
    for (const dependency of prerequisites.get(module) ?? []) {
      if (selected.has(dependency)) ordered.add(dependency);
    }
    ordered.add(module);
  }
  const accountingConflict = draft.accounting === "deferred" && selected.has("gl");
  const migrationConflict = draft.accounting === "deferred" && draft.migration !== "none";
  const entityCodes = draft.entities
    .map((entity) => entity.code.trim().toLowerCase())
    .filter(Boolean);
  const entityNames = draft.entities
    .map((entity) => entity.name.trim().toLowerCase())
    .filter(Boolean);
  const duplicateEntities =
    new Set(entityCodes).size !== entityCodes.length ||
    new Set(entityNames).size !== entityNames.length;
  const validEntities =
    draft.entities.length > 0 &&
    (draft.structure === "group" || draft.entities.length === 1) &&
    !duplicateEntities &&
    draft.entities.every(
      (entity) =>
        entity.code.trim().length > 0 &&
        entity.name.trim().length > 0 &&
        catalog.countries.has(entity.country) &&
        catalog.currencies.has(entity.currency) &&
        (entity.accountingFramework !== "other" || entity.frameworkDetails.trim().length > 0),
    );
  const valid =
    validEntities &&
    selected.size > 0 &&
    draft.modules.every((module) => catalog.modules.has(module)) &&
    !missing.length &&
    !accountingConflict &&
    !migrationConflict;
  return {
    valid,
    ordered: [...ordered],
    missing,
    duplicateEntities,
    validEntities,
    accountingConflict,
    migrationConflict,
    placement,
  };
}
