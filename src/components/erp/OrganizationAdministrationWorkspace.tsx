import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChartOfAccountsWorkspace } from "@/components/erp/ChartOfAccountsWorkspace";
import {
  defaultCompanyCurrency,
  validateCompanySetupInput,
  type CompanySetupInput,
} from "@/lib/bmk/organizationSetup";
import { callRpc, RpcError } from "@/lib/bmk/rpc";
import { z } from "zod";

const overviewShape = z.object({
  subscription_active: z.boolean(),
  group_default_country: z.string().nullable(),
  presentation_currency: z.string().nullable(),
  groups: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  modules: z.array(z.object({ code: z.string(), name: z.string(), category: z.string() })),
  companies: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      base_currency: z.string(),
      country_code: z.string().nullable(),
      tax_regime: z.string().nullable(),
      disabled_modules: z.array(z.string()),
    }),
  ),
});
const referenceListsShape = z.object({
  countries: z
    .array(
      z.object({
        code: z.string(),
        name_en: z.string(),
        name_ar: z.string().nullable(),
        default_currency: z.string().nullable(),
      }),
    )
    .optional(),
  currencies: z
    .array(
      z.object({
        code: z.string(),
        name_en: z.string().nullable(),
        name_ar: z.string().nullable(),
      }),
    )
    .optional(),
});
type Overview = z.infer<typeof overviewShape>;
type ReferenceLists = z.infer<typeof referenceListsShape>;
type Company = Overview["companies"][number];
type SetupState = {
  companyId: string;
  input: CompanySetupInput;
  chart: "pending" | "ready";
  fiscal: "pending" | "ready" | "unknown";
  settings: "pending" | "ready";
  error: "chart" | "fiscal" | "settings" | null;
};
type AdminRole =
  "company_admin" | "ledger_reader" | "journal_maker" | "journal_checker" | "journal_poster";

const roles: Array<{ code: AdminRole; en: string; ar: string }> = [
  { code: "company_admin", en: "Company admin", ar: "مدير الشركة" },
  { code: "ledger_reader", en: "Ledger reader", ar: "قارئ دفتر الأستاذ" },
  { code: "journal_maker", en: "Journal maker", ar: "مُعدّ القيود" },
  { code: "journal_checker", en: "Journal checker", ar: "مراجع القيود" },
  { code: "journal_poster", en: "Journal poster", ar: "مرحل القيود" },
];

function rpcError(error: unknown, label: (en: string, ar: string) => string) {
  if (error instanceof RpcError && error.denied)
    return label(
      "Your role cannot perform this operation.",
      "دورك لا يملك صلاحية تنفيذ هذا الإجراء.",
    );
  if (error instanceof Error && error.message) return error.message;
  return label(
    "The request failed. Verify the current server state before retrying.",
    "تعذر تنفيذ الطلب. تحقق من الحالة الحالية على الخادم قبل إعادة المحاولة.",
  );
}

function initialSetup(groups: Overview["groups"], country: string | null): CompanySetupInput {
  const year = new Date().getFullYear();
  return {
    groupId: groups[0]?.id ?? "",
    companyCode: "",
    companyName: "",
    baseCurrency: "",
    branchCode: "MAIN",
    branchName: "Head Office",
    countryCode: country ?? "",
    taxRegime: "",
    fiscalCalendar: "",
    fiscalYearCode: String(year),
    startsOn: `${year}-01-01`,
    endsOn: `${year}-12-31`,
  };
}

type OrganizationAdministrationWorkspaceProps = {
  tenantId: string;
  token: string;
  arabic: boolean;
  access?: "group" | "platform";
  onChanged?: () => void;
};

export function OrganizationAdministrationWorkspace(
  props: OrganizationAdministrationWorkspaceProps,
) {
  return (
    <ScopedOrganizationAdministrationWorkspace
      key={JSON.stringify([props.tenantId, props.token, props.access ?? "group"])}
      {...props}
    />
  );
}

