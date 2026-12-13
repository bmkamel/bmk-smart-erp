export type ModuleCatalog = {
  is_trial: boolean;
  modules: { code: string; name: string; category: string; enabled: boolean }[];
};
export type CompanyEntitlements = {
  managed: boolean;
  subscription_active: boolean;
  enabled_modules: string[];
};

export function companyModuleSelection(
  catalog: ModuleCatalog,
  entitlements: CompanyEntitlements,
): string[] {
  if (
    !catalog ||
    !Array.isArray(catalog.modules) ||
    !entitlements ||
    entitlements.managed !== true ||
    entitlements.subscription_active !== true ||
    !Array.isArray(entitlements.enabled_modules) ||
    !entitlements.enabled_modules.every((code) => typeof code === "string") ||
    !catalog.modules.every(
      (m) =>
        m &&
        typeof m.code === "string" &&
        typeof m.name === "string" &&
        typeof m.category === "string" &&
        typeof m.enabled === "boolean",
    ) ||
    new Set(catalog.modules.map((m) => m.code)).size !== catalog.modules.length
  ) {
    throw new Error("Company module activation is unavailable");
  }
  const actual = new Set(entitlements.enabled_modules);
  return catalog.modules.filter((m) => m.enabled && actual.has(m.code)).map((m) => m.code);
}
