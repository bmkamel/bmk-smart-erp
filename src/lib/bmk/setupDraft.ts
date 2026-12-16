export const setupProfiles = ["express", "professional", "enterprise"] as const;
export type SetupProfile = (typeof setupProfiles)[number];

export const accountingFrameworks = ["ifrs", "us_gaap", "local_gaap", "other"] as const;
export type AccountingFramework = (typeof accountingFrameworks)[number];

export type SetupEntity = {
  code: string;
  name: string;
  parentCode: string;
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

type SetupCatalog = {
  countries: Set<string>;
  currencies: Set<string>;
  modules: Set<string>;
  /** Optional complete dependency graph supplied by the central module catalog. */
  moduleDependencies?: ReadonlyMap<string, readonly string[]>;
};

function resolveModulePlan(
  selectedModules: string[],
  catalog: SetupCatalog,
): {
  ordered: string[];
  missing: Array<{ module: string; dependency: string; available: boolean }>;
  cycle: boolean;
  duplicateModules: boolean;
  dependencyMetadataComplete: boolean;
} {
  const selected = new Set(selectedModules);
  const duplicateModules = selected.size !== selectedModules.length;
  const dependencyMetadataComplete = Boolean(
    catalog.moduleDependencies &&
    [...catalog.modules].every((code) => catalog.moduleDependencies?.has(code)),
  );
  const dependenciesFor = (code: string) =>
    catalog.moduleDependencies?.get(code) ?? prerequisites.get(code) ?? [];
  const missingByKey = new Map<
    string,
    { module: string; dependency: string; available: boolean }
  >();
  const graph = new Map<string, string[]>();
  const nodes: string[] = [];
  const discovered = new Set<string>();
  const pending = [...selected];

  for (let cursor = 0; cursor < pending.length; cursor += 1) {
    const module = pending[cursor]!;
    if (discovered.has(module)) continue;
    discovered.add(module);
    nodes.push(module);
    const dependencies = [...new Set(dependenciesFor(module))];
    graph.set(module, dependencies);
    for (const dependency of dependencies) {
      if (!selected.has(dependency)) {
        const key = `${module}\u0000${dependency}`;
        missingByKey.set(key, {
          module,
          dependency,
          available: catalog.modules.has(dependency),
        });
      }
      if (catalog.modules.has(dependency) && !discovered.has(dependency)) {
        pending.push(dependency);
      }
    }
  }

  // Kahn's algorithm over the selected modules and their active prerequisite closure.
  const indegree = new Map(nodes.map((code) => [code, 0]));
  const dependents = new Map<string, string[]>();
  for (const [module, dependencies] of graph) {
    for (const dependency of dependencies) {
      if (!indegree.has(dependency)) continue;
      indegree.set(module, indegree.get(module)! + 1);
      const children = dependents.get(dependency) ?? [];
      children.push(module);
      dependents.set(dependency, children);
    }
  }
  const ready = nodes.filter((code) => indegree.get(code) === 0);
  const sorted: string[] = [];
  for (let cursor = 0; cursor < ready.length; cursor += 1) {
    const module = ready[cursor]!;
    sorted.push(module);
    for (const dependent of dependents.get(module) ?? []) {
      const remaining = indegree.get(dependent)! - 1;
      indegree.set(dependent, remaining);
      if (remaining === 0) ready.push(dependent);
    }
  }
  const cycle = sorted.length !== nodes.length;
  const selectedOrder = sorted.filter((code) => selected.has(code));
  for (const code of selectedModules) {
    if (!selectedOrder.includes(code)) selectedOrder.push(code);
  }

  return {
    ordered: selectedOrder,
    missing: [...missingByKey.values()],
    cycle,
    duplicateModules,
    dependencyMetadataComplete,
  };
}

export function assessSetup(draft: SetupDraft, catalog: SetupCatalog) {
  const selected = new Set(draft.modules);
  const modulePlan = resolveModulePlan(draft.modules, catalog);
  const placement =
    draft.profile === "express" ? "core" : draft.profile === "professional" ? "staged" : "pilot";
  const profileConflict =
    draft.profile === "express"
      ? draft.structure !== "company" || draft.entities.length !== 1
      : draft.profile === "professional"
        ? draft.structure === "group" || draft.entities.length !== 1
        : draft.structure !== "group" || draft.entities.length < 2;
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
  const entityByCode = new Map(
    draft.entities
      .filter((entity) => entity.code.trim())
      .map((entity) => [entity.code.trim().toLowerCase(), entity] as const),
  );
  const hasValidParents = draft.entities.every((entity) => {
    const code = entity.code.trim().toLowerCase();
    const parentCode = entity.parentCode.trim().toLowerCase();
    return !parentCode || (parentCode !== code && entityByCode.has(parentCode));
  });
  const roots = draft.entities.filter((entity) => !entity.parentCode.trim());
  const childrenByParent = new Map<string, SetupEntity[]>();
  for (const entity of draft.entities) {
    const parentCode = entity.parentCode.trim().toLowerCase();
    if (!parentCode) continue;
    const children = childrenByParent.get(parentCode) ?? [];
    children.push(entity);
    childrenByParent.set(parentCode, children);
  }
  const orderedEntities: Array<{ entity: SetupEntity; depth: number }> = [];
  const visited = new Set<string>();
  let validHierarchy = draft.entities.length === 1 && !draft.entities[0]?.parentCode.trim();
  if (draft.structure === "group") {
    validHierarchy = roots.length === 1 && hasValidParents;
    if (validHierarchy) {
      const pending: Array<{ entity: SetupEntity; depth: number }> = [
        { entity: roots[0]!, depth: 0 },
      ];
      while (pending.length > 0) {
        const current = pending.pop()!;
        const code = current.entity.code.trim().toLowerCase();
        if (!code || visited.has(code)) {
          validHierarchy = false;
          break;
        }
        visited.add(code);
        orderedEntities.push(current);
        const children = childrenByParent.get(code) ?? [];
        for (let index = children.length - 1; index >= 0; index -= 1) {
          pending.push({ entity: children[index]!, depth: current.depth + 1 });
        }
      }
      validHierarchy = validHierarchy && visited.size === draft.entities.length;
    }
  }
  if (draft.structure !== "group" && draft.entities.length === 1) {
    orderedEntities.push({ entity: draft.entities[0]!, depth: 0 });
  }
  const validEntityFields =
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
  const validEntities = validEntityFields && validHierarchy;
  const valid =
    !profileConflict &&
    validEntities &&
    selected.size > 0 &&
    draft.modules.every((module) => catalog.modules.has(module)) &&
    !modulePlan.duplicateModules &&
    !modulePlan.missing.length &&
    !modulePlan.cycle &&
    !accountingConflict &&
    !migrationConflict;
  return {
    valid,
    ordered: modulePlan.ordered,
    missing: modulePlan.missing,
    dependencyCycle: modulePlan.cycle,
    duplicateModules: modulePlan.duplicateModules,
    dependencyMetadataComplete: modulePlan.dependencyMetadataComplete,
    duplicateEntities,
    validEntityFields,
    validEntities,
    validHierarchy,
    profileConflict,
    orderedEntities,
    accountingConflict,
    migrationConflict,
    placement,
  };
}