function ScopedOrganizationAdministrationWorkspace({
  tenantId,
  token,
  arabic,
  access = "group",
  onChanged,
}: OrganizationAdministrationWorkspaceProps) {
  const [overviewState, setOverviewState] = useState<{ scopeKey: string; data: Overview } | null>(
    null,
  );
  const scopeKey = JSON.stringify([tenantId, token]);
  const overview = overviewState?.scopeKey === scopeKey ? overviewState.data : null;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState<CompanySetupInput>(() => initialSetup([], null));
  const [issues, setIssues] = useState<string[]>([]);
  const [setup, setSetup] = useState<SetupState | null>(null);
  const [expandedCompany, setExpandedCompany] = useState<string | null>(null);
  const [currencyDraft, setCurrencyDraft] = useState("");
  const [companyCurrencyChosen, setCompanyCurrencyChosen] = useState(false);
  const [referenceLists, setReferenceLists] = useState<ReferenceLists>({});
  const [notice, setNotice] = useState<string | null>(null);
  const label = (en: string, ar: string) => (arabic ? ar : en);

  async function refresh(signal?: AbortSignal) {
    setLoadError(null);
    try {
      const raw = await callRpc<unknown>("bmk_group_overview", { t: tenantId }, token, signal);
      if (signal?.aborted) return;
      const parsed = overviewShape.safeParse(raw);
      if (!parsed.success) throw new Error("The group overview response is incomplete.");
      setOverviewState({ scopeKey, data: parsed.data });
      setDraft((current) => ({
        ...current,
        groupId: current.groupId || parsed.data.groups[0]?.id || "",
        countryCode: current.countryCode || parsed.data.group_default_country || "",
      }));
      setCurrencyDraft((current) => current || parsed.data.presentation_currency || "");
    } catch (error) {
      if (signal?.aborted) return;
      setOverviewState(null);
      setLoadError(rpcError(error, label));
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    void callRpc<unknown>("bmk_reference_lists", {}, token, controller.signal)
      .then((raw) => {
        if (controller.signal.aborted) return;
        const parsed = referenceListsShape.safeParse(raw);
        setReferenceLists(parsed.success ? parsed.data : {});
      })
      .catch(() => {
        if (!controller.signal.aborted) setReferenceLists({});
      });
    return () => controller.abort();
    // refresh intentionally depends only on the authenticated scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, token]);

  useEffect(() => {
    if (companyCurrencyChosen || !draft.countryCode) return;
    const suggested = defaultCompanyCurrency(
      draft.countryCode,
      referenceLists.countries ?? [],
      referenceLists.currencies ?? [],
    );
    setDraft((current) =>
      current.baseCurrency === suggested ? current : { ...current, baseCurrency: suggested },
    );
  }, [companyCurrencyChosen, draft.countryCode, referenceLists]);

  const groupOptions = useMemo(() => overview?.groups ?? [], [overview]);

  async function saveGroupCurrency(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currency = currencyDraft.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      setNotice(
        label("Enter a valid three-letter currency code.", "أدخل رمز عملة صحيحًا من ثلاثة أحرف."),
      );
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await callRpc(
        "bmk_set_group_presentation_currency",
        { p_tenant_id: tenantId, p_currency: currency },
        token,
      );
      setNotice(label("Group presentation currency saved.", "حُفظت عملة عرض المجموعة."));
      await refresh();
      onChanged?.();
    } catch (error) {
      setNotice(rpcError(error, label));
    } finally {
      setBusy(false);
    }
  }

  function validateStep(next: number) {
    if (next === 2) {
      const found = validateCompanySetupInput(draft, overview?.companies.map((c) => c.code) ?? []);
      setIssues(found);
      if (found.length) return false;
    }
    if (next === 3 && !draft.fiscalYearCode.trim()) {
      setIssues(["fiscalYearCode"]);
      return false;
    }
    setIssues([]);
    setStep(next);
    return true;
  }

  async function createCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!overview || setup || busy) return;
    const found = validateCompanySetupInput(
      draft,
      overview.companies.map((c) => c.code),
    );
    setIssues(found);
    if (found.length) {
      setStep(
        found.some((key) => ["countryCode", "fiscalYearCode", "fiscalDates"].includes(key)) ? 2 : 1,
      );
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const id = await callRpc<string>(
        "bmk_group_create_company",
        {
          t: tenantId,
          p_group_id: draft.groupId,
          p_code: draft.companyCode.trim(),
          p_name: draft.companyName.trim(),
          p_currency: draft.baseCurrency.trim().toUpperCase(),
          p_branch_code: draft.branchCode.trim(),
          p_branch_name: draft.branchName.trim(),
        },
        token,
      );
      if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id))
        throw new Error("The server did not return a company identifier.");
      setSetup({
        companyId: id,
        input: { ...draft },
        chart: "pending",
        fiscal: "pending",
        settings: "pending",
        error: null,
      });
      setNotice(
        label(
          "Company created. Complete the remaining setup steps below.",
          "أُنشئت الشركة. أكمل خطوات التهيئة المتبقية أدناه.",
        ),
      );
      await refresh();
      onChanged?.();
    } catch (error) {
      setNotice(rpcError(error, label));
    } finally {
      setBusy(false);
    }
  }

  async function seedChart() {
    if (!setup || setup.chart === "ready" || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const rows = await callRpc<number>(
        "bmk_seed_accounts",
        { t: tenantId, c: setup.companyId },
        token,
      );
      setSetup((current) => (current ? { ...current, chart: "ready", error: null } : current));
      setNotice(
        label(
          `Starter chart setup completed (${rows} accounts returned by the server).`,
          `اكتملت تهيئة دليل البداية (أعاد الخادم ${rows} حسابًا).`,
        ),
      );
    } catch (error) {
      setSetup((current) => (current ? { ...current, error: "chart" } : current));
      setNotice(rpcError(error, label));
    } finally {
      setBusy(false);
    }
  }

  async function createFiscalYear() {
    if (!setup || setup.chart !== "ready" || setup.fiscal !== "pending" || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await callRpc<string>(
        "bmk_setup_fiscal_year",
        {
          t: tenantId,
          c: setup.companyId,
          year_code: setup.input.fiscalYearCode.trim(),
          starts_on: setup.input.startsOn,
          ends_on: setup.input.endsOn,
        },
        token,
      );
      setSetup((current) => (current ? { ...current, fiscal: "ready", error: null } : current));
      setNotice(
        label(
          "Fiscal year and open monthly periods created.",
          "أُنشئت السنة المالية وفتراتها الشهرية المفتوحة.",
        ),
      );
    } catch (error) {
      // This RPC inserts a year and periods. Do not retry blindly after an uncertain result.
      setSetup((current) =>
        current ? { ...current, fiscal: "unknown", error: "fiscal" } : current,
      );
      setNotice(
        label(
          `${rpcError(error, label)} Verify the fiscal year on the server before attempting another setup.`,
          `${rpcError(error, label)} تحقق من السنة المالية على الخادم قبل إعادة التهيئة.`,
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveCompanySettings() {
    if (!setup || setup.fiscal !== "ready" || setup.settings === "ready" || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await callRpc(
        "bmk_set_company_settings",
        {
          t: tenantId,
          c: setup.companyId,
          p_country: setup.input.countryCode.trim().toUpperCase() || null,
          p_tax_regime: setup.input.taxRegime.trim() || null,
          p_fiscal_calendar: setup.input.fiscalCalendar.trim() || null,
        },
        token,
      );
      setSetup((current) => (current ? { ...current, settings: "ready", error: null } : current));
      setNotice(
        label(
          "Company settings saved. The group admin remains assigned to this company.",
          "حُفظت إعدادات الشركة، وأُسند مدير المجموعة إلى الشركة.",
        ),
      );
      await refresh();
    } catch (error) {
      setSetup((current) => (current ? { ...current, error: "settings" } : current));
      setNotice(rpcError(error, label));
    } finally {
      setBusy(false);
    }
  }

  async function saveCompanySettingsFor(company: Company, form: FormData) {
    setBusy(true);
    setNotice(null);
    try {
      await callRpc(
        "bmk_set_company_settings",
        {
          t: tenantId,
          c: company.id,
          p_country:
            String(form.get("country") || "")
              .trim()
              .toUpperCase() || null,
          p_tax_regime: String(form.get("tax") || "").trim() || null,
          p_fiscal_calendar: String(form.get("calendar") || "").trim() || null,
        },
        token,
      );
      setNotice(
        label(
          "Company legal and calendar settings saved.",
          "حُفظت البيانات القانونية وإعدادات التقويم للشركة.",
        ),
      );
      await refresh();
      onChanged?.();
    } catch (error) {
      setNotice(rpcError(error, label));
    } finally {
      setBusy(false);
    }
  }

  async function saveCompanyModules(company: Company, codes: string[]) {
    setBusy(true);
    setNotice(null);
    try {
      await callRpc(
        "bmk_set_company_modules",
        { t: tenantId, c: company.id, p_enabled: codes },
        token,
      );
      setNotice(label("Company system access saved.", "حُفظت أنظمة الشركة المفعّلة."));
      await refresh();
      onChanged?.();
    } catch (error) {
      setNotice(rpcError(error, label));
    } finally {
      setBusy(false);
    }
  }

  async function inviteCompanyRole(company: Company, form: FormData) {
    const email = String(form.get("email") || "").trim();
    const role = String(form.get("role") || "") as AdminRole;
    if (!roles.some((item) => item.code === role) || !/^\S+@\S+\.\S+$/.test(email)) {
      setNotice(label("Enter a valid email and role.", "أدخل بريدًا إلكترونيًا ودورًا صالحين."));
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const inviteId = await callRpc<string>(
        "bmk_invite_admin",
        {
          t: tenantId,
          p_email: email,
          p_role: role,
          p_company_id: company.id,
        },
        token,
      );
      setNotice(
        label(
          `Access invitation recorded for ${email} (${role}). This operation does not send email; the user must sign in with this address to claim it. Reference ${inviteId}.`,
          `سُجلت دعوة صلاحية إلى ${email} بالدور ${role}. هذا الإجراء لا يرسل بريدًا؛ على المستخدم الدخول بهذا العنوان للمطالبة بها. المرجع ${inviteId}.`,
        ),
      );
    } catch (error) {
      setNotice(rpcError(error, label));
    } finally {
      setBusy(false);
    }
  }

  if (!overview)
    return (
      <section className="grid gap-3 rounded-xl border bg-card p-5">
        <h2 className="text-xl font-semibold">
          {label(
            access === "platform" ? "Organization details" : "Group administration",
            access === "platform" ? "تفاصيل المجموعة" : "إدارة المجموعة",
          )}
        </h2>
        {loadError ? (
          <p role="alert">{loadError}</p>
        ) : (
          <p role="status" aria-busy="true">
            {label("Loading group details…", "جارٍ تحميل تفاصيل المجموعة…")}
          </p>
        )}
        {loadError && (
          <Button variant="outline" onClick={() => void refresh()}>
            {label("Retry", "إعادة المحاولة")}
          </Button>
        )}
      </section>
    );

  return (
    <section className="grid gap-6">
      <header className="grid gap-2">
        <h2 className="text-xl font-semibold">
          {label(
            access === "platform" ? "Organization details" : "Group administration",
            access === "platform" ? "تفاصيل المجموعة" : "إدارة المجموعة",
          )}
        </h2>
        <p className="text-sm text-muted-foreground">
          {label(
            "Manage the companies and subscribed systems exposed by the authorized group RPCs. Data changes are checked again by the server.",
            "أدر الشركات والأنظمة المشمولة عبر واجهات المجموعة المعتمدة. يعيد الخادم التحقق من صلاحية كل تغيير.",
          )}
        </p>
        <p className="text-sm">
          {label("Subscription", "الاشتراك")}:{" "}
          {overview.subscription_active ? label("Active", "نشط") : label("Inactive", "غير نشط")}
        </p>
      </header>

      <form
        onSubmit={(event) => void saveGroupCurrency(event)}
        className="grid gap-3 rounded-xl border p-4 sm:grid-cols-[1fr_12rem_auto] sm:items-end"
      >
        <label className="grid gap-1 text-sm">
          {label("Group presentation currency", "عملة العرض للمجموعة")}
          <Input
            value={currencyDraft}
            maxLength={3}
            dir="ltr"
            onChange={(event) => setCurrencyDraft(event.target.value.toUpperCase())}
          />
        </label>
        <span className="text-xs text-muted-foreground sm:col-span-2">
          {label(
            "This sets the group reporting currency; it does not change company base currencies.",
            "يضبط هذا عملة تقارير المجموعة ولا يغيّر العملات الأساسية للشركات.",
          )}
        </span>
        <Button disabled={busy}>{label("Save group setting", "حفظ إعداد المجموعة")}</Button>
      </form>

      {notice && (
        <p role="status" className="break-words rounded-md border bg-muted/30 p-3 text-sm">
          {notice}
        </p>
      )}

      <section className="grid gap-3 rounded-xl border p-4">
        <div>
          <h3 className="font-semibold">
            {label("Create a company · guided setup", "إنشاء شركة · تهيئة موجهة")}
          </h3>
          <p className="text-sm text-muted-foreground">
            {label(
              "The wizard creates a company and branch, seeds the current starter chart, creates a fiscal year, and saves the legal and calendar settings.",
              "ينشئ المعالج شركة وفرعًا، ثم دليل البداية الحالي والسنة المالية والإعدادات القانونية والتقويمية.",
            )}
          </p>
        </div>
        {!setup ? (
          <>
            <ol
              className="grid gap-2 text-sm sm:grid-cols-3"
              aria-label={label("Setup steps", "خطوات التهيئة")}
            >
              {[
                label("1 · Company", "١ · الشركة"),
                label("2 · Finance", "٢ · المالية"),
                label("3 · Review", "٣ · المراجعة"),
              ].map((name, index) => (
                <li
                  key={name}
                  className={`rounded-md border p-2 ${step === index + 1 ? "bg-accent" : ""}`}
                  aria-current={step === index + 1 ? "step" : undefined}
                >
                  {name}
                </li>
              ))}
            </ol>
            <form
              onSubmit={(event) =>
                step < 3
                  ? (event.preventDefault(), validateStep(step + 1))
                  : void createCompany(event)
              }
              className="grid gap-4"
            >
              {step === 1 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm">
                    {label("Business group", "مجموعة الأعمال")}
                    <select
                      className="rounded-md border bg-card p-2"
                      value={draft.groupId}
                      onChange={(event) => setDraft({ ...draft, groupId: event.target.value })}
                    >
                      {groupOptions.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.code} — {group.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Company code", "رمز الشركة")}
                    <Input
                      required
                      maxLength={32}
                      value={draft.companyCode}
                      onChange={(event) => setDraft({ ...draft, companyCode: event.target.value })}
                      dir="ltr"
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Company legal name", "الاسم القانوني للشركة")}
                    <Input
                      required
                      maxLength={160}
                      value={draft.companyName}
                      onChange={(event) => setDraft({ ...draft, companyName: event.target.value })}
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Base currency", "العملة الأساسية")}
                    {referenceLists.currencies?.length ? (
                      <select
                        className="rounded-md border bg-card p-2"
                        required
                        value={draft.baseCurrency}
                        onChange={(event) => {
                          setCompanyCurrencyChosen(true);
                          setDraft({ ...draft, baseCurrency: event.target.value.toUpperCase() });
                        }}
                        dir="ltr"
                      >
                        <option value="">{label("Select currency", "اختر العملة")}</option>
                        {referenceLists.currencies.map((currency) => (
                          <option key={currency.code} value={currency.code}>
                            {currency.code} —{" "}
                            {arabic ? currency.name_ar || currency.name_en : currency.name_en}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        required
                        maxLength={3}
                        value={draft.baseCurrency}
                        onChange={(event) => {
                          setCompanyCurrencyChosen(true);
                          setDraft({ ...draft, baseCurrency: event.target.value.toUpperCase() });
                        }}
                        dir="ltr"
                      />
                    )}
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Main branch code", "رمز الفرع الرئيسي")}
                    <Input
                      required
                      maxLength={32}
                      value={draft.branchCode}
                      onChange={(event) => setDraft({ ...draft, branchCode: event.target.value })}
                      dir="ltr"
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Main branch name", "اسم الفرع الرئيسي")}
                    <Input
                      required
                      maxLength={160}
                      value={draft.branchName}
                      onChange={(event) => setDraft({ ...draft, branchName: event.target.value })}
                    />
                  </label>
                </div>
              )}
              {step === 2 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm">
                    {label("Country code", "رمز الدولة")}
                    {referenceLists.countries?.length ? (
                      <select
                        className="rounded-md border bg-card p-2"
                        value={draft.countryCode}
                        onChange={(event) =>
                          setDraft({ ...draft, countryCode: event.target.value.toUpperCase() })
                        }
                        dir="ltr"
                      >
                        <option value="">{label("Select country", "اختر الدولة")}</option>
                        {referenceLists.countries.map((country) => (
                          <option key={country.code} value={country.code}>
                            {arabic ? country.name_ar || country.name_en : country.name_en}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        maxLength={2}
                        value={draft.countryCode}
                        onChange={(event) =>
                          setDraft({ ...draft, countryCode: event.target.value.toUpperCase() })
                        }
                        dir="ltr"
                      />
                    )}
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Tax regime", "النظام الضريبي")}
                    <Input
                      value={draft.taxRegime}
                      onChange={(event) => setDraft({ ...draft, taxRegime: event.target.value })}
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Fiscal calendar", "التقويم المالي")}
                    <Input
                      value={draft.fiscalCalendar}
                      onChange={(event) =>
                        setDraft({ ...draft, fiscalCalendar: event.target.value })
                      }
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("First fiscal year code", "رمز السنة المالية الأولى")}
                    <Input
                      required
                      maxLength={20}
                      value={draft.fiscalYearCode}
                      onChange={(event) =>
                        setDraft({ ...draft, fiscalYearCode: event.target.value })
                      }
                      dir="ltr"
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Fiscal year starts", "بداية السنة المالية")}
                    <Input
                      required
                      type="date"
                      value={draft.startsOn}
                      onChange={(event) => setDraft({ ...draft, startsOn: event.target.value })}
                      dir="ltr"
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Fiscal year ends", "نهاية السنة المالية")}
                    <Input
                      required
                      type="date"
                      value={draft.endsOn}
                      onChange={(event) => setDraft({ ...draft, endsOn: event.target.value })}
                      dir="ltr"
                    />
                  </label>
                  <p className="text-sm text-muted-foreground sm:col-span-2">
                    {label(
                      "Starter chart uses the existing server seed (a basic two-level chart). A shared five-level group chart and spreadsheet import are not yet supported by the current database contract.",
                      "يستخدم دليل البداية الموجود على الخادم (مستويان أساسيان). لا يدعم عقد قاعدة البيانات الحالي دليل مجموعة موحدًا بخمسة مستويات أو استيراد الجداول.",
                    )}
                  </p>
                </div>
              )}
              {step === 3 && (
                <dl className="grid gap-2 sm:grid-cols-2">
                  {[
                    [
                      label("Group", "المجموعة"),
                      groupOptions.find((g) => g.id === draft.groupId)?.name ?? "—",
                    ],
                    [
                      label("Company", "الشركة"),
                      `${draft.companyCode.trim()} — ${draft.companyName.trim()}`,
                    ],
                    [label("Currency", "العملة"), draft.baseCurrency.toUpperCase()],
                    [
                      label("Branch", "الفرع"),
                      `${draft.branchCode.trim()} — ${draft.branchName.trim()}`,
                    ],
                    [
                      label("Country / tax", "الدولة / الضريبة"),
                      `${draft.countryCode || "—"} / ${draft.taxRegime || "—"}`,
                    ],
                    [
                      label("Fiscal year", "السنة المالية"),
                      `${draft.fiscalYearCode} · ${draft.startsOn} → ${draft.endsOn}`,
                    ],
                  ].map(([name, value]) => (
                    <div key={name} className="rounded-md border p-3">
                      <dt className="text-xs text-muted-foreground">{name}</dt>
                      <dd
                        className="break-words font-medium"
                        dir={name === label("Fiscal year", "السنة المالية") ? "ltr" : undefined}
                      >
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
              {issues.length > 0 && (
                <p role="alert" className="text-sm text-destructive">
                  {label(
                    `Please correct: ${issues.join(", ")}.`,
                    `يرجى تصحيح الحقول: ${issues.join("، ")}.`,
                  )}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {step > 1 && (
                  <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
                    {label("Back", "السابق")}
                  </Button>
                )}
                {step < 3 ? (
                  <Button type="submit" disabled={groupOptions.length === 0}>
                    {label("Continue", "متابعة")}
                  </Button>
                ) : (
                  <Button type="submit" disabled={busy || !overview.subscription_active}>
                    {busy
                      ? label("Creating…", "جارٍ الإنشاء…")
                      : label("Create and continue setup", "إنشاء ومتابعة التهيئة")}
                  </Button>
                )}
              </div>
            </form>
          </>
        ) : (
          <div className="grid gap-3 rounded-lg bg-muted/20 p-3">
            <p className="text-sm">
              {label("Company created", "أُنشئت الشركة")}:{" "}
              <bdi dir="ltr" className="font-mono">
                {setup.input.companyCode} · {setup.companyId}
              </bdi>
            </p>
            <ol className="grid gap-2 text-sm sm:grid-cols-3">
              <li className="rounded border p-2">
                {setup.chart === "ready" ? "✓" : "1"} {label("Starter chart", "دليل البداية")}
              </li>
              <li className="rounded border p-2">
                {setup.fiscal === "ready" ? "✓" : setup.fiscal === "unknown" ? "?" : "2"}{" "}
                {label("Fiscal year", "السنة المالية")}
              </li>
              <li className="rounded border p-2">
                {setup.settings === "ready" ? "✓" : "3"}{" "}
                {label("Legal settings", "الإعدادات القانونية")}
              </li>
            </ol>
            {setup.chart === "pending" && (
              <Button disabled={busy} onClick={() => void seedChart()}>
                {label("Install starter chart", "تهيئة دليل البداية")}
              </Button>
            )}
            {setup.chart === "ready" && setup.fiscal === "pending" && (
              <Button disabled={busy} onClick={() => void createFiscalYear()}>
                {label("Create fiscal year and periods", "إنشاء السنة والفترات المالية")}
              </Button>
            )}
            {setup.fiscal === "unknown" && (
              <p role="alert" className="text-sm">
                {label(
                  "Fiscal-year creation may have reached the server. Inspect the fiscal calendar before creating another year; blind retry is disabled.",
                  "ربما وصل طلب إنشاء السنة إلى الخادم. افحص التقويم المالي قبل إنشاء سنة أخرى؛ إعادة المحاولة العمياء متوقفة.",
                )}
              </p>
            )}
            {setup.fiscal === "ready" && setup.settings === "pending" && (
              <Button disabled={busy} onClick={() => void saveCompanySettings()}>
                {label("Save company settings", "حفظ إعدادات الشركة")}
              </Button>
            )}
            {setup.settings === "ready" && (
              <p role="status" className="font-medium">
                {label(
                  "Company setup completed. The creating group admin is assigned to it.",
                  "اكتملت تهيئة الشركة، وأُسند مدير المجموعة الذي أنشأها إليها.",
                )}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="grid gap-3">
        <h3 className="font-semibold">{label("Companies", "الشركات")}</h3>
        {overview.companies.length === 0 ? (
          <p className="rounded-md border p-3 text-sm">
            {label(
              "No companies are provisioned. A platform admin must create the first company before a group admin receives a company scope.",
              "لا توجد شركات. يجب على مدير المنصة إنشاء أول شركة قبل حصول مدير المجموعة على نطاق شركة.",
            )}
          </p>
        ) : (
          overview.companies.map((company) => (
            <CompanyAdminCard
              key={company.id}
              tenantId={tenantId}
              company={company}
              overview={overview}
              token={token}
              arabic={arabic}
              busy={busy}
              expanded={expandedCompany === company.id}
              onExpand={() =>
                setExpandedCompany(expandedCompany === company.id ? null : company.id)
              }
              onSaveSettings={(form) => void saveCompanySettingsFor(company, form)}
              onSaveModules={(codes) => void saveCompanyModules(company, codes)}
              onInvite={(form) => void inviteCompanyRole(company, form)}
            />
          ))
        )}
      </section>

      <aside className="grid gap-1 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        <strong>
          {label("Capabilities requiring new server contracts", "قدرات تحتاج واجهات خادم جديدة")}
        </strong>
        <span>
          {label(
            "Group/company logos and registry/tax numbers, a shared five-level group chart with Excel import/export, a complete user directory and field-level role matrix are not present in the current authorized RPC contract. This screen does not simulate them.",
            "شعارات وبيانات السجل والرقم الضريبي، ودليل مجموعة موحد بخمسة مستويات واستيراد Excel، ودليل مستخدمين كامل ومصفوفة صلاحيات على مستوى الحقول غير موجودة في واجهات الخادم المعتمدة حاليًا. لا تحاكي هذه الشاشة تلك الوظائف.",
          )}
        </span>
      </aside>
    </section>
  );
}

function CompanyAdminCard({
  tenantId,
  company,
  overview,
  token,
  arabic,
  busy,
  expanded,
  onExpand,
  onSaveSettings,
  onSaveModules,
  onInvite,
}: {
  tenantId: string;
  company: Company;
  overview: Overview;
  token: string;
  arabic: boolean;
  busy: boolean;
  expanded: boolean;
  onExpand: () => void;
  onSaveSettings: (form: FormData) => void;
  onSaveModules: (codes: string[]) => void;
  onInvite: (form: FormData) => void;
}) {
  const label = (en: string, ar: string) => (arabic ? ar : en);
  const [enabled, setEnabled] = useState<string[]>([]);
  const [chartOpen, setChartOpen] = useState(false);
  const [settings, setSettings] = useState<{
    country_code: string | null;
    tax_regime: string | null;
    fiscal_calendar: string | null;
  } | null>(null);
  const [settingsError, setSettingsError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    if (!expanded)
      return () => {
        cancelled = true;
      };
    setSettings(null);
    setSettingsError(false);
    void callRpc<unknown>("bmk_company_settings_get", { t: tenantId, c: company.id }, token)
      .then((raw) => {
        const parsed = z
          .object({
            company_id: z.uuid(),
            country_code: z.string().nullable(),
            tax_regime: z.string().nullable(),
            fiscal_calendar: z.string().nullable(),
          })
          .safeParse(raw);
        if (!cancelled && parsed.success) setSettings(parsed.data);
        else if (!cancelled) setSettingsError(true);
      })
      .catch(() => {
        if (!cancelled) setSettingsError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [company.id, expanded, overview, tenantId, token]);
  useEffect(() => {
    setEnabled(
      overview.modules
        .map((module) => module.code)
        .filter((code) => !company.disabled_modules.includes(code)),
    );
  }, [company.id, company.disabled_modules, overview.modules]);

  return (
    <article className="grid gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="font-semibold">{company.name}</h4>
          <p className="text-xs text-muted-foreground" dir="ltr">
            {company.code} · {company.base_currency}
          </p>
          <p className="text-xs text-muted-foreground">
            {company.country_code ?? "—"} · {company.tax_regime ?? "—"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" aria-expanded={expanded} onClick={onExpand}>
            {expanded
              ? label("Close settings", "إغلاق الإعدادات")
              : label("Company settings and access", "إعدادات الشركة وصلاحياتها")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-expanded={chartOpen}
            onClick={() => setChartOpen((open) => !open)}
          >
            {chartOpen
              ? label("Close chart", "إغلاق الدليل")
              : label("Chart of accounts", "دليل الحسابات")}
          </Button>
        </div>
      </div>
      {expanded && (
        <div className="grid gap-4 border-t pt-3">
          {settings ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                onSaveSettings(new FormData(event.currentTarget));
              }}
              className="grid gap-2 sm:grid-cols-3"
            >
              <label className="grid gap-1 text-sm">
                {label("Country", "الدولة")}
                <Input
                  name="country"
                  maxLength={2}
                  defaultValue={settings.country_code ?? ""}
                  dir="ltr"
                />
              </label>
              <label className="grid gap-1 text-sm">
                {label("Tax regime", "النظام الضريبي")}
                <Input name="tax" defaultValue={settings.tax_regime ?? ""} />
              </label>
              <label className="grid gap-1 text-sm">
                {label("Fiscal calendar", "التقويم المالي")}
                <Input name="calendar" defaultValue={settings.fiscal_calendar ?? ""} />
              </label>
              <Button disabled={busy} className="sm:col-span-3 sm:w-fit">
                {label("Save settings", "حفظ الإعدادات")}
              </Button>
            </form>
          ) : (
            <p role={settingsError ? "alert" : "status"} aria-busy={!settingsError}>
              {settingsError
                ? label(
                    "Company settings are not available to this role; no settings can be changed here.",
                    "إعدادات الشركة غير متاحة لهذا الدور؛ لن تُجرى تغييرات عليها.",
                  )
                : label(
                    "Loading authorized company settings…",
                    "جارٍ تحميل إعدادات الشركة المصرح بها…",
                  )}
            </p>
          )}
          <fieldset className="grid gap-2">
            <legend className="font-medium">{label("Company systems", "أنظمة الشركة")}</legend>
            <div className="flex flex-wrap gap-3">
              {overview.modules.map((module) => (
                <label key={module.code} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={enabled.includes(module.code)}
                    onChange={(event) =>
                      setEnabled((current) =>
                        event.target.checked
                          ? [...current, module.code]
                          : current.filter((code) => code !== module.code),
                      )
                    }
                  />
                  {module.name}
                </label>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onSaveModules(enabled)}
              className="sm:w-fit"
            >
              {label("Save enabled systems", "حفظ الأنظمة المفعّلة")}
            </Button>
          </fieldset>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onInvite(new FormData(event.currentTarget));
              event.currentTarget.reset();
            }}
            className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <label className="grid gap-1 text-sm">
              {label("Invite by email", "دعوة بالبريد الإلكتروني")}
              <Input type="email" name="email" required dir="ltr" />
            </label>
            <label className="grid gap-1 text-sm">
              {label("Assigned role", "الدور المعيّن")}
              <select
                className="rounded-md border bg-card p-2"
                name="role"
                defaultValue="company_admin"
              >
                {roles.map((role) => (
                  <option key={role.code} value={role.code}>
                    {arabic ? role.ar : role.en}
                  </option>
                ))}
              </select>
            </label>
            <Button disabled={busy}>{label("Create access invite", "إنشاء دعوة صلاحية")}</Button>
            <p className="text-xs text-muted-foreground sm:col-span-3">
              {label(
                "The current invite API records access and sends no email. The recipient must sign in with this address to claim it. The backend currently supports fixed roles; this is not a per-screen or per-field permission editor.",
                "تسجل واجهة الدعوات الصلاحية ولا ترسل بريدًا. على المدعو الدخول بهذا العنوان للمطالبة بها. يدعم الخادم أدوارًا ثابتة؛ هذه ليست أداة لتحرير صلاحيات الشاشات والحقول.",
              )}
            </p>
          </form>
        </div>
      )}
      {chartOpen && (
        <ChartOfAccountsWorkspace
          tenantId={tenantId}
          companyId={company.id}
          token={token}
          arabic={arabic}
        />
      )}
    </article>
  );
}
