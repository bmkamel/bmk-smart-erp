import { useEffect, useRef, useState, type FormEvent } from "react";
import { NexusLogo } from "@/components/erp/NexusLogo";
import {
  beginSessionEpoch,
  commitSessionEpochResult,
  isSessionEpochCurrent,
} from "@/lib/bmk/sessionEpoch";
import { hasPlatformAdminSession } from "@/lib/bmk/platformAdminSession";
import { z } from "zod";
import {
  ArrowRight,
  ChevronDown,
  Eye,
  EyeOff,
  Globe2,
  GraduationCap,
  LayoutDashboard,
  LockKeyhole,
  Mail,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { lovable } from "@/integrations/lovable/index";
import { completeProviderSignIn, type OAuthProvider } from "@/lib/bmk/providerSignIn";
import { supabase } from "@/integrations/supabase/client";
import { ModuleAdmin, ModuleWorkspace } from "@/components/erp/ModuleWorkspace";
import { ProcurementWorkspace } from "@/components/erp/ProcurementWorkspace";
import { SalesWorkspace } from "@/components/erp/SalesWorkspace";
import { visibleAreas } from "@/lib/bmk/areas";
import { NexusLaunchpad } from "@/components/erp/NexusLaunchpad";
import { ConfigurationCenter } from "@/components/erp/ConfigurationCenter";
import { ImplementationCenter } from "@/components/erp/ImplementationCenter";
import { FinancialReports } from "@/components/erp/FinancialReports";
import { workspaceItems } from "@/lib/bmk/workspaceNavigation";
import { decimalText, displayDecimal, invoiceLines } from "@/lib/bmk/decimalText";
import { allocateOldestFirst } from "@/lib/bmk/arapSettlement";

// 0078 governed AR/AP settlement: only after the owner-approved managed
// application + live verification may receipts/payments be submitted
// through the governed maker/checker/poster path. Until then the legacy
// direct posters remain the live behaviour (they are revoked by 0071,
// so this flag must be enabled together with that application).
const arapGovernedSettlementVerified =
  import.meta.env["VITE_BMK_ARAP_GOVERNED_0078_APPLIED"] === "true";
import {
  checkedJournalDate,
  checkedJournalLines,
  nextJournalCursor,
} from "@/lib/bmk/journalControl";
import {
  companyCurrency,
  isFunctionalCurrency,
  requireFunctionalCurrency,
  cashCurrency,
} from "@/lib/bmk/functionalCurrency";
import { ThemePicker } from "@/components/erp/ThemePicker";
import { ContactForm } from "@/components/erp/ContactForm";
import { t } from "@/lib/i18n";
import { BrandPanel } from "@/components/erp/BrandPanel";
import { LoginScenery } from "@/components/erp/LoginScenery";
import { EnterpriseWorkspaceShell } from "@/components/erp/EnterpriseWorkspaceShell";
import { OrganizationAdministrationWorkspace } from "@/components/erp/OrganizationAdministrationWorkspace";
import {
  buildTrialSignupPayload,
  canContinueTrialSignup,
  createTrialSignupSuffix,
  defaultTrialSignupCurrency,
  hasActiveTrialSignupLocation,
  hasTrialSignupName,
  localizedTrialModuleName,
  parseTrialSignupReferenceLists,
  type TrialSignupReferenceLists,
} from "@/lib/bmk/trialSignup";
import {
  PublicSignupGateError,
  requestPublicAccountSignup,
  requestWorkspaceAfterInviteClaim,
} from "@/lib/bmk/sessionBootstrap";
import {
  closeWorkspaceTab,
  initialWorkspaceTabs,
  openWorkspaceTab,
  permittedWorkspaceTabs,
  type WorkspaceTabs,
} from "@/lib/bmk/workspaceTabs";
import { MfaChallengeCard } from "@/components/erp/MfaChallengeCard";
import { mfaClientForToken, tokenAssuranceLevel } from "@/lib/security/mfa-rest";
import {
  aggregateAdminSignal,
  companyAdminProbeScopes,
  decideSignInMfa,
  isAdminMfaEnforced,
  type AdminSignal,
} from "@/lib/security/mfa-signin";

const projectUrl = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const publicKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;
export const managedWorkspaceEnabled = Boolean(
  projectUrl && publicKey?.startsWith("sb_publishable_"),
);

/** Admin MFA enforcement flag; see docs/AI_STATE.md before enabling. */
const adminMfaEnforced = isAdminMfaEnforced(
  import.meta.env["VITE_BMK_ADMIN_MFA_ENFORCED"] as string | undefined,
);

const tokenShape = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
const scopeShape = z.object({
  tenant_id: z.uuid(),
  tenant_name: z.string(),
  group_name: z.string(),
  company_id: z.uuid(),
  company_name: z.string(),
  branch_id: z.uuid(),
  branch_name: z.string(),
});
const sessionShape = z.object({ display_name: z.string(), scopes: z.array(scopeShape) }).nullable();
const workspaceShape = z.object({
  can_create: z.boolean(),
  can_read_ledger: z.boolean(),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  periods: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      starts_on: z.string(),
      ends_on: z.string(),
      is_open: z.boolean(),
    }),
  ),
  entries: z.array(
    z.object({
      id: z.uuid(),
      entry_date: z.string(),
      description: z.string(),
      status: z.string(),
      can_submit: z.boolean(),
      can_approve: z.boolean(),
      can_post: z.boolean(),
      reverses_id: z.uuid().nullable(),
      lines: z.array(
        z.object({
          line_no: z.number(),
          account_code: z.string(),
          account_name: z.string(),
          debit: z.string(),
          credit: z.string(),
        }),
      ),
    }),
  ),
  has_more: z.boolean(),
});

class WorkspaceResponseError extends Error {
  constructor(readonly status: number) {
    super("Workspace request failed");
  }
}

