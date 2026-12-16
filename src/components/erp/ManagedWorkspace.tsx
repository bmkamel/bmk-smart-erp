Warning: truncated output (original token count: 47265)
Total output lines: 5107

import { useEffect, useRef, useState, type FormEvent } from "react";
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

const projectUrl = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const publicKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;
export const managedWorkspaceEnabled = Boolean(
  projectUrl && publicKey?.startsWith("sb_publishable_"),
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
    "signin" | "signup" | "signupDisabled" | "signupStatus" | "expired" | "reset" | null
  >(null);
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
        setScopeIndex(0);
        setSession({ token, expiresAt, workspace: workspace ?? { display_name: "", scopes: [] } });
      },
    );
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
      void openSession(s.access_token, expiresAt, epoch).catch(() => {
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
        await requ…38265 tokens truncated…                  "—"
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
