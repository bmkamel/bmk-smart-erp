export const setupProfiles = ["express", "professional", "enterprise"] as const;
export type SetupProfile = (typeof setupProfiles)[number];

export type SetupDraft = {
  profile: SetupProfile;
  structure: "company" | "branches" | "group";
  industry: "services" | "trade" | "manufacturing" | "other";
  size: "small" | "medium" | "large";
  country: string;
  currency: string;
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
  const valid =
    catalog.countries.has(draft.country) &&
    catalog.currencies.has(draft.currency) &&
    selected.size > 0 &&
    draft.modules.every((module) => catalog.modules.has(module)) &&
    !missing.length &&
    !accountingConflict &&
    !migrationConflict;
  return {
    valid,
    ordered: [...ordered],
    missing,
    accountingConflict,
    migrationConflict,
    placement,
  };
}
