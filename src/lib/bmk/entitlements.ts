import { AREAS, type Area } from "./areas";

/**
 * Executable module & entitlement catalog (#301).
 *
 * Normative rule (docs/contracts/module-catalog/MODULE_CATALOG_AR_EN.md):
 *   AllowedAccess = ActiveSubscription AND ModuleSubscribed
 *     AND ModuleActivated(company) AND RolePermits(action)
 *     AND ScopeMatches(tenant/company/branch)
 * Any false term denies (fail-closed); every failing term is reported so the
 * UI can explain a denial without leaking foreign-tenant data.
 *
 * This is a pure, presentation-side mirror for explanation and tests. The
 * server (bmk_my_entitlements, require_module, RLS) remains the authority;
 * a client-side allow never grants access by itself.
 */

export type ModuleCatalogEntry = {
  code: string;
  areaIds: string[];
  sections: Area["section"][];
};

/** Derived from AREAS so the catalog can never drift from the screens. */
export const MODULE_CATALOG: ModuleCatalogEntry[] = (() => {
  const byCode = new Map<string, ModuleCatalogEntry>();
  for (const area of AREAS) {
    const entry = byCode.get(area.module) ?? { code: area.module, areaIds: [], sections: [] };
    entry.areaIds.push(area.id);
    if (!entry.sections.includes(area.section)) entry.sections.push(area.section);
    byCode.set(area.module, entry);
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
})();

export const MODULE_CODES: readonly string[] = MODULE_CATALOG.map((m) => m.code);

/**
 * Family 31 is owner-confirmed (2026-12-17, DEC-V2-186/187) but has no
 * module code, area, RPC or entitlement row yet. None is invented here;
 * adding it requires a module seed plus the negative tests in #301.
 */
export const FAMILY_31 = {
  family: 31,
  en: "Enterprise Collaboration & Communications",
  ar: "التعاون والاتصالات المؤسسية",
  ownerConfirmedOn: "2026-12-17",
  moduleCode: null,
  status: "no_module_yet",
} as const;

export type Subscription = {
  status: string; // e.g. ACTIVE, TRIAL, EXPIRED, CANCELLED, SUSPENDED
  startsOn: string; // ISO date yyyy-mm-dd
  endsOn: string; // ISO date yyyy-mm-dd, inclusive
  trial?: boolean;
};

export type RoleAssignment = {
  /** Action names, or "*" for every action. */
  permissions: readonly string[];
  scope: {
    tenantId: string;
    /** Absent = every company in the tenant. */
    companyId?: string;
    /** Absent = every branch of the scoped company. */
    branchId?: string;
  };
};

export type AccessTarget = {
  tenantId: string;
  companyId: string;
  branchId?: string;
  module: string;
  action: string;
};

export type AccessContext = {
  /** ISO date yyyy-mm-dd the decision is evaluated on. */
  today: string;
  subscription: Subscription | null;
  /** Module codes in tenant_module_subscriptions with enabled=true. */
  subscribedModules: readonly string[];
  /** Module codes activated for the target company. */
  activatedModules: readonly string[];
  roleAssignments: readonly RoleAssignment[];
};

export type DenyReason =
  | "subscription_missing"
  | "subscription_inactive"
  | "subscription_not_started"
  | "subscription_expired"
  | "trial_expired"
  | "module_unknown"
  | "module_not_subscribed"
  | "module_not_activated"
  | "role_denied"
  | "scope_mismatch";

export type AccessDecision = { allowed: boolean; reasons: DenyReason[] };

const ACTIVE_STATUSES = new Set(["ACTIVE", "TRIAL"]);

function subscriptionReasons(ctx: AccessContext): DenyReason[] {
  const sub = ctx.subscription;
  if (!sub) return ["subscription_missing"];
  const reasons: DenyReason[] = [];
  if (!ACTIVE_STATUSES.has(sub.status)) reasons.push("subscription_inactive");
  if (ctx.today < sub.startsOn) reasons.push("subscription_not_started");
  if (ctx.today > sub.endsOn)
    reasons.push(sub.trial || sub.status === "TRIAL" ? "trial_expired" : "subscription_expired");
  return reasons;
}

function scopeCovers(assignment: RoleAssignment, target: AccessTarget): boolean {
  const { scope } = assignment;
  if (scope.tenantId !== target.tenantId) return false;
  if (scope.companyId !== undefined && scope.companyId !== target.companyId) return false;
  if (scope.branchId !== undefined && scope.branchId !== target.branchId) return false;
  return true;
}

export function evaluateAccess(ctx: AccessContext, target: AccessTarget): AccessDecision {
  const reasons = subscriptionReasons(ctx);
  if (!MODULE_CODES.includes(target.module)) reasons.push("module_unknown");
  if (!ctx.subscribedModules.includes(target.module)) reasons.push("module_not_subscribed");
  if (!ctx.activatedModules.includes(target.module)) reasons.push("module_not_activated");

  const permitting = ctx.roleAssignments.filter(
    (a) => a.permissions.includes("*") || a.permissions.includes(target.action),
  );
  if (permitting.length === 0) reasons.push("role_denied");
  else if (!permitting.some((a) => scopeCovers(a, target))) reasons.push("scope_mismatch");

  return { allowed: reasons.length === 0, reasons };
}

/** Areas the user may open for one company/branch, per the rule above. */
export function authorizedAreas(
  ctx: AccessContext,
  target: Omit<AccessTarget, "module" | "action">,
  action = "view",
): Area[] {
  return AREAS.filter(
    (area) => evaluateAccess(ctx, { ...target, module: area.module, action }).allowed,
  );
}

/**
 * Setup profiles are distinct from pricing tiers: a profile only proposes
 * which already-subscribed modules a new company starts with. It can never
 * activate a module the tenant has not subscribed to, and it never
 * re-enables a module the company explicitly disabled (PLT-008).
 */
export type SetupProfile = {
  id: string;
  en: string;
  ar: string;
  modules: readonly string[];
};

export const SETUP_PROFILES: SetupProfile[] = [
  {
    id: "core_finance",
    en: "Core finance",
    ar: "المالية الأساسية",
    modules: ["gl", "tax", "treasury", "ar", "ap"],
  },
  {
    id: "trading",
    en: "Trading & inventory",
    ar: "التجارة والمخزون",
    modules: ["gl", "tax", "treasury", "ar", "ap", "procurement", "sales", "inventory"],
  },
  {
    id: "education",
    en: "Education",
    ar: "التعليم",
    modules: ["gl", "tax", "treasury", "ar", "ap", "education"],
  },
  {
    id: "enterprise",
    en: "Enterprise (all catalog modules)",
    ar: "المؤسسات (كل وحدات الكتالوج)",
    modules: MODULE_CODES,
  },
];

export type SetupProfileResult = {
  /** module code -> activated, for every catalog module. */
  activations: Record<string, boolean>;
  /** Profile modules skipped because the tenant has not subscribed to them. */
  skippedNotSubscribed: string[];
  /** Profile modules kept off because the company explicitly disabled them. */
  preservedDisabled: string[];
};

export function applySetupProfile(
  profileId: string,
  subscribedModules: readonly string[],
  currentActivations: Readonly<Record<string, boolean>> = {},
): SetupProfileResult {
  const profile = SETUP_PROFILES.find((p) => p.id === profileId);
  if (!profile) throw new Error(`unknown setup profile: ${profileId}`);

  const activations: Record<string, boolean> = {};
  for (const code of MODULE_CODES) activations[code] = currentActivations[code] === true;

  const skippedNotSubscribed: string[] = [];
  const preservedDisabled: string[] = [];
  for (const code of profile.modules) {
    if (!subscribedModules.includes(code)) {
      skippedNotSubscribed.push(code);
      activations[code] = false;
    } else if (currentActivations[code] === false) {
      preservedDisabled.push(code);
      activations[code] = false;
    } else {
      activations[code] = true;
    }
  }
  return { activations, skippedNotSubscribed, preservedDisabled };
}
