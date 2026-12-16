import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { implementationCenterCopy } from "@/lib/i18n";
import { EnterpriseSetupAssistant } from "@/components/erp/EnterpriseSetupAssistant";
import { Button } from "@/components/ui/button";
import { settingsSchema } from "@/lib/bmk/financialWorkspace";
import { localizedName } from "@/lib/bmk/localizedName";
import { callRpc, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import {
  implementationTasks,
  type ImplementationDependencyId,
} from "@/lib/bmk/implementationTasks";
import {
  companyModuleSelection,
  type CompanyEntitlements,
  type ModuleCatalog,
} from "@/lib/bmk/moduleActivation";

const chartEvidence = z.object({
  accounts: z.array(
    z.object({
      code: z.string().min(1),
      name: z.string(),
      name_en: z.string().nullable().optional(),
      name_ar: z.string().nullable().optional(),
    }),
  ),
});
type Settings = z.infer<typeof settingsSchema>;
type Account = z.infer<typeof chartEvidence>["accounts"][number];
const entitlementsSchema = z.object({
  managed: z.boolean(),
  subscription_active: z.boolean(),
  enabled_modules: z.array(z.string()),
});
const moduleCatalogSchema = z.object({
  is_trial: z.boolean(),
  modules: z.array(
    z.object({ code: z.string(), name: z.string(), category: z.string(), enabled: z.boolean() }),
  ),
});
type Props = {
  scope: Scope & { company_name: string; branch_name: string };
  token: string;
  arabic: boolean;
  ledgerEnabled: boolean;
  onConfiguration: () => void;
};
type Evidence<T> = { state: "checking" | "unknown" } | { state: "read"; value: T };

export function ImplementationCenter(props: Props) {
  return (
    <ScopedImplementationCenter
      key={JSON.stringify([
        props.token,
        props.scope.tenant_id,
        props.scope.company_id,
        props.scope.branch_id,
        props.ledgerEnabled,
      ])}
      {...props}
    />
  );
}

function ScopedImplementationCenter({
  scope,
  token,
  arabic,
  ledgerEnabled,
  onConfiguration,
}: Props) {
  const l = (key: keyof typeof implementationCenterCopy) =>
    implementationCenterCopy[key][arabic ? "ar" : "en"];
  const { tenant_id, company_id, branch_id } = scope;
  const [settings, setSettings] = useState<Evidence<Settings>>({ state: "checking" });
  const [chart, setChart] = useState<Evidence<Account[]>>({ state: "checking" });
  const [entitlements, setEntitlements] = useState<Evidence<CompanyEntitlements>>({
    state: "checking",
  });
  const [moduleCatalog, setModuleCatalog] = useState<Evidence<ModuleCatalog>>({
    state: "checking",
  });
  const [preview, setPreview] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const currentScope = { tenant_id, company_id, branch_id };
    void callRpc(
      "bmk_company_settings_get",
      scopedArgs("bmk_company_settings_get", currentScope),
      token,
      controller.signal,
    )
      .then((raw) => {
        const evidence = settingsSchema.parse(raw);
        if (evidence.company_id !== company_id) throw new Error("Scope mismatch");
        if (!controller.signal.aborted) setSettings({ state: "read", value: evidence });
      })
      .catch(() => {
        if (!controller.signal.aborted) setSettings({ state: "unknown" });
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token]);

  useEffect(() => {
    const controller = new AbortController();
    setEntitlements({ state: "checking" });
    void callRpc(
      "bmk_my_entitlements",
      scopedArgs("bmk_my_entitlements", { tenant_id, company_id, branch_id }),
      token,
      controller.signal,
    )
      .then((raw) => {
        const value = entitlementsSchema.parse(raw);
        if (!controller.signal.aborted) setEntitlements({ state: "read", value });
      })
      .catch(() => {
        if (!controller.signal.aborted) setEntitlements({ state: "unknown" });
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token]);

  useEffect(() => {
    const controller = new AbortController();
    setModuleCatalog({ state: "checking" });
    void callRpc("bmk_module_catalog", { t: tenant_id }, token, controller.signal)
      .then((raw) => {
        const value = moduleCatalogSchema.parse(raw);
        if (!controller.signal.aborted) setModuleCatalog({ state: "read", value });
      })
      .catch(() => {
        if (!controller.signal.aborted) setModuleCatalog({ state: "unknown" });
      });
    return () => controller.abort();
  }, [tenant_id, token]);

  useEffect(() => {
    if (!preview || !ledgerEnabled) return;
    const controller = new AbortController();
    const currentScope = { tenant_id, company_id, branch_id };
    void callRpc(
      "bmk_chart_workspace",
      scopedArgs("bmk_chart_workspace", currentScope),
      token,
      controller.signal,
    )
      .then((raw) => {
        const { accounts } = chartEvidence.parse(raw);
        if (!controller.signal.aborted) setChart({ state: "read", value: accounts });
      })
      .catch(() => {
        if (!controller.signal.aborted) setChart({ state: "unknown" });
      });
    return () => controller.abort();
  }, [preview, ledgerEnabled, tenant_id, company_id, branch_id, token]);

  const unknown = l("unknown");
  const checking = l("checking");
  const subscriptionIsActive =
    entitlements.state === "read" &&
    entitlements.value.managed &&
    entitlements.value.subscription_active;
  const selectedModuleNames = useMemo(() => {
    if (
      entitlements.state !== "read" ||
      moduleCatalog.state !== "read" ||
      !entitlements.value.managed ||
      !entitlements.value.subscription_active
    )
      return null;
    try {
      const selected = companyModuleSelection(moduleCatalog.value, entitlements.value);
      return moduleCatalog.value.modules
        .filter((module) => selected.includes(module.code))
        .map((module) => module.name);
    } catch {
      return null;
    }
  }, [entitlements, moduleCatalog]);
  const dependencyLabels: Record<
    ImplementationDependencyId,
    keyof typeof implementationCenterCopy
  > = {
    subscription: "subscriptionTitle",
    companySettings: "taxCurrency",
    chart: "chart",
    postingRules: "postingRules",
    usersRoles: "usersRoles",
    dataMigration: "dataMigration",
    uat: "uat",
    goLive: "goLive",
  };
  const roleLabels = {
    groupAdmin: l("groupAdminRole"),
    companyAdmin: l("companyAdminRole"),
    journalMaker: l("journalMakerRole"),
    journalChecker: l("journalCheckerRole"),
    journalPoster: l("journalPosterRole"),
  };
  const box = "min-w-0 space-y-2 rounded-lg border bg-card p-4 text-start";

  return (
    <section lang={arabic ? "ar" : "en"} dir={arabic ? "rtl" : "ltr"} className="grid gap-4">
      <header className="space-y-2">
        <h2 className="text-xl font-semibold">{l("title")}</h2>
        <p className="break-words text-sm">
          <bdi>{scope.company_name}</bdi> · <bdi>{scope.branch_name}</bdi>
        </p>
        <p className="text-sm text-muted-foreground">{l("intro")}</p>
      </header>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-fit max-w-full whitespace-normal"
        aria-expanded={assistantOpen}
        onClick={() => setAssistantOpen(!assistantOpen)}
      >
        {assistantOpen
          ? arabic
            ? "إغلاق مسودة الإعداد"
            : "Close setup draft"
          : arabic
            ? "افتح مساعد إعداد المؤسسة"
            : "Open Enterprise Setup Assistant"}
      </Button>
      {assistantOpen && (
        <EnterpriseSetupAssistant token={token} arabic={arabic} tenantId={tenant_id} />
      )}
      <div id="implementation-evidence" className="grid scroll-mt-4 gap-3 sm:grid-cols-2">
        <section className={box}>
          <h3 className="font-semibold">{l("subscriptionTitle")}</h3>
          {entitlements.state === "checking" ? (
            <p role="status" className="text-sm">
              {checking}
            </p>
          ) : entitlements.state === "unknown" ? (
            <p role="status" className="text-sm">
              {l("subscriptionUnknown")}
            </p>
          ) : (
            <>
              <p role="status" className="text-sm">
                {subscriptionIsActive ? l("subscriptionActive") : l("subscriptionInactive")}
              </p>
              <div className="space-y-1 text-sm">
                <p>{l("subscriptionModules")}</p>
                {moduleCatalog.state === "checking" ? (
                  <p role="status">{checking}</p>
                ) : moduleCatalog.state === "unknown" ? (
                  <p role="status">{l("subscriptionModulesUnknown")}</p>
                ) : subscriptionIsActive && selectedModuleNames === null ? (
                  <p role="status">{l("subscriptionModulesUnknown")}</p>
                ) : subscriptionIsActive &&
                  selectedModuleNames !== null &&
                  selectedModuleNames.length > 0 ? (
                  <ul className="list-inside list-disc">
                    {selectedModuleNames.map((name, index) => (
                      <li key={`${name}:${index}`}>
                        <bdi>{name}</bdi>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p role="status">{l("subscriptionNoModules")}</p>
                )}
              </div>
            </>
          )}
        </section>
        <section className={box}>
          <h3 className="font-semibold">{l("taxCurrency")}</h3>
          {settings.state === "read" ? (
            <dl className="grid gap-2 text-sm">
              <div>
                <dt>{l("baseCurrency")}</dt>
                <dd>
                  <bdi dir="ltr">{settings.value.base_currency}</bdi>
                </dd>
              </div>
              <div>
                <dt>{l("country")}</dt>
                <dd>
                  {settings.value.country_code ? (
                    <bdi dir="ltr">{settings.value.country_code}</bdi>
                  ) : (
                    unknown
                  )}
                </dd>
              </div>
              <div>
                <dt>{l("taxRegime")}</dt>
                <dd>
                  {settings.value.tax_regime ? <bdi>{settings.value.tax_regime}</bdi> : unknown}
                </dd>
              </div>
              <div>
                <dt>{l("fiscalCalendar")}</dt>
                <dd>
                  {settings.value.fiscal_calendar ? (
                    <bdi>{settings.value.fiscal_calendar}</bdi>
                  ) : (
                    unknown
                  )}
                </dd>
              </div>
            </dl>
          ) : (
            <p role="status" className="text-sm">
              {settings.state === "checking" ? checking : unknown}
            </p>
          )}
          <Button type="button" variant="outline" className="min-h-11" onClick={onConfiguration}>
            {l("openConfiguration")}
          </Button>
        </section>
        <section className={box}>
          <h3 className="font-semibold">{l("chart")}</h3>
          {!ledgerEnabled || !preview ? <p className="text-sm">{unknown}</p> : null}
          {ledgerEnabled && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              aria-expanded={preview}
              onClick={() => {
                setChart({ state: "checking" });
                setPreview(!preview);
              }}
            >
              {preview ? l("hideChart") : l("previewChart")}
            </Button>
          )}
          {preview && chart.state !== "read" && (
            <p role="status" className="text-sm">
              {chart.state === "checking" ? checking : unknown}
            </p>
          )}
          {preview && chart.state === "read" && (
            <>
              <p role="status" className="text-sm">
                {chart.value.length ? l("chartRead") : l("chartEmpty")}
              </p>
              {chart.value.length > 0 && (
                <ul className="space-y-1 break-words text-sm">
                  {chart.value.slice(0, 5).map((account, index) => (
                    <li key={account.code + ":" + index}>
                      <bdi dir="ltr">{account.code}</bdi> ·{" "}
                      <bdi>{localizedName(account, arabic)}</bdi>
                    </li>
                  ))}
                </ul>
              )}
              {chart.value.length > 5 && <p className="text-xs">{l("chartSample")}</p>}
            </>
          )}
        </section>
        <section className={box}>
          <h3 className="font-semibold">{l("remaining")}</h3>
          <p className="text-sm text-muted-foreground">{l("taskPlanDisclaimer")}</p>
          <ol className="grid gap-3">
            {implementationTasks.map((task) => (
              <li key={task.id} className="min-w-0 rounded-md border p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <h4 className="font-medium">{l(task.id)}</h4>
                  <span role="status">{unknown}</span>
                </div>
                <dl className="mt-2 grid gap-2">
                  <div>
                    <dt className="font-medium">{l("taskDependencies")}</dt>
                    <dd>
                      {task.dependencies.map((dependency, index) => (
                        <span key={dependency}>
                          {index > 0 ? ", " : ""}
                          {l(dependencyLabels[dependency])}
                        </span>
                      ))}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-medium">{l("taskSuggestedRoles")}</dt>
                    <dd>{task.suggestedRoles.map((role) => roleLabels[role]).join(", ")}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </section>
  );
}