async function request(path: string, body: unknown, token?: string, signal?: AbortSignal) {
  if (!projectUrl || !publicKey?.startsWith("sb_publishable_")) throw new Error("Configuration");
  const origin = new URL(projectUrl);
  if (origin.protocol !== "https:" || origin.username || origin.password)
    throw new Error("Configuration");
  const response = await fetch(new URL(path, origin.origin), {
    method: "POST",
    redirect: "error",
    signal: signal ?? null,
    headers: {
      apikey: publicKey,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new WorkspaceResponseError(response.status);
  return response.status === 204 ? null : ((await response.json()) as unknown);
}

/** Current admin-scoped settings RPC is authoritative; fail closed if inaccessible.
 * Key and abort guard keep currency metadata from leaking across scopes/sessions.
 */
function useFunctionalCurrency(scope: { tenant_id: string; company_id: string }, token: string) {
  const [state, setState] = useState<{
    key: string;
    currency: string | null;
    failed: boolean;
  } | null>(null);
  const [retry, setRetry] = useState(0);
  const key = JSON.stringify([token, scope.tenant_id, scope.company_id, retry]);
  useEffect(() => {
    const controller = new AbortController();
    void request(
      "/rest/v1/rpc/bmk_company_settings_get",
      { t: scope.tenant_id, c: scope.company_id },
      token,
      controller.signal,
    )
      .then((payload) => {
        const currency = companyCurrency(payload, scope.company_id);
        if (!controller.signal.aborted) setState({ key, currency, failed: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ key, currency: null, failed: true });
      });
    return () => controller.abort();
  }, [key, scope.tenant_id, scope.company_id, token]);
  const current = state?.key === key ? state : null;
  return {
    currency: current?.currency ?? null,
    failed: current?.failed ?? false,
    retry: () => setRetry((n) => n + 1),
  };
}

function FunctionalCurrencyNotice({
  state,
  arabic,
}: {
  state: ReturnType<typeof useFunctionalCurrency>;
  arabic: boolean;
}) {
  const label = (en: string, ar: string) => (arabic ? ar : en);
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 rounded-md border bg-card p-3 text-sm"
    >
      {state.currency ? (
        <>
          <bdi dir="ltr" className="font-semibold">
            {state.currency}
          </bdi>{" "}
          {label(
            "Company functional currency. Foreign-currency posting requires verified FX accounting.",
            "العملة الوظيفية للشركة. الترحيل بالعملات الأجنبية يتطلب معالجة صرف محاسبية معتمدة.",
          )}
        </>
      ) : (
        <>
          {state.failed
            ? label(
                "Company currency could not be verified. Financial entry is disabled.",
                "تعذر التحقق من عملة الشركة. الإدخال المالي معطل.",
              )
            : label("Checking company currency…", "جارٍ التحقق من عملة الشركة…")}
          {state.failed && (
            <Button type="button" variant="outline" size="sm" onClick={state.retry}>
              {label("Retry", "إعادة المحاولة")}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

type ActiveSession = {
  token: string;
  expiresAt: number;
  workspace: NonNullable<z.infer<typeof sessionShape>>;
};

export function ManagedWorkspace() {
  const [arabic, setArabic] = useState(false);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const authEpoch = useRef({ current: 0 });
  const [scopeIndex, setScopeIndex] = useState(0);
  const [tabState, setTabState] = useState<{ key: string; tabs: WorkspaceTabs } | null>(null);
  const [error, setError] = useState<
    | "signin"
    | "signup"
    | "signupDisabled"
    | "signupStatus"
    | "expired"
    | "reset"
    | "mfaEnroll"
    | "mfaUnverified"
    | null
  >(null);
  const [pendingMfa, setPendingMfa] = useState<{
    token: string;
    expiresAt: number;
    factorId: string;
    epoch: number;
  } | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaFailed, setMfaFailed] = useState(false);
  const pendingMfaRef = useRef<string | null>(null);
  const mfaClearedTokens = useRef(new Set<string>());
  const activeTokenRef = useRef<string | null>(null);
  const [entitlementState, setEntitlementState] = useState<{
    key: string;
    modules: string[];
    active: boolean;
    managed: boolean;
  } | null>(null);
  const [entitlementErrorKey, setEntitlementErrorKey] = useState<string | null>(null);
  const [entTick, setEntTick] = useState(0);
  const [recovery, setRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [showPassword, setShowPassword] = useState(false);
  const [notice, setNotice] = useState(false);
  const [platformAdminToken, setPlatformAdminToken] = useState<string | null>(null);
  const [platformOpen, setPlatformOpen] = useState(false);
  const [groupAdminScopeKey, setGroupAdminScopeKey] = useState<string | null>(null);
  const [groupAdminOpen, setGroupAdminOpen] = useState(false);
  const activeScope = session?.workspace.scopes[scopeIndex];
  const groupAdminTenant = activeScope?.tenant_id ?? null;
  const groupAdminKey =
    session && activeScope ? JSON.stringify([session.token, activeScope.tenant_id]) : null;
  const entitlementKey =
    session && activeScope
      ? JSON.stringify([
          session.token,
          activeScope.tenant_id,
          activeScope.company_id,
          activeScope.branch_id,
          entTick,
        ])
      : null;
  const currentEntitlement = entitlementState?.key === entitlementKey ? entitlementState : null;
  const isPlatformAdmin = hasPlatformAdminSession(session?.token ?? null, platformAdminToken);
  const subStatus = currentEntitlement;
  const entMods = currentEntitlement?.active ? currentEntitlement.modules : null;
  const navigationItems = workspaceItems(entMods, visibleAreas(entMods));
  const label = (en: string, ar: string) => (arabic ? ar : en);
  const screenScopeKey = JSON.stringify([
    session?.token,
    activeScope?.tenant_id,
    activeScope?.company_id,
    activeScope?.branch_id,
  ]);
  const allowedScreens = navigationItems.map((item) => item.id);
  const tabs =
    tabState?.key === screenScopeKey
      ? permittedWorkspaceTabs(tabState.tabs, allowedScreens)
      : initialWorkspaceTabs();
  function setView(id: string) {
    setPlatformOpen(false);
    setGroupAdminOpen(false);
    setTabState({ key: screenScopeKey, tabs: openWorkspaceTab(tabs, id, allowedScreens) });
  }
  function closeView(id: string) {
    setTabState({ key: screenScopeKey, tabs: closeWorkspaceTab(tabs, id) });
  }

  useEffect(() => {
    document.documentElement.lang = arabic ? "ar" : "en";
    document.documentElement.dir = arabic ? "rtl" : "ltr";
  }, [arabic]);

  // Detect platform-owner tier once per session (best-effort; non-owners get 403).
  useEffect(() => {
    setPlatformAdminToken(null);
    setPlatformOpen(false);
    if (!session) {
      return;
    }
    const sessionToken = session.token;
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_platform_overview", {}, sessionToken, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setPlatformAdminToken(sessionToken);
      })
      .catch(() => {
        if (!controller.signal.aborted) setPlatformAdminToken(null);
      });
    return () => controller.abort();
  }, [session]);

  // Detect group-administration access using the same server authorization boundary as the data.
  // Client state only controls navigation; every write below is re-authorized by its RPC.
  useEffect(() => {
    setGroupAdminScopeKey(null);
    if (!session || !groupAdminTenant || isPlatformAdmin) return;
    const controller = new AbortController();
    void request(
      "/rest/v1/rpc/bmk_group_overview",
      { t: groupAdminTenant },
      session.token,
      controller.signal,
    )
      .then(() => {
        if (!controller.signal.aborted) setGroupAdminScopeKey(groupAdminKey);
      })
      .catch(() => {
        if (!controller.signal.aborted) setGroupAdminScopeKey(null);
      });
    return () => controller.abort();
  }, [session, groupAdminTenant, isPlatformAdmin, groupAdminKey]);

  // Bind results to the exact session and company/branch. Do not reuse stale permissions.
  useEffect(() => {
    if (!session || !activeScope || !entitlementKey) return;
    const controller = new AbortController();
    setEntitlementErrorKey(null);
    setEntitlementState(null);
    void request(
      "/rest/v1/rpc/bmk_my_entitlements",
      { t: activeScope.tenant_id, c: activeScope.company_id },
      session.token,
      controller.signal,
    )
      .then((d) => {
        if (controller.signal.aborted) return;
        const parsed = z
          .object({
            enabled_modules: z.array(z.string()),
            subscription_active: z.boolean(),
            managed: z.boolean(),
          })
          .safeParse(d);
        if (!parsed.success) throw new Error("Invalid entitlement response");
        setEntitlementState({
          key: entitlementKey,
          modules: parsed.data.enabled_modules,
          active: parsed.data.subscription_active,
          managed: parsed.data.managed,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setEntitlementState(null);
          setEntitlementErrorKey(entitlementKey);
        }
      });
    return () => controller.abort();
  }, [session, activeScope, entitlementKey]);

  useEffect(() => {
    if (!session) return;
    const expiry = window.setTimeout(
      () => invalidateSession("expired"),
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(expiry);
  }, [session]);

  function invalidateSession(error: "expired" | null = null) {
    beginSessionEpoch(authEpoch.current);
    setPendingMfa(null);
    pendingMfaRef.current = null;
    setMfaFailed(false);
    activeTokenRef.current = null;
    setSession(null);
    setScopeIndex(0);
    setTabState(null);
    setEntitlementState(null);
    setEntitlementErrorKey(null);
    setError(error);
  }

  async function openSession(token: string, expiresAt: number, epoch: number) {
    await commitSessionEpochResult(
      authEpoch.current,
      epoch,
      async () => sessionShape.parse(await requestWorkspaceAfterInviteClaim(request, token)),
      (workspace) => {
        activeTokenRef.current = token;
        setScopeIndex(0);
        setSession({ token, expiresAt, workspace: workspace ?? { display_name: "", scopes: [] } });
      },
    );
  }

  async function probeAdminSignal(
    token: string,
    scopes: NonNullable<z.infer<typeof sessionShape>>["scopes"],
  ): Promise<AdminSignal> {
    const probe = async (path: string, body: unknown) => {
      try {
        await request(path, body, token);
        return "admin" as const;
      } catch (err) {
        return err instanceof WorkspaceResponseError && (err.status === 401 || err.status === 403)
          ? ("denied" as const)
          : ("error" as const);
      }
    };
    const platform = await probe("/rest/v1/rpc/bmk_platform_overview", {});
    if (platform === "admin") return "admin";
    const tenants = [...new Set(scopes.map((scope) => scope.tenant_id))];
    // bmk_company_settings_get is restricted server-side to platform, group
    // and company admins of that company (can_admin_company, migration
    // 0011), so a success here proves the company_admin tier the overview
    // RPCs cannot see; a definitive denial proves the opposite per company.
    const [group, company] = await Promise.all([
      Promise.all(tenants.map((tenant) => probe("/rest/v1/rpc/bmk_group_overview", { t: tenant }))),
      Promise.all(
        companyAdminProbeScopes(scopes).map((scope) =>
          probe("/rest/v1/rpc/bmk_company_settings_get", {
            t: scope.tenant_id,
            c: scope.company_id,
          }),
        ),
      ),
    ]);
    return aggregateAdminSignal([platform, ...group, ...company]);
  }

  function discardHalfOpenSession(token: string) {
    void request("/auth/v1/logout?scope=local", {}, token).catch(() => undefined);
    void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }

  // MFA gate on the real sign-in path (AI_STATE next-task #3): a verified
  // factor is always challenged below AAL2; enforced platform/group/company
  // admins without a factor are blocked until enrollment. Blocked half-open
  // sessions are signed out so no usable AAL1 token lingers. Returns false
  // when blocked (the error is already shown).
  async function establishSession(
    token: string,
    expiresAt: number,
    epoch: number,
    knownWorkspace?: NonNullable<z.infer<typeof sessionShape>> | null,
  ): Promise<boolean> {
    if (pendingMfaRef.current === token) return true;
    if (
      mfaClearedTokens.current.has(token) &&
      activeTokenRef.current !== null &&
      activeTokenRef.current !== token
    ) {
      // A refresh of the pre-challenge AAL1 token must not replace the
      // AAL2 session the challenge opened.
      return true;
    }
    const open = async (workspace?: NonNullable<z.infer<typeof sessionShape>> | null) => {
      if (workspace !== undefined) {
        if (!isSessionEpochCurrent(authEpoch.current, epoch)) return;
        activeTokenRef.current = token;
        setScopeIndex(0);
        setSession({ token, expiresAt, workspace: workspace ?? { display_name: "", scopes: [] } });
      } else {
        await openSession(token, expiresAt, epoch);
      }
    };
    if (tokenAssuranceLevel(token) === "aal2" || mfaClearedTokens.current.has(token)) {
      await open(knownWorkspace);
      return true;
    }
    let verifiedFactorIds: string[];
    try {
      const factors = await mfaClientForToken(token).listFactors();
      verifiedFactorIds = factors.filter((f) => f.status === "verified").map((f) => f.id);
    } catch {
      if (!isSessionEpochCurrent(authEpoch.current, epoch)) return true;
      discardHalfOpenSession(token);
      setError("mfaUnverified");
      return false;
    }
    if (!isSessionEpochCurrent(authEpoch.current, epoch)) return true;
    let workspace = knownWorkspace;
    let adminSignal: AdminSignal = "unknown";
    if (verifiedFactorIds.length === 0 && adminMfaEnforced) {
      workspace ??= sessionShape.parse(await requestWorkspaceAfterInviteClaim(request, token));
      if (!isSessionEpochCurrent(authEpoch.current, epoch)) return true;
      adminSignal = await probeAdminSignal(token, workspace?.scopes ?? []);
      if (!isSessionEpochCurrent(authEpoch.current, epoch)) return true;
    }
    const decision = decideSignInMfa({
      aal: tokenAssuranceLevel(token),
      verifiedFactorCount: verifiedFactorIds.length,
      adminSignal,
      enforced: adminMfaEnforced,
    });
    if (decision.action === "allow") {
      await open(workspace);
      return true;
    }
    if (decision.action === "challenge") {
      pendingMfaRef.current = token;
      setMfaFailed(false);
      setPendingMfa({ token, expiresAt, factorId: verifiedFactorIds[0] ?? "", epoch });
      return true;
    }
    discardHalfOpenSession(token);
    setError(decision.action === "block_enroll" ? "mfaEnroll" : "mfaUnverified");
    return false;
  }

  async function submitMfaChallenge(code: string) {
    if (!pendingMfa || mfaBusy) return;
    const pending = pendingMfa;
    setMfaBusy(true);
    setMfaFailed(false);
    try {
      const verified = await mfaClientForToken(pending.token).verifyCode(pending.factorId, code);
      if (!verified || tokenAssuranceLevel(verified.accessToken) !== "aal2") {
        throw new Error("MFA verify did not return an AAL2 session");
      }
      if (!isSessionEpochCurrent(authEpoch.current, pending.epoch)) return;
      mfaClearedTokens.current.add(pending.token);
      mfaClearedTokens.current.add(verified.accessToken);
      setPendingMfa(null);
      pendingMfaRef.current = null;
      await openSession(
        verified.accessToken,
        Date.now() + verified.expiresIn * 1000,
        pending.epoch,
      );
    } catch {
      if (isSessionEpochCurrent(authEpoch.current, pending.epoch)) setMfaFailed(true);
    } finally {
      setMfaBusy(false);
    }
  }

  function cancelMfaChallenge() {
    if (pendingMfa) discardHalfOpenSession(pendingMfa.token);
    invalidateSession();
  }

  // Picks up a Google sign-in session (popup in preview, redirect on the published site).
  useEffect(() => {
    const adopt = (s: { access_token: string; expires_at?: number } | null) => {
      if (!s) return;
      const epoch = beginSessionEpoch(authEpoch.current);
      setSession(null);
      setScopeIndex(0);
      setTabState(null);
      setEntitlementState(null);
      setEntitlementErrorKey(null);
      setError(null);
      const expiresAt = s.expires_at ? s.expires_at * 1000 : Date.now() + 3600_000;
      void establishSession(s.access_token, expiresAt, epoch).catch(() => {
        if (isSessionEpochCurrent(authEpoch.current, epoch)) setError("signin");
      });
    };
    const initialEpoch = authEpoch.current.current;
    void supabase.auth.getSession().then(({ data }) => {
      if (isSessionEpochCurrent(authEpoch.current, initialEpoch)) adopt(data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      if (event === "SIGNED_OUT") {
        invalidateSession();
        setRecovery(false);
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") adopt(s);
    });
    return () => data.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function signInWithProvider(provider: OAuthProvider) {
    setError(null);
    const started = await completeProviderSignIn(
      provider,
      window.location.origin,
      (selectedProvider, options) => lovable.auth.signInWithOAuth(selectedProvider, options),
    );
    if (!started) setError("signin");
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError(null);
    setNotice(false);
    if (mode === "forgot") {
      try {
        const redirect = encodeURIComponent(window.location.origin);
        await request(`/auth/v1/recover?redirect_to=${redirect}`, {
          email: String(fields.get("email")).trim(),
        });
        setNotice(true);
        setMode("signin");
      } catch {
        setError("reset");
      } finally {
        form.reset();
        setBusy(false);
      }
      return;
    }
    if (mode === "signup") {
      try {
        await requestPublicAccountSignup(request, {
          email: String(fields.get("email")).trim(),
          password: String(fields.get("password")),
          redirectUri: window.location.origin,
        });
        setNotice(true);
        setMode("signin");
      } catch (signupError) {
        setError(
          signupError instanceof PublicSignupGateError
            ? signupError.reason === "disabled"
              ? "signupDisabled"
              : "signupStatus"
            : "signup",
        );
      } finally {
        form.reset();
        setBusy(false);
      }
      return;
    }
    const epoch = beginSessionEpoch(authEpoch.current);
    try {
      const issued = tokenShape.parse(
        await request("/auth/v1/token?grant_type=password", {
          email: String(fields.get("email")).trim(),
          password: String(fields.get("password")),
        }),
      );
      const expiresAt = Date.now() + issued.expires_in * 1000;
      const workspace = sessionShape.parse(
        await requestWorkspaceAfterInviteClaim(request, issued.access_token),
      );
      await establishSession(issued.access_token, expiresAt, epoch, workspace);
    } catch {
      if (isSessionEpochCurrent(authEpoch.current, epoch)) setError("signin");
    } finally {
      form.reset();
      setShowPassword(false);
      setBusy(false);
    }
  }

  function signOut() {
    if (session)
      void request("/auth/v1/logout?scope=local", {}, session.token).catch(() => undefined);
    void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
    invalidateSession();
  }

  const devNotice = (
    <span className="nexus-dev-notice" title={label("Under development", "قيد التطوير")}>
      <bdi dir="ltr">{t("underDevelopment", "en")}</bdi>
    </span>
  );
  const devNote = (
    <p className="nexus-dev-note">
      <bdi dir="ltr">{t("underDevelopment", "en")}</bdi>
    </p>
  );

  const appHeader = (
    <header className="bmk-header">
      {session ? (
        <h1 className="flex items-center gap-3 text-lg font-semibold" dir="ltr">
          <NexusLogo surface="chrome" alt="Nexus Cloud ERP" className="nexus-header-logo" />
        </h1>
      ) : (
        <label className="nexus-language">
          <Globe2 size={18} aria-hidden="true" />
          <select
            aria-label={label("Language", "اللغة")}
            value={arabic ? "ar" : "en"}
            onChange={(event) => setArabic(event.target.value === "ar")}
          >
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </label>
      )}
      {!session && (
        <p className="nexus-header-slogan">
          {label(
            "Smarter Business · Better Decisions · Greater Growth",
            "أعمال أذكى · قرارات أفضل · نمو أكبر",
          )}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {devNotice}
        <a
          href="https://careersimulation.org"
          target="_blank"
          rel="noopener noreferrer"
          className="nexus-cross-link"
          aria-label={label("Career Simulation Platform", "منصة المحاكاة المهنية")}
          title={label("Open Career Simulation Platform", "فتح منصة المحاكاة المهنية")}
        >
          <GraduationCap aria-hidden="true" />
          <span>{label("Career", "المهنية")}</span>
        </a>
        {session && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setView("home")}
            title={label("Open Command Center", "فتح مركز القيادة")}
          >
            <LayoutDashboard className="size-4" />
            <span>{label("Command Center", "مركز القيادة")}</span>
          </Button>
        )}
        <ThemePicker arabic={arabic} />
        {session && (
          <Button variant="outline" onClick={() => setArabic(!arabic)}>
            {label("العربية", "English")}
          </Button>
        )}
        {session && isPlatformAdmin && (
          <Button
            variant={platformOpen ? "default" : "outline"}
            onClick={() => setPlatformOpen((v) => !v)}
          >
            {platformOpen
              ? label("Back to workspace", "العودة لمساحة العمل")
              : label("Platform console", "لوحة مالك المنصّة")}
          </Button>
        )}
        {session && !isPlatformAdmin && activeScope && groupAdminScopeKey === groupAdminKey && (
          <Button
            variant={groupAdminOpen ? "default" : "outline"}
            onClick={() => {
              setPlatformOpen(false);
              setGroupAdminOpen((current) => !current);
            }}
          >
            {groupAdminOpen
              ? label("Back to company", "العودة إلى الشركة")
              : label("Group administration", "إدارة المجموعة")}
          </Button>
        )}
        {session && (
          <Button variant="outline" onClick={signOut}>
            {label("Sign out", "تسجيل الخروج")}
          </Button>
        )}
      </div>
    </header>
  );
  const scopeControl =
    session && activeScope ? (
      <label className="grid gap-2">
        {label("Company and branch", "الشركة والفرع")}
        <select
          className="w-full rounded-md border bg-card p-2"
          value={scopeIndex}
          onChange={(event) => {
            setScopeIndex(Number(event.target.value));
            setTabState(null);
            setPlatformOpen(false);
            setGroupAdminOpen(false);
          }}
        >
          {session.workspace.scopes.map((scope, index) => (
            <option key={scope.branch_id + scope.company_id + scope.tenant_id} value={index}>
              {[scope.tenant_name, scope.group_name, scope.company_name, scope.branch_name].join(
                " / ",
              )}
            </option>
          ))}
        </select>
      </label>
    ) : (
      <p className="text-sm font-medium">{session?.workspace.display_name || "BMK Nexus"}</p>
    );

  return (
    <EnterpriseWorkspaceShell
      enabled={Boolean(session)}
      arabic={arabic}
      items={navigationItems}
      tabs={tabs}
      onNavigate={setView}
      onClose={closeView}
      header={appHeader}
      scopeControl={scopeControl}
    >
      <main className={session ? "bmk-shell bmk-workspace" : "bmk-shell bmk-access"}>
        {!session && <LoginScenery />}
        {!session && appHeader}
        <div className="bmk-body">
          {!session && <BrandPanel arabic={arabic} />}
          <div className="bmk-content">
            {recovery && (
              <form
                className="bmk-access-card mx-auto grid w-full max-w-md gap-4 rounded-lg border bg-card p-6 sm:p-8"
                onSubmit={(event) => {
                  event.preventDefault();
                  const password = String(new FormData(event.currentTarget).get("password"));
                  void supabase.auth.updateUser({ password }).then(({ error: e }) => {
                    if (e) setError("reset");
                    else {
                      setRecovery(false);
                      setError(null);
                    }
                  });
                }}
              >
                <h2 className="text-xl font-semibold">
                  {label("Set a new password", "تعيين كلمة مرور جديدة")}
                </h2>
                <label>
                  {label("New password", "كلمة المرور الجديدة")}
                  <Input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required
                    dir="ltr"
                  />
                </label>
                {error === "reset" && (
                  <p role="alert">
                    {label("Could not update the password.", "تعذّر تحديث كلمة المرور.")}
                  </p>
                )}
                <Button>{label("Save password", "حفظ كلمة المرور")}</Button>
              </form>
            )}
            {session && subStatus?.managed && !subStatus.active && (
              <p
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"
              >
                {label(
                  "This company's subscription or trial has ended. Records stay read-only until it is renewed.",
                  "انتهى اشتراك هذه الشركة أو فترتها التجريبية. تبقى السجلات للقراءة فقط حتى التجديد.",
                )}
              </p>
            )}
            {session && subStatus?.managed && subStatus.active && (
              <p role="status" className="rounded-md border bg-muted/50 p-3 text-sm">
                {label("Subscription active for this company.", "الاشتراك فعّال لهذه الشركة.")}
              </p>
            )}
            {recovery ? null : pendingMfa ? (
              <MfaChallengeCard
                arabic={arabic}
                busy={mfaBusy}
                failed={mfaFailed}
                onSubmit={(code) => void submitMfaChallenge(code)}
                onCancel={cancelMfaChallenge}
              />
            ) : !session ? (
              <form
                onSubmit={signIn}
                className="bmk-access-card nexus-login-card mx-auto grid w-full gap-4 rounded-lg border bg-card p-6 sm:p-8"
              >
                <h2 className="text-xl font-semibold">
                  {mode === "signup"
                    ? label("Create account", "إنشاء حساب")
                    : mode === "forgot"
                      ? label("Reset password", "إعادة تعيين كلمة المرور")
                      : label("Welcome Back", "مرحبًا بعودتك")}
                </h2>
                <p className="nexus-login-subtitle">
                  {mode === "forgot"
                    ? label(
                        "Enter your email to receive a reset link.",
                        "أدخل بريدك الإلكتروني لاستلام رابط إعادة التعيين.",
                      )
                    : mode === "signup"
                      ? label(
                          "Create your BMK Nexus Cloud ERP account.",
                          "أنشئ حسابك في BMK Nexus Cloud ERP.",
                        )
                      : label(
                          "Sign in to your BMK Nexus Cloud ERP account",
                          "سجّل الدخول إلى حسابك في BMK Nexus Cloud ERP",
                        )}
                </p>
                {devNote}
                {notice && (
                  <p role="status" className="text-sm">
                    {label(
                      "Check your email for the link we sent, then sign in.",
                      "تحقق من بريدك الإلكتروني واتبع الرابط المرسل، ثم سجّل الدخول.",
                    )}
                  </p>
                )}
                <label className="nexus-field">
                  <Mail aria-hidden="true" className="nexus-field-icon" />
                  <span>{label("Email address", "البريد الإلكتروني")}</span>
                  <Input
                    name="email"
                    type="email"
                    autoComplete="username"
                    placeholder="user@company.com"
                    required
                    dir="ltr"
                  />
                </label>
                {mode !== "forgot" && (
                  <div className="nexus-password-field">
                    <label className="nexus-field">
                      <LockKeyhole aria-hidden="true" className="nexus-field-icon" />
                      <span>{label("Password", "كلمة المرور")}</span>
                      <Input
                        name="password"
                        type={showPassword ? "text" : "password"}
                        autoComplete={mode === "signup" ? "new-password" : "current-password"}
                        minLength={mode === "signup" ? 8 : undefined}
                        required
                        dir="ltr"
                      />
                    </label>
                    <Button
                      variant="ghost"
                      size="icon"
                      type="button"
                      className="nexus-password-toggle"
                      aria-label={
                        showPassword
                          ? label("Hide password", "إخفاء كلمة المرور")
                          : label("Show password", "إظهار كلمة المرور")
                      }
                      aria-pressed={showPassword}
                      onClick={() => setShowPassword((value) => !value)}
                    >
                      {showPassword ? (
                        <EyeOff size={19} aria-hidden="true" />
                      ) : (
                        <Eye size={19} aria-hidden="true" />
                      )}
                    </Button>
                  </div>
                )}
                {mode === "signin" && (
                  <div className="nexus-login-options">
                    <Button
                      type="button"
                      variant="link"
                      className="nexus-forgot"
                      onClick={() => {
                        setMode("forgot");
                        setShowPassword(false);
                        setError(null);
                        setNotice(false);
                      }}
                    >
                      {label("Forgot your password?", "نسيت كلمة المرور؟")}
                    </Button>
                  </div>
                )}
                {error && (
                  <p role="alert">
                    {error === "expired"
                      ? label(
                          "Your session expired. Sign in again.",
                          "انتهت الجلسة. سجّل الدخول مجددًا.",
                        )
                      : error === "reset"
                        ? label(
                            "Could not send the reset email.",
                            "تعذّر إرسال رسالة إعادة التعيين.",
                          )
                        : error === "signup"
                          ? label("Could not create the account.", "تعذّر إنشاء الحساب.")
                          : error === "signupDisabled"
                            ? label(
                                "New account registration is currently closed. Existing users can still sign in.",
                                "تسجيل الحسابات الجديدة مغلق حاليًا. يمكن للمستخدمين الحاليين تسجيل الدخول.",
                              )
                            : error === "signupStatus"
                              ? label(
                                  "We could not verify that registration is open, so no account was created. Try again later.",
                                  "تعذّر التحقق من إتاحة التسجيل، لذلك لم يُنشأ أي حساب. حاول لاحقًا.",
                                )
                              : error === "mfaEnroll"
                                ? label(
                                    "Two-factor authentication is required for administrators. Enroll an authenticator app before signing in.",
                                    "المصادقة الثنائية مطلوبة للمسؤولين. سجّل تطبيق مصادقة قبل تسجيل الدخول.",
                                  )
                                : error === "mfaUnverified"
                                  ? label(
                                      "We could not verify your account security, so sign-in was not completed. Try again.",
                                      "تعذّر التحقق من أمان حسابك، لذلك لم يكتمل تسجيل الدخول. حاول مجددًا.",
                                    )
                                  : label("Sign-in was unsuccessful.", "تعذّر تسجيل الدخول.")}
                  </p>
                )}
                <Button variant="gold" className="nexus-signin-button h-11" disabled={busy}>
                  {busy
                    ? label("Please wait…", "يرجى الانتظار…")
                    : mode === "signup"
                      ? label("Create account", "إنشاء حساب")
                      : mode === "forgot"
                        ? label("Send reset link", "إرسال رابط إعادة التعيين")
                        : label("Sign In", "تسجيل الدخول")}
                  {!busy && mode === "signin" && (
                    <ArrowRight aria-hidden="true" className="rtl:-scale-x-100" />
                  )}
                </Button>
                <div className="nexus-social-divider">
                  {label("Or continue with", "أو تابع باستخدام")}
                </div>
                <div className="nexus-social-buttons">
                  <Button
                    type="button"
                    onClick={() => void signInWithProvider("google")}
                    variant="outline"
                    className="nexus-google h-10 gap-2.5 px-3 text-sm font-medium"
                  >
                    <svg
                      aria-hidden="true"
                      width="18"
                      height="18"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                    >
                      <path
                        fill="#4285F4"
                        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                      />
                    </svg>
                    <span dir="ltr">Google</span>
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void signInWithProvider("microsoft")}
                    variant="outline"
                    className="h-10 gap-2.5 px-3 text-sm font-medium"
                  >
                    <svg
                      aria-hidden="true"
                      width="18"
                      height="18"
                      viewBox="0 0 21 21"
                      xmlns="http://www.w3.org/2000/svg"
                    >
                      <rect x="1" y="1" width="9" height="9" fill="#F25022" />
                      <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
                      <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
                      <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
                    </svg>
                    <span dir="ltr">Microsoft</span>
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="link"
                  onClick={() => {
                    setMode(mode === "signin" ? "signup" : "signin");
                    setShowPassword(false);
                    setError(null);
                    setNotice(false);
                  }}
                >
                  {mode !== "signin"
                    ? label("Already have an account? Sign in", "لديك حساب؟ سجّل الدخول")
                    : label("New here? Create an account", "مستخدم جديد؟ أنشئ حسابًا")}
                </Button>
              </form>
            ) : platformOpen && isPlatformAdmin ? (
              <PlatformConsole token={session.token} arabic={arabic} />
            ) : groupAdminOpen && activeScope && groupAdminScopeKey === groupAdminKey ? (
              <OrganizationAdministrationWorkspace
                tenantId={activeScope.tenant_id}
                token={session.token}
                arabic={arabic}
              />
            ) : activeScope ? (
              <>
                {!currentEntitlement && (
                  <div role="status" className="rounded-md border p-3 text-sm">
                    {entitlementErrorKey === entitlementKey ? (
                      <>
                        <p>
                          {label(
                            "Unable to verify company access.",
                            "تعذّر التحقق من صلاحيات الشركة.",
                          )}
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setEntTick((n) => n + 1)}
                        >
                          {label("Retry", "إعادة المحاولة")}
                        </Button>
                      </>
                    ) : (
                      label("Checking company access…", "جارٍ التحقق من صلاحيات الشركة…")
                    )}
                  </div>
                )}
                {tabs.open.map((view) => (
                  <section
                    key={screenScopeKey + view}
                    id={`workspace-panel-${view}`}
                    role="tabpanel"
                    aria-labelledby={`workspace-tab-${view}`}
                    hidden={tabs.active !== view}
                    className="enterprise-screen"
                  >
                    {entMods && view === "home" && (
                      <NexusLaunchpad
                        items={navigationItems}
                        scope={activeScope}
                        arabic={arabic}
                        onNavigate={setView}
                      />
                    )}
                    {entMods && view === "implementation" && tabs.active === view && (
                      <ImplementationCenter
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                        ledgerEnabled={entMods.includes("gl")}
                        onConfiguration={() => setView("configuration")}
                      />
                    )}
                    {entMods && view === "configuration" && (
                      <ConfigurationCenter
                        key={
                          "config" +
                          activeScope.tenant_id +
                          activeScope.company_id +
                          activeScope.branch_id
                        }
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                        onNavigate={setView}
                        destinations={navigationItems.map((x) => x.id)}
                      />
                    )}
                    {entMods?.includes("gl") && view === "financial-reports" && (
                      <FinancialReports
                        key={
                          "reports" +
                          activeScope.tenant_id +
                          activeScope.company_id +
                          activeScope.branch_id
                        }
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                      />
                    )}
                    {entMods && view === "modules" && (
                      <ModuleAdmin
                        key={"mods" + activeScope.tenant_id + activeScope.company_id}
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                        onSaved={() => setEntTick((n) => n + 1)}
                      />
                    )}
                    {entMods &&
                      view !== "home" &&
                      !navigationItems.some((item) => item.id === view) && (
                        <p className="rounded-md border p-3 text-sm">
                          {label(
                            "Choose an available module for this company.",
                            "اختر وحدة متاحة لهذه الشركة.",
                          )}
                        </p>
                      )}
                    {visibleAreas(entMods).map((a) =>
                      "area:" + a.id === view ? (
                        a.id === "procurement" ? (
                          <ProcurementWorkspace
                            key={
                              a.id +
                              activeScope.tenant_id +
                              activeScope.company_id +
                              activeScope.branch_id
                            }
                            scope={activeScope}
                            token={session.token}
                            arabic={arabic}
                          />
                        ) : a.id === "sales" ? (
                          <SalesWorkspace
                            key={
                              a.id +
                              activeScope.tenant_id +
                              activeScope.company_id +
                              activeScope.branch_id
                            }
                            scope={activeScope}
                            token={session.token}
                            arabic={arabic}
                          />
                        ) : (
                          <ModuleWorkspace
                            key={
                              a.id +
                              activeScope.tenant_id +
                              activeScope.company_id +
                              activeScope.branch_id
                            }
                            area={a}
                            scope={activeScope}
                            token={session.token}
                            arabic={arabic}
                            onNavigate={setView}
                          />
                        )
                      ) : null,
                    )}
                    {entMods?.includes("gl") && view === "journal" && (
                      <JournalList
                        key={activeScope.tenant_id + activeScope.company_id + activeScope.branch_id}
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                      />
                    )}
                    {entMods && view === "masterdata" && (
                      <MasterData
                        key={
                          "md" +
                          activeScope.tenant_id +
                          activeScope.company_id +
                          activeScope.branch_id
                        }
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                      />
                    )}
                    {entMods && view === "partners" && (
                      <Partners
                        key={
                          "pt" +
                          activeScope.tenant_id +
                          activeScope.company_id +
                          activeScope.branch_id
                        }
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                      />
                    )}
                    {entMods?.includes("ar") && view === "ar" && (
                      <Receivables
                        key={
                          "ar" +
                          activeScope.tenant_id +
                          activeScope.company_id +
                          activeScope.branch_id
                        }
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                      />
                    )}
                    {entMods?.includes("ap") && view === "ap" && (
                      <Payables
                        key={
                          "ap" +
                          activeScope.tenant_id +
                          activeScope.company_id +
                          activeScope.branch_id
                        }
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                      />
                    )}
                    {entMods?.includes("treasury") && view === "treasury" && (
                      <Treasury
                        key={
                          "tr" +
                          activeScope.tenant_id +
                          activeScope.company_id +
                          activeScope.branch_id
                        }
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                      />
                    )}
                    {entMods?.includes("inventory") && view === "inventory" && (
                      <Inventory
                        key={
                          "iv" +
                          activeScope.tenant_id +
                          activeScope.company_id +
                          activeScope.branch_id
                        }
                        scope={activeScope}
                        token={session.token}
                        arabic={arabic}
                      />
                    )}
                  </section>
                ))}
              </>
            ) : (
              <div className="grid gap-6">
                <TrialSignup
                  token={session.token}
                  arabic={arabic}
                  onDone={(scopes) => {
                    setScopeIndex(0);
                    setSession({ ...session, workspace: { ...session.workspace, scopes } });
                  }}
                />
              </div>
            )}
          </div>
        </div>
        <footer className="bmk-footer">
          {session ? (
            <>
              <span dir="ltr">BMK Nexus</span>
              <span dir="ltr">Cloud ERP</span>
            </>
          ) : (
            <>
              <span>{label("Secure · Reliable · Integrated", "آمن · موثوق · متكامل")}</span>
              <span dir="ltr">
                Powered by <strong>BMK</strong> NEXUS CLOUD ERP
              </span>
            </>
          )}
          <span>
            {label("Contact", "تواصل معنا")}:{" "}
            <a dir="ltr" href="mailto:info@bmknexus.com">
              info@bmknexus.com
            </a>{" "}
            ·{" "}
            <a dir="ltr" href="tel:+971559276944">
              +971 55 927 6944
            </a>
          </span>
          <span>
            <a href="/terms">{label("Terms of Use", "شروط الاستخدام")}</a>
            {" · "}
            <a href="/privacy">{label("Privacy Policy", "سياسة الخصوصية")}</a>
          </span>
          <ContactForm arabic={arabic} />
        </footer>
      </main>
    </EnterpriseWorkspaceShell>
  );
}

function JournalList({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [workspace, setWorkspace] = useState<z.infer<typeof workspaceShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [period, setPeriod] = useState("");
  const [revision, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [pagePending, setPagePending] = useState(false);
  const pageController = useRef<AbortController | null>(null);
  const [failedAction, setFailedAction] = useState(false);
  const [form, setForm] = useState<{ original?: string; requestId: string } | null>(null);
  const [report, setReport] = useState<{ title: string; ledger: boolean; rows: string[][] } | null>(
    null,
  );
  const [reportPending, setReportPending] = useState(false);
  const { tenant_id, company_id, branch_id } = scope;
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request(
      "/rest/v1/rpc/bmk_journal_workspace",
      {
        t: tenant_id,
        c: company_id,
        b: branch_id,
        period: period || null,
        page_size: 30,
      },
      token,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setWorkspace(workspaceShape.parse(data));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            error instanceof WorkspaceResponseError && error.status === 403 ? "denied" : "load",
          );
        }
      });
    return () => {
      controller.abort();
      pageController.current?.abort();
      pageController.current = null;
      setPagePending(false);
    };
  }, [tenant_id, company_id, branch_id, token, period, revision]);

  const context = { t: tenant_id, c: company_id, b: branch_id };

  async function loadOlderEntries() {
    if (!workspace || pagePending) return;
    let cursor: ReturnType<typeof nextJournalCursor>;
    try {
      cursor = nextJournalCursor(workspace.entries, workspace.has_more);
    } catch {
      setFailedAction(true);
      return;
    }
    if (!cursor) return;

    const controller = new AbortController();
    pageController.current?.abort();
    pageController.current = controller;
    setPagePending(true);
    setFailedAction(false);
    try {
      const page = workspaceShape.parse(
        await request(
          "/rest/v1/rpc/bmk_journal_workspace",
          { ...context, period: period || null, ...cursor, page_size: 30 },
          token,
          controller.signal,
        ),
      );
      if (controller.signal.aborted) return;
      setWorkspace((current) => {
        if (!current) return current;
        const seen = new Set(current.entries.map((entry) => entry.id));
        return {
          ...page,
          entries: [...current.entries, ...page.entries.filter((entry) => !seen.has(entry.id))],
        };
      });
    } catch {
      if (!controller.signal.aborted) setFailedAction(true);
    } finally {
      if (pageController.current === controller) {
        pageController.current = null;
        setPagePending(false);
      }
    }
  }

  async function applyJournal(rpc: string, values: Record<string, unknown>) {
    if (pending) return;
    setPending(true);
    setFailedAction(false);
    try {
      await request(`/rest/v1/rpc/${rpc}`, { ...context, ...values }, token);
      setWorkspace(null);
      setForm(null);
      setReport(null);
      refresh((value) => value + 1);
    } catch {
      setFailedAction(true);
    } finally {
      setPending(false);
    }
  }

  async function readReport(kind: "ledger" | "trial") {
    if (!period || reportPending) return;
    setFailedAction(false);
    setReport(null);
    setReportPending(true);
    try {
      const ledger = kind === "ledger";
      const path = ledger ? "bmk_general_ledger" : "bmk_trial_balance";
      const amount = z.union([z.string(), z.number()]).transform(String);
      const data = await request(`/rest/v1/rpc/${path}`, { ...context, period }, token);
      const account = { account_code: z.string(), account_name: z.string() };
      const rows = ledger
        ? z
            .array(z.object({ ...account, entry_date: z.string(), debit: amount, credit: amount }))
            .parse(data)
            .map((line) => [
              line.entry_date,
              line.account_code,
              line.account_name,
              line.debit,
              line.credit,
            ])
        : z
            .array(z.object({ ...account, total_debit: amount, total_credit: amount }))
            .parse(data)
            .map((line) => [
              line.account_code,
              line.account_name,
              line.total_debit,
              line.total_credit,
            ]);
      setReport({
        ledger,
        title: ledger
          ? label("General ledger", "دفتر الأستاذ")
          : label("Trial balance movements", "حركة ميزان المراجعة"),
        rows,
      });
    } catch {
      setFailedAction(true);
    } finally {
      setReportPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label(
              "Journal permissions are required for this branch.",
              "يلزم تعيين صلاحية القيود لهذا الفرع.",
            )
          : label("Journal entries could not be loaded.", "تعذّر تحميل القيود.")}
      </p>
    );

  return (
    <section className="grid gap-4" aria-busy={!workspace}>
      <h2 className="text-xl font-semibold">{label("Journal entries", "القيود المحاسبية")}</h2>
      {workspace && (
        <label className="grid gap-2">
          {label("Fiscal period", "الفترة المالية")}
          <select
            className="rounded-md border bg-card p-2"
            value={period}
            disabled={pending || reportPending || pagePending}
            onChange={(event) => {
              setPeriod(event.target.value);
              setWorkspace(null);
              setReport(null);
            }}
          >
            <option value="">{label("All periods", "كل الفترات")}</option>
            {workspace.periods.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code}
              </option>
            ))}
          </select>
        </label>
      )}
      {failedAction && (
        <p role="alert">
          {label(
            "The request failed. Check the period, access and journal amounts.",
            "تعذّر تنفيذ الطلب. تحقق من الفترة والصلاحيات ومبالغ القيد.",
          )}
        </p>
      )}
      {workspace?.can_create && !form && (
        <Button
          type="button"
          disabled={pending || reportPending || pagePending}
          onClick={() => setForm({ requestId: crypto.randomUUID() })}
        >
          {label("New journal", "قيد جديد")}
        </Button>
      )}
      {workspace && form && (
        <JournalForm
          key={form.requestId}
          workspace={workspace}
          arabic={arabic}
          original={form.original}
          busy={pending}
          onCancel={() => setForm(null)}
          onSave={(values) =>
            void applyJournal(form.original ? "bmk_create_reversal" : "bmk_create_journal", {
              ...values,
              request_id: form.requestId,
            })
          }
        />
      )}
      {workspace?.can_read_ledger && period && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={reportPending || pending || pagePending}
            onClick={() => void readReport("ledger")}
          >
            {label("General ledger", "دفتر الأستاذ")}
          </Button>
          <Button
            variant="outline"
            disabled={reportPending || pending || pagePending}
            onClick={() => void readReport("trial")}
          >
            {label("Trial balance movements", "حركة ميزان المراجعة")}
          </Button>
        </div>
      )}
      {report && (
        <div className="overflow-x-auto">
          <table className="w-full border text-start">
            <caption className="p-2 text-start font-semibold">{report.title}</caption>
            <thead>
              <tr>
                {(report.ledger
                  ? [
                      label("Date", "التاريخ"),
                      label("Code", "الرمز"),
                      label("Account", "الحساب"),
                      label("Debit", "مدين"),
                      label("Credit", "دائن"),
                    ]
                  : [
                      label("Code", "الرمز"),
                      label("Account", "الحساب"),
                      label("Debit", "مدين"),
                      label("Credit", "دائن"),
                    ]
                ).map((heading) => (
                  <th scope="col" className="p-2 text-start" key={heading}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, index) => (
                <tr className="border-t" key={index}>
                  {row.map((cell, column) => (
                    <td key={column} className="p-2">
                      <bdi>{cell}</bdi>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {report.rows.length === 0 && (
            <p>{label("No posted movements.", "لا توجد حركات مرحّلة.")}</p>
          )}
        </div>
      )}
      {workspace?.entries.length === 0 && (
        <p>{label("No entries in this scope.", "لا توجد قيود في هذا النطاق.")}</p>
      )}
      {workspace?.entries.map((entry) => (
        <details key={entry.id} className="rounded-lg border bg-card p-4">
          <summary>
            <bdi>{entry.entry_date}</bdi> · {entry.description} · <bdi>{entry.status}</bdi>
          </summary>
          <ul className="mt-3 grid gap-2">
            {entry.lines.map((line) => (
              <li key={line.line_no}>
                <bdi>{line.account_code}</bdi> {line.account_name} · {label("Debit", "مدين")}{" "}
                <bdi>{line.debit}</bdi>
                {" / "}
                {label("Credit", "دائن")} <bdi>{line.credit}</bdi>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                ["submit", entry.can_submit, label("Submit", "إرسال للمراجعة")],
                ["approve", entry.can_approve, label("Approve", "اعتماد")],
                ["post", entry.can_post, label("Post", "ترحيل")],
              ] as const
            )
              .filter(([, allowed]) => allowed)
              .map(([operation, , caption]) => (
                <Button
                  key={operation}
                  disabled={pending || reportPending || pagePending}
                  onClick={() =>
                    void applyJournal("bmk_transition_journal", { entry_id: entry.id, operation })
                  }
                >
                  {caption}
                </Button>
              ))}
            {workspace.can_create && !form && entry.status === "POSTED" && !entry.reverses_id && (
              <Button
                variant="outline"
                disabled={pending || reportPending || pagePending}
                onClick={() => setForm({ original: entry.id, requestId: crypto.randomUUID() })}
              >
                {label("Create reversal", "إنشاء قيد عكسي")}
              </Button>
            )}
          </div>
        </details>
      ))}
      {workspace?.has_more && (
        <Button
          type="button"
          variant="outline"
          disabled={pagePending || pending || reportPending}
          onClick={() => void loadOlderEntries()}
        >
          {pagePending
            ? label("Loading…", "جارٍ التحميل…")
            : label("Load older entries", "تحميل القيود الأقدم")}
        </Button>
      )}
    </section>
  );
}

function JournalForm({
  workspace,
  arabic,
  original,
  busy,
  onSave,
  onCancel,
}: {
  workspace: z.infer<typeof workspaceShape>;
  arabic: boolean;
  original: string | undefined;
  busy: boolean;
  onSave: (values: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [lineCount, setLineCount] = useState(2);
  const [validationError, setValidationError] = useState(false);
  const label = (en: string, ar: string) => (arabic ? ar : en);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    let common: ReturnType<typeof checkedJournalDate>;
    try {
      common = checkedJournalDate(
        workspace.periods,
        String(fields.get("period")),
        String(fields.get("date")),
      );
    } catch {
      setValidationError(true);
      return;
    }
    const memo = String(fields.get("memo")).trim();
    setValidationError(false);
    if (original) {
      onSave({ ...common, original_id: original, reason: memo });
      return;
    }
    try {
      const lines = checkedJournalLines(
        Array.from({ length: lineCount }, (_, index) => ({
          account_id: String(fields.get(`account-${index}`)),
          side: String(fields.get(`side-${index}`)),
          amount: String(fields.get(`amount-${index}`)),
        })),
        workspace.accounts,
      );
      onSave({ ...common, memo, lines });
    } catch {
      setValidationError(true);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-4 rounded-lg border p-4">
      <h3 className="font-semibold">
        {original ? label("Reversal draft", "مسودة قيد عكسي") : label("Journal draft", "مسودة قيد")}
      </h3>
      {validationError && (
        <p role="alert">
          {label(
            "Choose a date in an open period and enter at least two valid, balanced lines.",
            "اختر تاريخًا ضمن فترة مفتوحة وأدخل سطرين صحيحين ومتوازنين على الأقل.",
          )}
        </p>
      )}
      <fieldset disabled={busy} className="grid gap-3">
        <label>
          {label("Open fiscal period", "الفترة المالية المفتوحة")}
          <select name="period" required className="block w-full rounded-md border bg-card p-2">
            <option value="">{label("Choose a period", "اختر الفترة")}</option>
            {workspace.periods
              .filter((item) => item.is_open)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code}
                </option>
              ))}
          </select>
        </label>
        <label>
          {label("Entry date", "تاريخ القيد")}
          <Input name="date" type="date" required />
        </label>
        <label>
          {original ? label("Reason", "سبب العكس") : label("Description", "البيان")}
          <Input name="memo" required />
        </label>
        {!original &&
          Array.from({ length: lineCount }, (_, index) => (
            <fieldset key={index} className="grid gap-2 rounded-md border p-2 sm:grid-cols-3">
              <legend>
                {label("Line", "السطر")} {index + 1}
              </legend>
              <label>
                {label("Account", "الحساب")}
                <select
                  required
                  name={`account-${index}`}
                  className="block w-full rounded-md border bg-card p-2"
                >
                  <option value="">{label("Choose an account", "اختر الحساب")}</option>
                  {workspace.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.code} · {account.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {label("Side", "الطرف")}
                <select
                  name={`side-${index}`}
                  defaultValue={index === 0 ? "debit" : "credit"}
                  className="block w-full rounded-md border bg-card p-2"
                >
                  <option value="debit">{label("Debit", "مدين")}</option>
                  <option value="credit">{label("Credit", "دائن")}</option>
                </select>
              </label>
              <label>
                {label("Amount", "المبلغ")}
                <Input
                  required
                  name={`amount-${index}`}
                  type="number"
                  min="0.000001"
                  step="0.000001"
                  dir="ltr"
                />
              </label>
            </fieldset>
          ))}
        <div className="flex flex-wrap gap-2">
          {!original && (
            <Button
              type="button"
              variant="outline"
              disabled={lineCount >= 500}
              onClick={() => setLineCount((count) => count + 1)}
            >
              {label("Add line", "إضافة سطر")}
            </Button>
          )}
          {!original && lineCount > 2 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setLineCount((count) => count - 1)}
            >
              {label("Remove last line", "حذف آخر سطر")}
            </Button>
          )}
          <Button type="submit">{label("Save draft", "حفظ المسودة")}</Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            {label("Cancel", "إلغاء")}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

const masterShape = z.object({
  can_manage: z.boolean(),
  units: z.array(
    z.object({ id: z.uuid(), code: z.string(), name: z.string(), active: z.boolean() }),
  ),
  payment_terms: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      net_days: z.number(),
      active: z.boolean(),
    }),
  ),
  tax_codes: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      rate_percent: z.string(),
      active: z.boolean(),
    }),
  ),
  exchange_rates: z.array(
    z.object({
      id: z.uuid(),
      from_code: z.string(),
      to_code: z.string(),
      rate_date: z.string(),
      rate: z.string(),
    }),
  ),
  currencies: z.array(z.object({ code: z.string(), decimals: z.number() })),
});

function MasterData({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof masterShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id };
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request(
      "/rest/v1/rpc/bmk_masterdata_workspace",
      { t: tenant_id, c: company_id, b: branch_id },
      token,
      controller.signal,
    )
      .then((d) => {
        if (!controller.signal.aborted) setData(masterShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function save(rpc: string, values: Record<string, unknown>, form?: HTMLFormElement) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      if (rpc === "bmk_save_tax_code")
        values["p_rate"] = decimalText(values["p_rate"], "nonnegative");
      if (rpc === "bmk_save_exchange_rate")
        values["p_rate"] = decimalText(values["p_rate"], "positive");
      await request(`/rest/v1/rpc/${rpc}`, { ...ctx, ...values }, token);
      form?.reset();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Master data permission is required.", "يلزم صلاحية البيانات الرئيسية.")
          : label("Could not load master data.", "تعذّر تحميل البيانات الرئيسية.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const canManage = data.can_manage;
  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";

  return (
    <section className="grid gap-6">
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والصلاحية.",
          )}
        </p>
      )}

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Units of measure", "وحدات القياس")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
            </tr>
          </thead>
          <tbody>
            {data.units.map((u) => (
              <tr key={u.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{u.code}</bdi>
                </td>
                <td className={td}>{u.name}</td>
              </tr>
            ))}
            {data.units.length === 0 && (
              <tr>
                <td className={td} colSpan={2}>
                  {label("No units yet.", "لا توجد وحدات بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_unit",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-28"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Payment terms", "شروط الدفع")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Net days", "أيام السداد")}</th>
            </tr>
          </thead>
          <tbody>
            {data.payment_terms.map((p) => (
              <tr key={p.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{p.code}</bdi>
                </td>
                <td className={td}>{p.name}</td>
                <td className={td}>
                  <bdi dir="ltr">{p.net_days}</bdi>
                </td>
              </tr>
            ))}
            {data.payment_terms.length === 0 && (
              <tr>
                <td className={td} colSpan={3}>
                  {label("No payment terms yet.", "لا توجد شروط دفع بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_payment_term",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_net_days: Number(f.get("net_days") || 0),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-28"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Input
              name="net_days"
              type="number"
              min="0"
              placeholder={label("Net days", "أيام")}
              dir="ltr"
              className="w-24"
            />
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Tax codes", "رموز الضريبة")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Rate %", "النسبة %")}</th>
            </tr>
          </thead>
          <tbody>
            {data.tax_codes.map((x) => (
              <tr key={x.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{x.code}</bdi>
                </td>
                <td className={td}>{x.name}</td>
                <td className={td}>
                  <bdi dir="ltr">{x.rate_percent}</bdi>
                </td>
              </tr>
            ))}
            {data.tax_codes.length === 0 && (
              <tr>
                <td className={td} colSpan={3}>
                  {label("No tax codes yet.", "لا توجد رموز ضريبة بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_tax_code",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_rate: String(f.get("rate") || "0"),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-28"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Input
              name="rate"
              type="number"
              min="0"
              step="0.0001"
              placeholder="%"
              dir="ltr"
              className="w-24"
            />
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Exchange rates", "أسعار الصرف")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("From", "من")}</th>
              <th className={th}>{label("To", "إلى")}</th>
              <th className={th}>{label("Date", "التاريخ")}</th>
              <th className={th}>{label("Rate", "السعر")}</th>
            </tr>
          </thead>
          <tbody>
            {data.exchange_rates.map((e) => (
              <tr key={e.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{e.from_code}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{e.to_code}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{e.rate_date}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{e.rate}</bdi>
                </td>
              </tr>
            ))}
            {data.exchange_rates.length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  {label("No exchange rates yet.", "لا توجد أسعار صرف بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_exchange_rate",
                {
                  p_from: String(f.get("from")),
                  p_to: String(f.get("to")),
                  p_date: String(f.get("date")),
                  p_rate: String(f.get("rate") || "0"),
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="from"
              required
              placeholder={label("From", "من")}
              dir="ltr"
              maxLength={3}
              className="w-20"
            />
            <Input
              name="to"
              required
              placeholder={label("To", "إلى")}
              dir="ltr"
              maxLength={3}
              className="w-20"
            />
            <Input name="date" type="date" required dir="ltr" />
            <Input
              name="rate"
              type="number"
              min="0"
              step="0.0000000001"
              required
              placeholder={label("Rate", "السعر")}
              dir="ltr"
              className="w-28"
            />
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>
    </section>
  );
}

const partnerShape = z.object({
  can_manage: z.boolean(),
  customers: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      tax_registration: z.string().nullable(),
      payment_term_id: z.uuid().nullable(),
      currency: z.string().nullable(),
      receivable_account_id: z.uuid().nullable(),
      active: z.boolean(),
    }),
  ),
  suppliers: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      tax_registration: z.string().nullable(),
      payment_term_id: z.uuid().nullable(),
      currency: z.string().nullable(),
      payable_account_id: z.uuid().nullable(),
      active: z.boolean(),
    }),
  ),
  payment_terms: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  currencies: z.array(z.object({ code: z.string() })),
});

function Partners({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof partnerShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id };
  const label = (en: string, ar: string) => (arabic ? ar : en);
  const nn = (v: FormDataEntryValue | null) => {
    const s = String(v ?? "");
    return s === "" ? null : s;
  };

  useEffect(() => {
    const controller = new AbortController();
    void request(
      "/rest/v1/rpc/bmk_partners_workspace",
      { t: tenant_id, c: company_id, b: branch_id },
      token,
      controller.signal,
    )
      .then((d) => {
        if (!controller.signal.aborted) setData(partnerShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function save(rpc: string, values: Record<string, unknown>, form: HTMLFormElement) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await request(`/rest/v1/rpc/${rpc}`, { ...ctx, ...values }, token);
      form.reset();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Partners permission is required.", "يلزم صلاحية الشركاء.")
          : label("Could not load partners.", "تعذّر تحميل الشركاء.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const selectCls = "h-9 rounded-md border bg-card px-2 text-sm";
  const termName = (id: string | null) => data.payment_terms.find((p) => p.id === id)?.code ?? "—";
  const acctName = (id: string | null) => {
    const a = data.accounts.find((x) => x.id === id);
    return a ? a.code : "—";
  };

  return (
    <section className="grid gap-6">
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والصلاحية.",
          )}
        </p>
      )}

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Customers", "العملاء")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Term", "الشرط")}</th>
              <th className={th}>{label("AR account", "حساب العملاء")}</th>
            </tr>
          </thead>
          <tbody>
            {data.customers.map((x) => (
              <tr key={x.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{x.code}</bdi>
                </td>
                <td className={td}>{x.name}</td>
                <td className={td}>
                  <bdi dir="ltr">{termName(x.payment_term_id)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{acctName(x.receivable_account_id)}</bdi>
                </td>
              </tr>
            ))}
            {data.customers.length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  {label("No customers yet.", "لا يوجد عملاء بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data.can_manage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_customer",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_tax: nn(f.get("tax")),
                  p_payment_term_id: nn(f.get("term")),
                  p_currency: nn(f.get("currency")),
                  p_receivable_account_id: nn(f.get("account")),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-24"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Input
              name="tax"
              placeholder={label("Tax reg.", "الرقم الضريبي")}
              dir="ltr"
              className="w-32"
            />
            <select name="term" className={selectCls} aria-label={label("Term", "الشرط")}>
              <option value="">{label("Term", "الشرط")}</option>
              {data.payment_terms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </select>
            <select
              name="account"
              className={selectCls}
              aria-label={label("AR account", "حساب العملاء")}
            >
              <option value="">{label("AR account", "حساب العملاء")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <select name="currency" className={selectCls} aria-label={label("Currency", "العملة")}>
              <option value="">{label("Currency", "العملة")}</option>
              {data.currencies.map((k) => (
                <option key={k.code} value={k.code}>
                  {k.code}
                </option>
              ))}
            </select>
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Suppliers", "الموردون")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Term", "الشرط")}</th>
              <th className={th}>{label("AP account", "حساب الموردين")}</th>
            </tr>
          </thead>
          <tbody>
            {data.suppliers.map((x) => (
              <tr key={x.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{x.code}</bdi>
                </td>
                <td className={td}>{x.name}</td>
                <td className={td}>
                  <bdi dir="ltr">{termName(x.payment_term_id)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{acctName(x.payable_account_id)}</bdi>
                </td>
              </tr>
            ))}
            {data.suppliers.length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  {label("No suppliers yet.", "لا يوجد موردون بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data.can_manage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_supplier",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_tax: nn(f.get("tax")),
                  p_payment_term_id: nn(f.get("term")),
                  p_currency: nn(f.get("currency")),
                  p_payable_account_id: nn(f.get("account")),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-24"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Input
              name="tax"
              placeholder={label("Tax reg.", "الرقم الضريبي")}
              dir="ltr"
              className="w-32"
            />
            <select name="term" className={selectCls} aria-label={label("Term", "الشرط")}>
              <option value="">{label("Term", "الشرط")}</option>
              {data.payment_terms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </select>
            <select
              name="account"
              className={selectCls}
              aria-label={label("AP account", "حساب الموردين")}
            >
              <option value="">{label("AP account", "حساب الموردين")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <select name="currency" className={selectCls} aria-label={label("Currency", "العملة")}>
              <option value="">{label("Currency", "العملة")}</option>
              {data.currencies.map((k) => (
                <option key={k.code} value={k.code}>
                  {k.code}
                </option>
              ))}
            </select>
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>
    </section>
  );
}

const arShape = z.object({
  can_manage: z.boolean(),
  can_post: z.boolean(),
  invoices: z.array(
    z.object({
      id: z.uuid(),
      invoice_number: z.string(),
      invoice_date: z.string(),
      customer_id: z.uuid(),
      currency: z.string().nullable(),
      status: z.string(),
      subtotal: z.string(),
      tax_amount: z.string(),
      total: z.string(),
      tax_account_id: z.uuid().nullable(),
      journal_id: z.uuid().nullable(),
      lines: z.array(
        z.object({
          line_no: z.number(),
          account_id: z.uuid(),
          description: z.string().nullable(),
          amount: z.string(),
        }),
      ),
    }),
  ),
  customers: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      receivable_account_id: z.uuid().nullable(),
    }),
  ),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
});

type ArLine = { account_id: string; description: string; amount: string };

function Receivables({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof arShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [lines, setLines] = useState<ArLine[]>([{ account_id: "", description: "", amount: "" }]);
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id, b: branch_id };
  const currencyState = useFunctionalCurrency(scope, token);
  const baseCurrency = currencyState.currency;
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_ar_workspace", ctx, token, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(arShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function act(fn: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await fn();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Receivables permission is required.", "يلزم صلاحية الذمم المدينة.")
          : label("Could not load receivables.", "تعذّر تحميل الذمم المدينة.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const selectCls = "h-9 rounded-md border bg-card px-2 text-sm";
  const customerName = (id: string) => {
    const x = data.customers.find((k) => k.id === id);
    return x ? `${x.code} · ${x.name}` : "—";
  };
  const fmt2 = (s: string) => displayDecimal(s, 2);
  const setLine = (i: number, p: Partial<ArLine>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const taxAccount = String(f.get("tax_account") || "");
    void act(async () => {
      const used = invoiceLines(lines);
      await request(
        "/rest/v1/rpc/bmk_save_ar_invoice",
        {
          ...ctx,
          p_id: null,
          p_customer_id: String(f.get("customer")),
          p_number: String(f.get("number")),
          p_date: String(f.get("date")),
          p_currency: requireFunctionalCurrency(f.get("currency"), baseCurrency),
          p_tax_account_id: taxAccount === "" ? null : taxAccount,
          p_tax_amount: decimalText(String(f.get("tax_amount") || "0"), "nonnegative"),
          p_lines: used.map((l) => ({
            account_id: l.account_id,
            description: l.description,
            amount: l.amount,
          })),
        },
        token,
      );
      setCreating(false);
      setLines([{ account_id: "", description: "", amount: "" }]);
    });
  }

  return (
    <section className="grid gap-4">
      <FunctionalCurrencyNotice state={currencyState} arabic={arabic} />
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values, period and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والفترة والصلاحية.",
          )}
        </p>
      )}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{label("Customer invoices", "فواتير العملاء")}</h3>
        {data.can_manage && baseCurrency && (
          <Button variant={creating ? "outline" : "default"} onClick={() => setCreating(!creating)}>
            {creating ? label("Close", "إغلاق") : label("New invoice", "فاتورة جديدة")}
          </Button>
        )}
      </div>

      {creating && data.can_manage && baseCurrency && (
        <form onSubmit={submit} className="grid gap-3 rounded-lg border p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              name="customer"
              required
              className={selectCls}
              aria-label={label("Customer", "العميل")}
            >
              <option value="">{label("Customer", "العميل")}</option>
              {data.customers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
            <Input
              name="number"
              required
              placeholder={label("Invoice no.", "رقم الفاتورة")}
              dir="ltr"
            />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="currency"
              value={baseCurrency}
              readOnly
              dir="ltr"
              maxLength={3}
              aria-label={label("Currency", "العملة")}
            />
          </div>
          <p className="text-sm font-medium text-muted-foreground">
            {label("Revenue lines", "سطور الإيراد")}
          </p>
          {lines.map((l, i) => (
            <div
              key={i}
              className="grid grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto] gap-2"
            >
              <select
                className={selectCls}
                aria-label={label("Account", "الحساب") + " " + (i + 1)}
                value={l.account_id}
                onChange={(e) => setLine(i, { account_id: e.target.value })}
              >
                <option value="">{label("Account", "الحساب")}</option>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </select>
              <Input
                placeholder={label("Description", "البيان")}
                value={l.description}
                onChange={(e) => setLine(i, { description: e.target.value })}
              />
              <Input
                type="number"
                min="0"
                step="0.0001"
                dir="ltr"
                placeholder={label("Amount", "المبلغ")}
                value={l.amount}
                onChange={(e) => setLine(i, { amount: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                disabled={lines.length <= 1}
                onClick={() => setLines(lines.filter((_, j) => j !== i))}
              >
                ×
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLines([...lines, { account_id: "", description: "", amount: "" }])}
            >
              {label("Add line", "إضافة سطر")}
            </Button>
            <select
              name="tax_account"
              className={selectCls}
              aria-label={label("Tax account", "حساب الضريبة")}
            >
              <option value="">{label("Tax account", "حساب الضريبة")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Input
              name="tax_amount"
              type="number"
              min="0"
              step="0.0001"
              dir="ltr"
              defaultValue="0"
              className="w-28"
              aria-label={label("Tax amount", "مبلغ الضريبة")}
            />
            <Button type="submit" disabled={pending}>
              {label("Save draft", "حفظ المسودة")}
            </Button>
          </div>
        </form>
      )}

      <table className="w-full border text-sm">
        <thead>
          <tr>
            <th className={th}>{label("No.", "الرقم")}</th>
            <th className={th}>{label("Date", "التاريخ")}</th>
            <th className={th}>{label("Customer", "العميل")}</th>
            <th className={th}>{label("Total", "الإجمالي")}</th>
            <th className={th}>{label("Status", "الحالة")}</th>
            <th className={th}></th>
          </tr>
        </thead>
        <tbody>
          {data.invoices.map((inv) => (
            <tr key={inv.id} className="border-t">
              <td className={td}>
                <bdi dir="ltr">{inv.invoice_number}</bdi>
              </td>
              <td className={td}>
                <bdi dir="ltr">{inv.invoice_date}</bdi>
              </td>
              <td className={td}>{customerName(inv.customer_id)}</td>
              <td className={td}>
                <bdi dir="ltr">
                  {fmt2(inv.total)} {inv.currency}
                </bdi>
              </td>
              <td className={td}>
                <bdi dir="ltr">{inv.status}</bdi>
                {inv.journal_id ? " ✓" : ""}
              </td>
              <td className={td}>
                {data.can_post && inv.status === "DRAFT" && (
                  <Button
                    size="sm"
                    disabled={pending || !isFunctionalCurrency(inv.currency, baseCurrency)}
                    title={
                      !isFunctionalCurrency(inv.currency, baseCurrency)
                        ? label(
                            "Currency not verified or FX posting unsupported",
                            "العملة غير مؤكدة أو الترحيل بالعملة الأجنبية غير مدعوم",
                          )
                        : undefined
                    }
                    onClick={() =>
                      void act(() => {
                        requireFunctionalCurrency(inv.currency, baseCurrency);
                        return request(
                          "/rest/v1/rpc/bmk_post_ar_invoice",
                          { ...ctx, p_invoice_id: inv.id },
                          token,
                        );
                      })
                    }
                  >
                    {label("Post", "ترحيل")}
                  </Button>
                )}
              </td>
            </tr>
          ))}
          {data.invoices.length === 0 && (
            <tr>
              <td className={td} colSpan={6}>
                {label("No invoices yet.", "لا توجد فواتير بعد.")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

const apShape = z.object({
  can_manage: z.boolean(),
  can_post: z.boolean(),
  invoices: z.array(
    z.object({
      id: z.uuid(),
      invoice_number: z.string(),
      invoice_date: z.string(),
      supplier_id: z.uuid(),
      currency: z.string().nullable(),
      status: z.string(),
      subtotal: z.string(),
      tax_amount: z.string(),
      total: z.string(),
      tax_account_id: z.uuid().nullable(),
      journal_id: z.uuid().nullable(),
      lines: z.array(
        z.object({
          line_no: z.number(),
          account_id: z.uuid(),
          description: z.string().nullable(),
          amount: z.string(),
        }),
      ),
    }),
  ),
  suppliers: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      payable_account_id: z.uuid().nullable(),
    }),
  ),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
});

function Payables({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof apShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [lines, setLines] = useState<ArLine[]>([{ account_id: "", description: "", amount: "" }]);
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id, b: branch_id };
  const currencyState = useFunctionalCurrency(scope, token);
  const baseCurrency = currencyState.currency;
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_ap_workspace", ctx, token, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(apShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function act(fn: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await fn();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Payables permission is required.", "يلزم صلاحية الذمم الدائنة.")
          : label("Could not load payables.", "تعذّر تحميل الذمم الدائنة.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const selectCls = "h-9 rounded-md border bg-card px-2 text-sm";
  const supplierName = (id: string) => {
    const x = data.suppliers.find((k) => k.id === id);
    return x ? `${x.code} · ${x.name}` : "—";
  };
  const fmt2 = (s: string) => displayDecimal(s, 2);
  const setLine = (i: number, p: Partial<ArLine>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const taxAccount = String(f.get("tax_account") || "");
    void act(async () => {
      const used = invoiceLines(lines);
      await request(
        "/rest/v1/rpc/bmk_save_ap_invoice",
        {
          ...ctx,
          p_id: null,
          p_supplier_id: String(f.get("supplier")),
          p_number: String(f.get("number")),
          p_date: String(f.get("date")),
          p_currency: requireFunctionalCurrency(f.get("currency"), baseCurrency),
          p_tax_account_id: taxAccount === "" ? null : taxAccount,
          p_tax_amount: decimalText(String(f.get("tax_amount") || "0"), "nonnegative"),
          p_lines: used.map((l) => ({
            account_id: l.account_id,
            description: l.description,
            amount: l.amount,
          })),
        },
        token,
      );
      setCreating(false);
      setLines([{ account_id: "", description: "", amount: "" }]);
    });
  }

  return (
    <section className="grid gap-4">
      <FunctionalCurrencyNotice state={currencyState} arabic={arabic} />
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values, period and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والفترة والصلاحية.",
          )}
        </p>
      )}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{label("Supplier invoices", "فواتير الموردين")}</h3>
        {data.can_manage && baseCurrency && (
          <Button variant={creating ? "outline" : "default"} onClick={() => setCreating(!creating)}>
            {creating ? label("Close", "إغلاق") : label("New invoice", "فاتورة جديدة")}
          </Button>
        )}
      </div>

      {creating && data.can_manage && baseCurrency && (
        <form onSubmit={submit} className="grid gap-3 rounded-lg border p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              name="supplier"
              required
              className={selectCls}
              aria-label={label("Supplier", "المورّد")}
            >
              <option value="">{label("Supplier", "المورّد")}</option>
              {data.suppliers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
            <Input
              name="number"
              required
              placeholder={label("Invoice no.", "رقم الفاتورة")}
              dir="ltr"
            />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="currency"
              value={baseCurrency}
              readOnly
              dir="ltr"
              maxLength={3}
              aria-label={label("Currency", "العملة")}
            />
          </div>
          <p className="text-sm font-medium text-muted-foreground">
            {label("Expense lines", "سطور المصروف")}
          </p>
          {lines.map((l, i) => (
            <div
              key={i}
              className="grid grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto] gap-2"
            >
              <select
                className={selectCls}
                aria-label={label("Account", "الحساب") + " " + (i + 1)}
                value={l.account_id}
                onChange={(e) => setLine(i, { account_id: e.target.value })}
              >
                <option value="">{label("Account", "الحساب")}</option>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </select>
              <Input
                placeholder={label("Description", "البيان")}
                value={l.description}
                onChange={(e) => setLine(i, { description: e.target.value })}
              />
              <Input
                type="number"
                min="0"
                step="0.0001"
                dir="ltr"
                placeholder={label("Amount", "المبلغ")}
                value={l.amount}
                onChange={(e) => setLine(i, { amount: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                disabled={lines.length <= 1}
                onClick={() => setLines(lines.filter((_, j) => j !== i))}
              >
                ×
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLines([...lines, { account_id: "", description: "", amount: "" }])}
            >
              {label("Add line", "إضافة سطر")}
            </Button>
            <select
              name="tax_account"
              className={selectCls}
              aria-label={label("Tax account", "حساب الضريبة")}
            >
              <option value="">{label("Tax account", "حساب الضريبة")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Input
              name="tax_amount"
              type="number"
              min="0"
              step="0.0001"
              dir="ltr"
              defaultValue="0"
              className="w-28"
              aria-label={label("Tax amount", "مبلغ الضريبة")}
            />
            <Button type="submit" disabled={pending}>
              {label("Save draft", "حفظ المسودة")}
            </Button>
          </div>
        </form>
      )}

      <table className="w-full border text-sm">
        <thead>
          <tr>
            <th className={th}>{label("No.", "الرقم")}</th>
            <th className={th}>{label("Date", "التاريخ")}</th>
            <th className={th}>{label("Supplier", "المورّد")}</th>
            <th className={th}>{label("Total", "الإجمالي")}</th>
            <th className={th}>{label("Status", "الحالة")}</th>
            <th className={th}></th>
          </tr>
        </thead>
        <tbody>
          {data.invoices.map((inv) => (
            <tr key={inv.id} className="border-t">
              <td className={td}>
                <bdi dir="ltr">{inv.invoice_number}</bdi>
              </td>
              <td className={td}>
                <bdi dir="ltr">{inv.invoice_date}</bdi>
              </td>
              <td className={td}>{supplierName(inv.supplier_id)}</td>
              <td className={td}>
                <bdi dir="ltr">
                  {fmt2(inv.total)} {inv.currency}
                </bdi>
              </td>
              <td className={td}>
                <bdi dir="ltr">{inv.status}</bdi>
                {inv.journal_id ? " ✓" : ""}
              </td>
              <td className={td}>
                {data.can_post && inv.status === "DRAFT" && (
                  <Button
                    size="sm"
                    disabled={pending || !isFunctionalCurrency(inv.currency, baseCurrency)}
                    title={
                      !isFunctionalCurrency(inv.currency, baseCurrency)
                        ? label(
                            "Currency not verified or FX posting unsupported",
                            "العملة غير مؤكدة أو الترحيل بالعملة الأجنبية غير مدعوم",
                          )
                        : undefined
                    }
                    onClick={() =>
                      void act(() => {
                        requireFunctionalCurrency(inv.currency, baseCurrency);
                        return request(
                          "/rest/v1/rpc/bmk_post_ap_invoice",
                          { ...ctx, p_invoice_id: inv.id },
                          token,
                        );
                      })
                    }
                  >
                    {label("Post", "ترحيل")}
                  </Button>
                )}
              </td>
            </tr>
          ))}
          {data.invoices.length === 0 && (
            <tr>
              <td className={td} colSpan={6}>
                {label("No invoices yet.", "لا توجد فواتير بعد.")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

const treasuryShape = z.object({
  can_manage: z.boolean(),
  can_post: z.boolean(),
  cash_accounts: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      gl_account_id: z.uuid().nullable(),
      currency: z.string().nullable(),
    }),
  ),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  customers: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  suppliers: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  open_ar: z.array(
    z.object({ id: z.uuid(), number: z.string(), customer_id: z.uuid(), outstanding: z.string() }),
  ),
  open_ap: z.array(
    z.object({ id: z.uuid(), number: z.string(), supplier_id: z.uuid(), outstanding: z.string() }),
  ),
  receipts: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      date: z.string(),
      customer_id: z.uuid(),
      amount: z.string(),
      status: z.string(),
      journal_id: z.uuid().nullable(),
    }),
  ),
  payments: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      date: z.string(),
      supplier_id: z.uuid(),
      amount: z.string(),
      status: z.string(),
      journal_id: z.uuid().nullable(),
    }),
  ),
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
});

function Treasury({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof treasuryShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rcCustomer, setRcCustomer] = useState("");
  const [payVendor, setPayVendor] = useState("");
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id, b: branch_id };
  const currencyState = useFunctionalCurrency(scope, token);
  const baseCurrency = currencyState.currency;
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_treasury_workspace", ctx, token, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(treasuryShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function act(fn: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await fn();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Treasury permission is required.", "يلزم صلاحية الخزينة.")
          : label("Could not load treasury.", "تعذّر تحميل الخزينة.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const sel = "h-9 rounded-md border bg-card px-2 text-sm";
  const fmt2 = (s: string) => displayDecimal(s, 2);
  const nameOf = (list: { id: string; code: string; name: string }[], id: string) => {
    const x = list.find((k) => k.id === id);
    return x ? `${x.code} · ${x.name}` : "—";
  };

  return (
    <section className="grid gap-6">
      <FunctionalCurrencyNotice state={currencyState} arabic={arabic} />
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values, period and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والفترة والصلاحية.",
          )}
        </p>
      )}

      <div className="grid gap-2">
        <h3 className="font-semibold">
          {label("Cash & bank accounts", "الحسابات النقدية والبنكية")}
        </h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("GL account", "حساب الأستاذ")}</th>
              <th className={th}>{label("Currency", "العملة")}</th>
            </tr>
          </thead>
          <tbody>
            {data.cash_accounts.map((a) => (
              <tr key={a.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{a.code}</bdi>
                </td>
                <td className={td}>{a.name}</td>
                <td className={td}>
                  <bdi dir="ltr">
                    {a.gl_account_id ? nameOf(data.accounts, a.gl_account_id) : "—"}
                  </bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{a.currency ?? "—"}</bdi>
                </td>
              </tr>
            ))}
            {data.cash_accounts.length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  {label("No cash accounts yet.", "لا توجد حسابات نقدية بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data.can_manage && baseCurrency && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const gl = String(f.get("gl") || "");
              const form = e.currentTarget;
              void act(() =>
                request(
                  "/rest/v1/rpc/bmk_save_cash_account",
                  {
                    ...{ t: tenant_id, c: company_id },
                    p_id: null,
                    p_code: String(f.get("code")),
                    p_name: String(f.get("name")),
                    p_gl_account_id: gl === "" ? null : gl,
                    p_currency: requireFunctionalCurrency(baseCurrency, baseCurrency),
                    p_active: true,
                  },
                  token,
                ).then(() => form.reset()),
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-24"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <select name="gl" className={sel} aria-label={label("GL account", "حساب الأستاذ")}>
              <option value="">{label("GL account", "حساب الأستاذ")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Customer receipts", "سندات قبض العملاء")}</h3>
        {data.can_manage && baseCurrency && (
          <form
            className="grid gap-2 rounded-lg border p-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const inv = String(f.get("invoice") || "");
              const form = e.currentTarget;
              void act(async () => {
                const amount = decimalText(f.get("amount"), "positive");
                const currency = cashCurrency(
                  data.cash_accounts,
                  String(f.get("cash")),
                  baseCurrency,
                );
                // Allocate oldest-first across the customer's open invoices
                // (or only the selected invoice); any excess stays on-account.
                const openForCustomer = data.open_ar.filter(
                  (i) => i.customer_id === String(f.get("customer")) && (!inv || i.id === inv),
                );
                const settlement = allocateOldestFirst(amount, openForCustomer);
                // Treasury's legacy open-item response omits currency. Verify
                // every allocated invoice through its scoped workspace first.
                if (settlement.allocations.length > 0) {
                  const invoiceData = arShape.parse(
                    await request("/rest/v1/rpc/bmk_ar_workspace", ctx, token),
                  );
                  for (const allocation of settlement.allocations) {
                    const selected = invoiceData.invoices.find(
                      (i) =>
                        i.id === allocation.invoice_id &&
                        i.customer_id === String(f.get("customer")) &&
                        i.status === "POSTED",
                    );
                    requireFunctionalCurrency(selected?.currency, currency);
                  }
                }
                await request(
                  "/rest/v1/rpc/bmk_save_ar_receipt",
                  {
                    ...ctx,
                    p_id: null,
                    p_customer_id: String(f.get("customer")),
                    p_number: String(f.get("number")),
                    p_date: String(f.get("date")),
                    p_cash_account_id: String(f.get("cash")),
                    p_currency: currency,
                    p_amount: amount,
                    p_allocations: settlement.allocations,
                  },
                  token,
                );
                form.reset();
              });
            }}
          >
            <select
              name="customer"
              required
              className={sel}
              value={rcCustomer}
              onChange={(e) => setRcCustomer(e.target.value)}
              aria-label={label("Customer", "العميل")}
            >
              <option value="">{label("Customer", "العميل")}</option>
              {data.customers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
            <select
              name="cash"
              required
              className={sel}
              aria-label={label("Cash account", "الحساب النقدي")}
            >
              <option value="">{label("Cash account", "الحساب النقدي")}</option>
              {data.cash_accounts
                .filter((a) => isFunctionalCurrency(a.currency, baseCurrency))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name} · {a.currency}
                  </option>
                ))}
            </select>
            <Input
              name="number"
              required
              placeholder={label("Receipt no.", "رقم السند")}
              dir="ltr"
            />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="amount"
              type="number"
              min="0"
              step="0.0001"
              required
              placeholder={label("Amount", "المبلغ")}
              dir="ltr"
            />
            <select
              name="invoice"
              className={sel}
              aria-label={label("Apply to invoice", "تخصيص لفاتورة")}
            >
              <option value="">{label("Oldest first (auto)", "الأقدم أولاً (تلقائي)")}</option>
              {data.open_ar
                .filter((i) => rcCustomer && i.customer_id === rcCustomer)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.number} · {fmt2(i.outstanding)}
                  </option>
                ))}
            </select>
            <Button type="submit" disabled={pending} className="sm:col-span-3 sm:w-40">
              {label("Save draft", "حفظ المسودة")}
            </Button>
          </form>
        )}
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("No.", "الرقم")}</th>
              <th className={th}>{label("Date", "التاريخ")}</th>
              <th className={th}>{label("Customer", "العميل")}</th>
              <th className={th}>{label("Amount", "المبلغ")}</th>
              <th className={th}>{label("Status", "الحالة")}</th>
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {data.receipts.map((r) => (
              <tr key={r.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{r.number}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{r.date}</bdi>
                </td>
                <td className={td}>{nameOf(data.customers, r.customer_id)}</td>
                <td className={td}>
                  <bdi dir="ltr">{fmt2(r.amount)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{r.status}</bdi>
                  {r.journal_id ? " ✓" : ""}
                </td>
                <td className={td}>
                  {data.can_post && r.status === "DRAFT" && (
                    <Button
                      size="sm"
                      disabled={pending || !baseCurrency}
                      onClick={() =>
                        void act(() =>
                          request(
                            arapGovernedSettlementVerified
                              ? "/rest/v1/rpc/bmk_generate_ar_receipt_request"
                              : "/rest/v1/rpc/bmk_post_ar_receipt",
                            { ...ctx, p_id: r.id },
                            token,
                          ),
                        )
                      }
                    >
                      {arapGovernedSettlementVerified
                        ? label("Submit for posting", "إرسال للترحيل")
                        : label("Post", "ترحيل")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {data.receipts.length === 0 && (
              <tr>
                <td className={td} colSpan={6}>
                  {label("No receipts yet.", "لا توجد سندات قبض بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Supplier payments", "سندات دفع الموردين")}</h3>
        {data.can_manage && baseCurrency && (
          <form
            className="grid gap-2 rounded-lg border p-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const inv = String(f.get("invoice") || "");
              const form = e.currentTarget;
              void act(async () => {
                const amount = decimalText(f.get("amount"), "positive");
                const currency = cashCurrency(
                  data.cash_accounts,
                  String(f.get("cash")),
                  baseCurrency,
                );
                // Allocate oldest-first across the supplier's open invoices
                // (or only the selected invoice); any excess stays on-account.
                const openForSupplier = data.open_ap.filter(
                  (i) => i.supplier_id === String(f.get("supplier")) && (!inv || i.id === inv),
                );
                const settlement = allocateOldestFirst(amount, openForSupplier);
                // Treasury's legacy open-item response omits currency. Verify
                // every allocated invoice through its scoped workspace first.
                if (settlement.allocations.length > 0) {
                  const invoiceData = apShape.parse(
                    await request("/rest/v1/rpc/bmk_ap_workspace", ctx, token),
                  );
                  for (const allocation of settlement.allocations) {
                    const selected = invoiceData.invoices.find(
                      (i) =>
                        i.id === allocation.invoice_id &&
                        i.supplier_id === String(f.get("supplier")) &&
                        i.status === "POSTED",
                    );
                    requireFunctionalCurrency(selected?.currency, currency);
                  }
                }
                await request(
                  "/rest/v1/rpc/bmk_save_ap_payment",
                  {
                    ...ctx,
                    p_id: null,
                    p_supplier_id: String(f.get("supplier")),
                    p_number: String(f.get("number")),
                    p_date: String(f.get("date")),
                    p_cash_account_id: String(f.get("cash")),
                    p_currency: currency,
                    p_amount: amount,
                    p_allocations: settlement.allocations,
                  },
                  token,
                );
                form.reset();
              });
            }}
          >
            <select
              name="supplier"
              required
              className={sel}
              value={payVendor}
              onChange={(e) => setPayVendor(e.target.value)}
              aria-label={label("Supplier", "المورّد")}
            >
              <option value="">{label("Supplier", "المورّد")}</option>
              {data.suppliers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
            <select
              name="cash"
              required
              className={sel}
              aria-label={label("Cash account", "الحساب النقدي")}
            >
              <option value="">{label("Cash account", "الحساب النقدي")}</option>
              {data.cash_accounts
                .filter((a) => isFunctionalCurrency(a.currency, baseCurrency))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name} · {a.currency}
                  </option>
                ))}
            </select>
            <Input
              name="number"
              required
              placeholder={label("Payment no.", "رقم السند")}
              dir="ltr"
            />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="amount"
              type="number"
              min="0"
              step="0.0001"
              required
              placeholder={label("Amount", "المبلغ")}
              dir="ltr"
            />
            <select
              name="invoice"
              className={sel}
              aria-label={label("Apply to invoice", "تخصيص لفاتورة")}
            >
              <option value="">{label("Oldest first (auto)", "الأقدم أولاً (تلقائي)")}</option>
              {data.open_ap
                .filter((i) => payVendor && i.supplier_id === payVendor)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.number} · {fmt2(i.outstanding)}
                  </option>
                ))}
            </select>
            <Button type="submit" disabled={pending} className="sm:col-span-3 sm:w-40">
              {label("Save draft", "حفظ المسودة")}
            </Button>
          </form>
        )}
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("No.", "الرقم")}</th>
              <th className={th}>{label("Date", "التاريخ")}</th>
              <th className={th}>{label("Supplier", "المورّد")}</th>
              <th className={th}>{label("Amount", "المبلغ")}</th>
              <th className={th}>{label("Status", "الحالة")}</th>
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {data.payments.map((p) => (
              <tr key={p.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{p.number}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{p.date}</bdi>
                </td>
                <td className={td}>{nameOf(data.suppliers, p.supplier_id)}</td>
                <td className={td}>
                  <bdi dir="ltr">{fmt2(p.amount)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{p.status}</bdi>
                  {p.journal_id ? " ✓" : ""}
                </td>
                <td className={td}>
                  {data.can_post && p.status === "DRAFT" && (
                    <Button
                      size="sm"
                      disabled={pending || !baseCurrency}
                      onClick={() =>
                        void act(() =>
                          request(
                            arapGovernedSettlementVerified
                              ? "/rest/v1/rpc/bmk_generate_ap_payment_request"
                              : "/rest/v1/rpc/bmk_post_ap_payment",
                            { ...ctx, p_id: p.id },
                            token,
                          ),
                        )
                      }
                    >
                      {arapGovernedSettlementVerified
                        ? label("Submit for posting", "إرسال للترحيل")
                        : label("Post", "ترحيل")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {data.payments.length === 0 && (
              <tr>
                <td className={td} colSpan={6}>
                  {label("No payments yet.", "لا توجد سندات دفع بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const inventoryShape = z.object({
  can_manage: z.boolean(),
  can_post: z.boolean(),
  warehouses: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  uoms: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  items: z.array(
    z.object({
      id: z.uuid(),
      sku: z.string(),
      name: z.string(),
      item_type: z.string(),
      tracked: z.boolean(),
      uom_id: z.uuid().nullable(),
      inventory_account_id: z.uuid().nullable(),
      cogs_account_id: z.uuid().nullable(),
      revenue_account_id: z.uuid().nullable(),
    }),
  ),
  stock: z.array(
    z.object({
      item_id: z.uuid(),
      warehouse_id: z.uuid(),
      on_hand: z.string(),
      avg_cost: z.string(),
      value: z.string(),
    }),
  ),
  movements: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      date: z.string(),
      item_id: z.uuid(),
      warehouse_id: z.uuid(),
      type: z.string(),
      quantity: z.string(),
      unit_cost: z.string(),
      value: z.string(),
      status: z.string(),
      journal_id: z.uuid().nullable(),
    }),
  ),
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
});

function Inventory({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof inventoryShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [mvType, setMvType] = useState("RECEIPT");
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id, b: branch_id };
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_inventory_workspace", ctx, token, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(inventoryShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function act(fn: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await fn();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Inventory permission is required.", "تلزم صلاحية المخزون.")
          : label("Could not load inventory.", "تعذّر تحميل المخزون.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const sel = "h-9 rounded-md border bg-card px-2 text-sm";
  const fmt = (s: string) => displayDecimal(s, 2);
  const codeName = (list: { id: string; code: string; name: string }[], id: string | null) => {
    if (!id) return "—";
    const x = list.find((k) => k.id === id);
    return x ? `${x.code} · ${x.name}` : "—";
  };
  const skuOf = (id: string) => {
    const x = data.items.find((k) => k.id === id);
    return x ? `${x.sku} · ${x.name}` : "—";
  };
  const whOf = (id: string) => codeName(data.warehouses, id);

  return (
    <section className="grid gap-6">
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values, period, stock on hand and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والفترة والرصيد والصلاحية.",
          )}
        </p>
      )}

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Warehouses", "المستودعات")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
            </tr>
          </thead>
          <tbody>
            {data.warehouses.map((w) => (
              <tr key={w.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{w.code}</bdi>
                </td>
                <td className={td}>{w.name}</td>
              </tr>
            ))}
            {data.warehouses.length === 0 && (
              <tr>
                <td className={td} colSpan={2}>
                  {label("No warehouses yet.", "لا توجد مستودعات بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data.can_manage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              void act(() =>
                request(
                  "/rest/v1/rpc/bmk_save_warehouse",
                  {
                    t: tenant_id,
                    c: company_id,
                    p_id: null,
                    p_code: String(f.get("code")),
                    p_name: String(f.get("name")),
                    p_branch_id: branch_id,
                    p_active: true,
                  },
                  token,
                ).then(() => form.reset()),
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-24"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Button disabled={pending}>{label("Add warehouse", "إضافة مستودع")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Items", "الأصناف")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("SKU", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Type", "النوع")}</th>
              <th className={th}>{label("Inventory a/c", "حساب المخزون")}</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((i) => (
              <tr key={i.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{i.sku}</bdi>
                </td>
                <td className={td}>{i.name}</td>
                <td className={td}>
                  <bdi dir="ltr">
                    {i.item_type}
                    {i.tracked ? "" : " ·" + label(" untracked", " غير مخزّن")}
                  </bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{codeName(data.accounts, i.inventory_account_id)}</bdi>
                </td>
              </tr>
            ))}
            {data.items.length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  {label("No items yet.", "لا توجد أصناف بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data.can_manage && (
          <form
            className="grid gap-2 rounded-lg border p-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              const g = (k: string) => {
                const v = String(f.get(k) || "");
                return v === "" ? null : v;
              };
              void act(() =>
                request(
                  "/rest/v1/rpc/bmk_save_item",
                  {
                    t: tenant_id,
                    c: company_id,
                    p_id: null,
                    p_sku: String(f.get("sku")),
                    p_name: String(f.get("name")),
                    p_item_type: String(f.get("type") || "GOODS"),
                    p_tracked: String(f.get("type") || "GOODS") === "GOODS",
                    p_uom_id: g("uom"),
                    p_inventory_account_id: g("inv"),
                    p_cogs_account_id: g("cogs"),
                    p_revenue_account_id: g("rev"),
                    p_active: true,
                  },
                  token,
                ).then(() => form.reset()),
              );
            }}
          >
            <Input name="sku" required placeholder={label("SKU", "الرمز")} dir="ltr" />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <select
              name="type"
              className={sel}
              defaultValue="GOODS"
              aria-label={label("Type", "النوع")}
            >
              <option value="GOODS">{label("Goods (stock)", "بضاعة (مخزون)")}</option>
              <option value="SERVICE">{label("Service", "خدمة")}</option>
            </select>
            <select name="uom" className={sel} aria-label={label("Unit", "الوحدة")}>
              <option value="">{label("Unit", "الوحدة")}</option>
              {data.uoms.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.code} · {u.name}
                </option>
              ))}
            </select>
            <select
              name="inv"
              className={sel}
              aria-label={label("Inventory account", "حساب المخزون")}
            >
              <option value="">{label("Inventory account", "حساب المخزون")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <select name="cogs" className={sel} aria-label={label("COGS account", "حساب التكلفة")}>
              <option value="">{label("COGS account", "حساب التكلفة")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <select
              name="rev"
              className={sel}
              aria-label={label("Revenue account", "حساب الإيراد")}
            >
              <option value="">{label("Revenue account", "حساب الإيراد")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Button type="submit" disabled={pending} className="sm:col-span-3 sm:w-40">
              {label("Add item", "إضافة صنف")}
            </Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Stock on hand", "الرصيد المتاح")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Item", "الصنف")}</th>
              <th className={th}>{label("Warehouse", "المستودع")}</th>
              <th className={th}>{label("On hand", "المتاح")}</th>
              <th className={th}>{label("Avg cost", "متوسط التكلفة")}</th>
              <th className={th}>{label("Value", "القيمة")}</th>
            </tr>
          </thead>
          <tbody>
            {data.stock.map((s) => (
              <tr key={s.item_id + s.warehouse_id} className="border-t">
                <td className={td}>{skuOf(s.item_id)}</td>
                <td className={td}>{whOf(s.warehouse_id)}</td>
                <td className={td}>
                  <bdi dir="ltr">{fmt(s.on_hand)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{fmt(s.avg_cost)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{fmt(s.value)}</bdi>
                </td>
              </tr>
            ))}
            {data.stock.length === 0 && (
              <tr>
                <td className={td} colSpan={5}>
                  {label("No stock on hand.", "لا يوجد رصيد متاح.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Stock movements", "حركات المخزون")}</h3>
        {data.can_manage && (
          <form
            className="grid gap-2 rounded-lg border p-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const f = new FormData(form);
              void act(() =>
                request(
                  "/rest/v1/rpc/bmk_create_stock_movement",
                  {
                    ...ctx,
                    p_item_id: String(f.get("item")),
                    p_warehouse_id: String(f.get("warehouse")),
                    p_date: String(f.get("date")),
                    p_type: String(f.get("type")),
                    p_quantity: decimalText(
                      f.get("quantity"),
                      f.get("type") === "ADJUST" ? "signed" : "positive",
                    ),
                    p_unit_cost: decimalText(String(f.get("unit_cost") || "0"), "nonnegative"),
                    p_offset_account_id: String(f.get("offset")),
                    p_number: String(f.get("number")),
                    p_reference: String(f.get("reference") || ""),
                  },
                  token,
                ).then(() => form.reset()),
              );
            }}
          >
            <select
              name="type"
              className={sel}
              value={mvType}
              onChange={(e) => setMvType(e.target.value)}
              aria-label={label("Type", "النوع")}
            >
              <option value="RECEIPT">{label("Receipt (in)", "استلام (وارد)")}</option>
              <option value="ISSUE">{label("Issue (out)", "صرف (منصرف)")}</option>
              <option value="ADJUST">{label("Adjust (±)", "تسوية (±)")}</option>
            </select>
            <select name="item" required className={sel} aria-label={label("Item", "الصنف")}>
              <option value="">{label("Item", "الصنف")}</option>
              {data.items
                .filter((i) => i.tracked)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.sku} · {i.name}
                  </option>
                ))}
            </select>
            <select
              name="warehouse"
              required
              className={sel}
              aria-label={label("Warehouse", "المستودع")}
            >
              <option value="">{label("Warehouse", "المستودع")}</option>
              {data.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} · {w.name}
                </option>
              ))}
            </select>
            <Input name="number" required placeholder={label("Doc no.", "رقم المستند")} dir="ltr" />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="quantity"
              type="number"
              step="0.0001"
              required
              placeholder={
                mvType === "ADJUST" ? label("Qty (±)", "الكمية (±)") : label("Quantity", "الكمية")
              }
              dir="ltr"
            />
            <Input
              name="unit_cost"
              type="number"
              min="0"
              step="0.0001"
              placeholder={label("Unit cost (in)", "تكلفة الوحدة (وارد)")}
              dir="ltr"
              disabled={mvType === "ISSUE"}
            />
            <select
              name="offset"
              required
              className={sel}
              aria-label={label("Offset account", "الحساب المقابل")}
            >
              <option value="">{label("Offset account", "الحساب المقابل")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Input
              name="reference"
              placeholder={label("Reference", "مرجع")}
              className="sm:col-span-2"
            />
            <Button type="submit" disabled={pending} className="sm:col-span-3 sm:w-48">
              {label("Save draft movement", "حفظ حركة مسودة")}
            </Button>
          </form>
        )}
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("No.", "الرقم")}</th>
              <th className={th}>{label("Date", "التاريخ")}</th>
              <th className={th}>{label("Item", "الصنف")}</th>
              <th className={th}>{label("Type", "النوع")}</th>
              <th className={th}>{label("Qty", "الكمية")}</th>
              <th className={th}>{label("Value", "القيمة")}</th>
              <th className={th}>{label("Status", "الحالة")}</th>
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {data.movements.map((m) => (
              <tr key={m.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{m.number}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{m.date}</bdi>
                </td>
                <td className={td}>{skuOf(m.item_id)}</td>
                <td className={td}>
                  <bdi dir="ltr">{m.type}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{fmt(m.quantity)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{m.status === "POSTED" ? fmt(m.value) : "—"}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{m.status}</bdi>
                  {m.journal_id ? " ✓" : ""}
                </td>
                <td className={td}>
                  {data.can_post && m.status === "DRAFT" && (
                    <Button
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        void act(() =>
                          request(
                            "/rest/v1/rpc/bmk_post_stock_movement",
                            { ...ctx, p_id: m.id },
                            token,
                          ),
                        )
                      }
                    >
                      {label("Post", "ترحيل")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {data.movements.length === 0 && (
              <tr>
                <td className={td} colSpan={8}>
                  {label("No movements yet.", "لا توجد حركات بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const platformShape = z.object({
  is_platform_admin: z.boolean(),
  modules: z.array(z.object({ code: z.string(), name: z.string(), category: z.string() })),
  tenants: z.array(
    z.object({
      tenant_id: z.uuid(),
      code: z.string(),
      name: z.string(),
      country: z.string().nullable(),
      subscription: z
        .object({
          id: z.uuid(),
          starts_on: z.string(),
          ends_on: z.string(),
          status: z.string(),
          active: z.boolean(),
        })
        .nullable(),
      modules: z.array(z.string()),
      company_count: z.number(),
    }),
  ),
});

function PlatformConsole({ token, arabic }: { token: string; arabic: boolean }) {
  const [data, setData] = useState<z.infer<typeof platformShape> | null>(null);
  const [denied, setDenied] = useState(false);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [provMods, setProvMods] = useState<Record<string, boolean>>({});
  const [editMods, setEditMods] = useState<Record<string, Record<string, boolean>>>({});
  const [detailsTenant, setDetailsTenant] = useState<string | null>(null);
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_platform_overview", {}, token, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) {
          setData(platformShape.parse(d));
          setDenied(false);
        }
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setDenied(e instanceof WorkspaceResponseError && e.status === 403);
      });
    return () => controller.abort();
  }, [token, rev]);

  async function act(fn: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await fn();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (denied)
    return (
      <section className="mx-auto grid w-full max-w-sm gap-4 rounded-xl border bg-card p-6">
        <h2 className="text-xl font-semibold">
          {label("Platform owner setup", "تهيئة مالك المنصّة")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {label(
            "No platform owner is configured yet, or you are not one. Claim ownership to manage subscriptions and tenants.",
            "لا يوجد مالك منصّة مُهيّأ بعد، أو لست مالكًا. طالِب بالملكية لإدارة الاشتراكات والمجموعات.",
          )}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void act(() =>
              request(
                "/rest/v1/rpc/bmk_claim_platform_admin",
                { p_display_name: String(f.get("name") || "") },
                token,
              ),
            );
          }}
          className="grid gap-3"
        >
          <Input name="name" placeholder={label("Your name", "اسمك")} />
          <Button disabled={pending}>
            {label("Claim platform ownership", "المطالبة بالملكية")}
          </Button>
          {failed && (
            <p role="alert">{label("Could not claim ownership.", "تعذّرت المطالبة بالملكية.")}</p>
          )}
        </form>
      </section>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2 align-top";
  const today = new Date().toISOString().slice(0, 10);
  const nextYear = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);

  return (
    <section className="grid gap-6">
      <div>
        <h2 className="text-xl font-semibold">{label("Platform console", "لوحة مالك المنصّة")}</h2>
        <p className="text-sm text-muted-foreground">
          {label(
            "Create subscriber groups, set subscription dates, choose their modules, and set their country.",
            "أنشئ مجموعات المشتركين، حدّد تواريخ الاشتراك، اختر برامجها ودولتها.",
          )}
        </p>
      </div>
      {failed && <p role="alert">{label("The request failed.", "تعذّر تنفيذ الطلب.")}</p>}

      <form
        className="grid gap-3 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const mods = Object.entries(provMods)
            .filter(([, on]) => on)
            .map(([code]) => code);
          void act(() =>
            request(
              "/rest/v1/rpc/bmk_provision_tenant",
              {
                p_tenant_code: String(f.get("tcode")),
                p_tenant_name: String(f.get("tname")),
                p_group_code: String(f.get("gcode")),
                p_group_name: String(f.get("gname")),
                p_country: String(f.get("country") || ""),
                p_starts_on: String(f.get("starts")),
                p_ends_on: String(f.get("ends")),
                p_modules: mods,
                p_admin_email: String(f.get("email") || ""),
              },
              token,
            ).then(() => {
              form.reset();
              setProvMods({});
            }),
          );
        }}
      >
        <h3 className="font-semibold">{label("New subscriber group", "مجموعة مشترك جديدة")}</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          <Input
            name="tcode"
            required
            placeholder={label("Tenant code", "رمز المستأجر")}
            dir="ltr"
          />
          <Input name="tname" required placeholder={label("Tenant name", "اسم المستأجر")} />
          <Input
            name="country"
            placeholder={label("Country (e.g. AE)", "الدولة (مثل AE)")}
            dir="ltr"
          />
          <Input
            name="gcode"
            required
            placeholder={label("Group code", "رمز المجموعة")}
            dir="ltr"
          />
          <Input name="gname" required placeholder={label("Group name", "اسم المجموعة")} />
          <Input
            name="email"
            type="email"
            placeholder={label("Group-admin email", "بريد أدمن المجموعة")}
            dir="ltr"
          />
          <label className="grid gap-1 text-sm">
            {label("Subscription start", "بداية الاشتراك")}
            <Input name="starts" type="date" required dir="ltr" defaultValue={today} />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Subscription end", "نهاية الاشتراك")}
            <Input name="ends" type="date" required dir="ltr" defaultValue={nextYear} />
          </label>
        </div>
        <fieldset className="grid gap-1">
          <legend className="text-sm text-muted-foreground">
            {label("Modules this group may use", "البرامج المتاحة للمجموعة")}
          </legend>
          <div className="flex flex-wrap gap-3">
            {data.modules.map((m) => (
              <label key={m.code} className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={!!provMods[m.code]}
                  onChange={(e) => setProvMods((prev) => ({ ...prev, [m.code]: e.target.checked }))}
                />
                {arabic ? m.name : m.name}
              </label>
            ))}
          </div>
        </fieldset>
        <Button disabled={pending} className="w-56">
          {label("Create group + subscription", "إنشاء مجموعة + اشتراك")}
        </Button>
      </form>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Subscriber groups", "مجموعات المشتركين")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Group", "المجموعة")}</th>
              <th className={th}>{label("Country", "الدولة")}</th>
              <th className={th}>{label("Subscription", "الاشتراك")}</th>
              <th className={th}>{label("Companies", "الشركات")}</th>
              <th className={th}>{label("Modules", "البرامج")}</th>
              <th className={th}>{label("Organization", "الهيكل")}</th>
            </tr>
          </thead>
          <tbody>
            {data.tenants.map((tn) => {
              const sel = editMods[tn.tenant_id] ?? {};
              return (
                <tr key={tn.tenant_id} className="border-t">
                  <td className={td}>
                    {tn.name}
                    <div className="text-xs text-muted-foreground" dir="ltr">
                      {tn.code}
                    </div>
                  </td>
                  <td className={td}>
                    <bdi dir="ltr">{tn.country ?? "—"}</bdi>
                  </td>
                  <td className={td}>
                    {tn.subscription ? (
                      <div className="grid gap-1">
                        <bdi dir="ltr">
                          {tn.subscription.starts_on} → {tn.subscription.ends_on}
                        </bdi>
                        <span>
                          {tn.subscription.status}
                          {tn.subscription.active
                            ? " · " + label("active", "نشِط")
                            : " · " + label("inactive", "غير نشِط")}
                        </span>
                        <div className="flex flex-wrap gap-1">
                          <form
                            className="flex items-end gap-1"
                            onSubmit={(e) => {
                              e.preventDefault();
                              const f = new FormData(e.currentTarget);
                              void act(() =>
                                request(
                                  "/rest/v1/rpc/bmk_renew_subscription",
                                  {
                                    p_tenant_id: tn.tenant_id,
                                    p_starts_on: String(f.get("s")),
                                    p_ends_on: String(f.get("e")),
                                  },
                                  token,
                                ),
                              );
                            }}
                          >
                            <Input
                              name="s"
                              type="date"
                              required
                              dir="ltr"
                              defaultValue={today}
                              className="h-8 w-36"
                            />
                            <Input
                              name="e"
                              type="date"
                              required
                              dir="ltr"
                              defaultValue={nextYear}
                              className="h-8 w-36"
                            />
                            <Button size="sm" disabled={pending}>
                              {label("Renew", "تجديد")}
                            </Button>
                          </form>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={pending}
                            onClick={() =>
                              void act(() =>
                                request(
                                  "/rest/v1/rpc/bmk_set_subscription_status",
                                  {
                                    p_tenant_id: tn.tenant_id,
                                    p_status:
                                      tn.subscription?.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE",
                                  },
                                  token,
                                ),
                              )
                            }
                          >
                            {tn.subscription.status === "ACTIVE"
                              ? label("Suspend", "تعليق")
                              : label("Activate", "تفعيل")}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className={td}>
                    <bdi dir="ltr">{tn.company_count}</bdi>
                  </td>
                  <td className={td}>
                    <div className="flex flex-wrap gap-2">
                      {data.modules.map((m) => {
                        const on =
                          tn.tenant_id in editMods ? !!sel[m.code] : tn.modules.includes(m.code);
                        return (
                          <label key={m.code} className="flex items-center gap-1 text-xs">
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={(e) =>
                                setEditMods((prev) => {
                                  const base =
                                    tn.tenant_id in prev
                                      ? prev[tn.tenant_id]!
                                      : Object.fromEntries(
                                          data.modules.map((x) => [
                                            x.code,
                                            tn.modules.includes(x.code),
                                          ]),
                                        );
                                  return {
                                    ...prev,
                                    [tn.tenant_id]: { ...base, [m.code]: e.target.checked },
                                  };
                                })
                              }
                            />
                            {m.code}
                          </label>
                        );
                      })}
                    </div>
                    {tn.tenant_id in editMods && (
                      <Button
                        size="sm"
                        className="mt-1"
                        disabled={pending}
                        onClick={() =>
                          void act(() =>
                            request(
                              "/rest/v1/rpc/bmk_set_tenant_modules",
                              {
                                p_tenant_id: tn.tenant_id,
                                p_modules: Object.entries(sel)
                                  .filter(([, v]) => v)
                                  .map(([k]) => k),
                              },
                              token,
                            ).then(() =>
                              setEditMods((prev) => {
                                const next = { ...prev };
                                delete next[tn.tenant_id];
                                return next;
                              }),
                            ),
                          )
                        }
                      >
                        {label("Save modules", "حفظ البرامج")}
                      </Button>
                    )}
                  </td>
                  <td className={td}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-expanded={detailsTenant === tn.tenant_id}
                      onClick={() =>
                        setDetailsTenant((current) =>
                          current === tn.tenant_id ? null : tn.tenant_id,
                        )
                      }
                    >
                      {detailsTenant === tn.tenant_id
                        ? label("Hide details", "إخفاء التفاصيل")
                        : label("View companies", "عرض الشركات")}
                    </Button>
                  </td>
                </tr>
              );
            })}
            {data.tenants.length === 0 && (
              <tr>
                <td className={td} colSpan={6}>
                  {label("No subscriber groups yet.", "لا توجد مجموعات مشتركين بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {detailsTenant && data.tenants.some((tenant) => tenant.tenant_id === detailsTenant) && (
        <OrganizationAdministrationWorkspace
          tenantId={detailsTenant}
          token={token}
          arabic={arabic}
          access="platform"
          onChanged={() => refresh((value) => value + 1)}
        />
      )}
    </section>
  );
}

function TrialSignup({
  token,
  arabic,
  onDone,
}: {
  token: string;
  arabic: boolean;
  onDone: (scopes: z.infer<typeof scopeShape>[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [profile, setProfile] = useState({
    nameEn: "",
    nameAr: "",
    country: "",
    currency: "",
    email: "",
    phone: "",
  });
  const [profileError, setProfileError] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const [countries, setCountries] = useState<TrialSignupReferenceLists["countries"]>([]);
  const [currencies, setCurrencies] = useState<TrialSignupReferenceLists["currencies"]>([]);
  const [modules, setModules] = useState<TrialSignupReferenceLists["modules"]>([]);
  const [country, setCountry] = useState("");
  const [currency, setCurrency] = useState("");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogUnavailable, setCatalogUnavailable] = useState(false);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    setCatalogLoading(true);
    setCatalogUnavailable(false);
    void request("/rest/v1/rpc/bmk_reference_lists", {}, token, controller.signal)
      .then((raw: unknown) => {
        if (controller.signal.aborted) return;
        const catalog = parseTrialSignupReferenceLists(raw);
        setCountries(catalog.countries);
        setCurrencies(catalog.currencies);
        setModules(catalog.modules);
        setPicked(Object.fromEntries(catalog.modules.map((module) => [module.code, false])));
        setCatalogUnavailable(catalog.modules.length === 0);
        setCatalogLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setCountries([]);
        setCurrencies([]);
        setModules([]);
        setPicked({});
        setCatalogUnavailable(true);
        setCatalogLoading(false);
      });
    return () => controller.abort();
  }, [token, catalogRetry]);

  function onCountry(code: string) {
    setCountry(code);
    const defaultCurrency = defaultTrialSignupCurrency(
      code,
      countries,
      currencies.map((item) => item.code),
    );
    setCurrency(defaultCurrency);
    setProfile((p) => ({ ...p, country: code, currency: defaultCurrency }));
    setLocationError(false);
  }

  function continueToSystems(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const next = {
      nameEn: String(f.get("name_en") || "").trim(),
      nameAr: String(f.get("name_ar") || "").trim(),
      country,
      currency,
      email: String(f.get("email") || "").trim(),
      phone: String(f.get("phone") || "").trim(),
    };
    if (!hasTrialSignupName(next.nameEn, next.nameAr)) {
      setProfileError(true);
      return;
    }
    setProfileError(false);
    if (
      !hasActiveTrialSignupLocation(
        next.country,
        next.currency,
        countries.map((item) => item.code),
        currencies.map((item) => item.code),
      )
    ) {
      setLocationError(true);
      return;
    }
    setLocationError(false);
    setProfile(next);
    setProfileError(false);
    setError(false);
    setStep(2);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (
      !hasActiveTrialSignupLocation(
        profile.country,
        profile.currency,
        countries.map((item) => item.code),
        currencies.map((item) => item.code),
      )
    ) {
      setLocationError(true);
      setStep(1);
      return;
    }
    if (
      !canContinueTrialSignup(
        modules.map((module) => module.code),
        picked,
      )
    ) {
      return;
    }
    const suffix = createTrialSignupSuffix();
    const chosen = Object.entries(picked)
      .filter(([, v]) => v)
      .map(([k]) => k);
    setBusy(true);
    setError(false);
    try {
      await request(
        "/rest/v1/rpc/bmk_signup_group",
        buildTrialSignupPayload(profile, suffix, chosen),
        token,
      );
      const refreshed = sessionShape.parse(await request("/rest/v1/rpc/bmk_session", {}, token));
      onDone(refreshed?.scopes ?? []);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={step === 1 ? continueToSystems : submit}
      className="grid gap-4 rounded-xl border bg-card p-6"
    >
      <div>
        <h2 className="text-xl font-semibold">
          {label("Start your 90-day free trial", "ابدأ تجربتك المجانية 90 يومًا")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {label(
            "Choose the systems you want to explore during your 90-day trial. A ready-to-use company with a chart of accounts and the current fiscal year is set up automatically.",
            "اختر الأنظمة التي تريد استكشافها خلال تجربتك المجانية لمدة 90 يومًا. تُنشأ تلقائيًا شركة جاهزة بدليل حسابات والسنة المالية الحالية.",
          )}
        </p>
      </div>
      <ol aria-label={label("Setup steps", "خطوات التأسيس")} className="flex gap-2 text-sm">
        <li
          aria-current={step === 1 ? "step" : undefined}
          className={step === 1 ? "font-semibold" : "text-muted-foreground"}
        >
          {label("1. Organization", "١. المؤسسة")}
        </li>
        <li
          aria-current={step === 2 ? "step" : undefined}
          className={step === 2 ? "font-semibold" : "text-muted-foreground"}
        >
          {label("2. Systems", "٢. الأنظمة")}
        </li>
      </ol>
      {step === 1 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            {label("Group name (English)", "اسم المجموعة (إنجليزي)")}
            <Input
              name="name_en"
              dir="ltr"
              value={profile.nameEn}
              onChange={(e) => setProfile((p) => ({ ...p, nameEn: e.target.value }))}
              placeholder="e.g. ACME Holding"
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Group name (Arabic)", "اسم المجموعة (عربي)")}
            <Input
              name="name_ar"
              dir="rtl"
              value={profile.nameAr}
              onChange={(e) => setProfile((p) => ({ ...p, nameAr: e.target.value }))}
              placeholder="مثال: مجموعة أكمي"
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Country", "الدولة")}
            <select
              className="rounded-md border bg-background px-3 py-2 text-sm"
              value={country}
              onChange={(e) => onCountry(e.target.value)}
              aria-required="true"
              aria-invalid={locationError && !country}
              aria-describedby={locationError ? "trial-location-error" : undefined}
              dir="ltr"
            >
              <option value="">{label("Select country", "اختر الدولة")}</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {arabic ? (c.name_ar ?? c.name_en) : c.name_en}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {label("Base currency", "العملة الأساسية")}
            <select
              className="rounded-md border bg-background px-3 py-2 text-sm"
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value);
                setProfile((p) => ({ ...p, currency: e.target.value }));
                setLocationError(false);
              }}
              aria-required="true"
              aria-invalid={locationError && !currency}
              aria-describedby={locationError ? "trial-location-error" : undefined}
              dir="ltr"
            >
              <option value="">{label("Select currency", "اختر العملة")}</option>
              {currencies.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} —{" "}
                  {arabic ? (c.name_ar ?? c.name_en ?? c.code) : (c.name_en ?? c.name_ar ?? c.code)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {label("Contact email", "البريد الإلكتروني")}
            <Input
              name="email"
              type="email"
              dir="ltr"
              value={profile.email}
              onChange={(e) => setProfile((p) => ({ ...p, email: e.target.value }))}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Phone", "الهاتف")}
            <Input
              name="phone"
              dir="ltr"
              value={profile.phone}
              onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))}
            />
          </label>
        </div>
      )}
      {step === 2 && modules.length > 0 && (
        <div className="grid gap-2">
          <span className="text-sm font-medium">{label("Systems to try", "الأنظمة للتجربة")}</span>
          <div className="grid gap-2 sm:grid-cols-3">
            {modules.map((m) => (
              <label key={m.code} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={picked[m.code] ?? false}
                  onChange={(e) => setPicked((p) => ({ ...p, [m.code]: e.target.checked }))}
                />
                {localizedTrialModuleName(m.code, m.name, arabic)}
              </label>
            ))}
          </div>
        </div>
      )}
      {step === 2 && catalogLoading && (
        <p role="status">{label("Loading available systems…", "جارٍ تحميل الأنظمة المتاحة…")}</p>
      )}
      {step === 2 && catalogUnavailable && (
        <div
          role="alert"
          className="grid gap-2 rounded-md border border-destructive/40 p-3 text-sm"
        >
          <p>
            {label(
              "The system catalog could not be loaded. Trial setup is blocked until at least one system can be selected.",
              "تعذّر تحميل قائمة الأنظمة. تم إيقاف التأسيس حتى يصبح اختيار نظام واحد على الأقل متاحًا.",
            )}
          </p>
          <Button type="button" variant="outline" onClick={() => setCatalogRetry((n) => n + 1)}>
            {label("Retry loading systems", "إعادة تحميل الأنظمة")}
          </Button>
        </div>
      )}
      {step === 2 && (
        <div className="rounded-md bg-muted p-3 text-sm">
          <strong>{label("Organization summary", "ملخص المؤسسة")}</strong>
          <p>
            {profile.nameEn || profile.nameAr} ·{" "}
            {profile.country || label("Country not selected", "لم تُحدد الدولة")} ·{" "}
            {profile.currency || label("Currency default", "العملة الافتراضية")}
          </p>
        </div>
      )}
      {locationError && step === 1 && (
        <p id="trial-location-error" role="alert">
          {label(
            "Choose an active country and currency from the catalog before continuing.",
            "اختر دولة وعملة نشطتين من القائمة قبل المتابعة.",
          )}
        </p>
      )}
      {profileError && (
        <p role="alert">
          {label(
            "Enter the group name in English or Arabic to continue.",
            "أدخل اسم المجموعة بالعربية أو الإنجليزية للمتابعة.",
          )}
        </p>
      )}
      {step === 1 ? (
        <Button type="submit" className="w-56">
          {label("Continue to systems", "متابعة إلى الأنظمة")}
        </Button>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={busy}>
            {label("Back", "رجوع")}
          </Button>
          <Button
            type="submit"
            disabled={
              busy ||
              !canContinueTrialSignup(
                modules.map((module) => module.code),
                picked,
              )
            }
            className="w-56"
          >
            {busy
              ? label("Setting up…", "جارٍ التجهيز…")
              : label("Start free trial", "ابدأ التجربة المجانية")}
          </Button>
        </div>
      )}
      {error && (
        <p role="alert">
          {label(
            "Could not start the trial. This account may already have a group.",
            "تعذّر بدء التجربة. قد يكون لهذا الحساب مجموعة بالفعل.",
          )}
        </p>
      )}
    </form>
  );
}
