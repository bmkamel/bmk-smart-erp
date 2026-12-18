import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { AdminMfaEnrollment } from "@/components/erp/AdminMfaEnrollment";
import { Input } from "@/components/ui/input";
import { callRpc, scopedArgs, RpcError, type Scope } from "@/lib/bmk/rpc";
import {
  settingsSchema,
  referenceSchema,
  numberingSchema,
  numberingArgs,
  sequenceValue,
} from "@/lib/bmk/financialWorkspace";

type Props = {
  scope: Scope & { company_name: string };
  token: string;
  arabic: boolean;
  onNavigate: (id: string) => void;
  destinations: readonly string[];
};
type Loaded = {
  settings: z.infer<typeof settingsSchema>;
  reference: z.infer<typeof referenceSchema>;
  numbering: z.infer<typeof numberingSchema> | null;
};
const selectClass = "w-full rounded-md border bg-background p-2 text-sm";

export function ConfigurationCenter({ scope, token, arabic, onNavigate, destinations }: Props) {
  const l = (en: string, ar: string) => (arabic ? ar : en);
  const [revision, reload] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; value: Loaded } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(false);
  const key = JSON.stringify([scope.tenant_id, scope.company_id, scope.branch_id, token, revision]);
  const { tenant_id, company_id, branch_id } = scope;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    const currentScope = { tenant_id, company_id, branch_id };
    setMessage("");
    void Promise.all([
      callRpc(
        "bmk_company_settings_get",
        scopedArgs("bmk_company_settings_get", currentScope),
        token,
        ctrl.signal,
      ),
      callRpc("bmk_reference_lists", {}, token, ctrl.signal),
      callRpc(
        "bmk_numbering_workspace",
        scopedArgs("bmk_numbering_workspace", currentScope),
        token,
        ctrl.signal,
      )
        .then((v) => numberingSchema.parse(v))
        .catch(() => null),
    ])
      .then(([raw, ref, numbering]) => {
        const settings = settingsSchema.parse(raw);
        if (settings.company_id !== company_id) throw new Error("Scope mismatch");
        const reference = referenceSchema.parse(ref);
        if (!ctrl.signal.aborted) setLoaded({ key, value: { settings, reference, numbering } });
      })
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setError({ key, message: e instanceof RpcError && e.denied ? "denied" : "load" });
      });
    return () => ctrl.abort();
  }, [key, tenant_id, company_id, branch_id, token]);
  const data = loaded?.key === key ? loaded.value : null;
  async function save(e: FormEvent<HTMLFormElement>, operation: (f: FormData) => Promise<unknown>) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    const form = new FormData(e.currentTarget);
    try {
      await operation(form);
      if (mounted.current) {
        reload((v) => v + 1);
      }
    } catch (err) {
      if (mounted.current)
        setMessage(
          err instanceof RpcError && err.denied
            ? l("Access denied.", "تم رفض الوصول.")
            : l(
                "Save failed or configuration changed. Reload and check the values.",
                "تعذر الحفظ أو تغيرت الإعدادات. أعد التحميل وتحقق من القيم.",
              ),
        );
    } finally {
      lock.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  const shortcuts: [string, string, string][] = (
    [
      [
        "masterdata",
        "Master data, taxes and exchange rates",
        "البيانات الرئيسية والضرائب وأسعار الصرف",
      ],
      ["partners", "Business partners", "شركاء الأعمال"],
      ["modules", "Module activation", "تفعيل الوحدات"],
      ["journal", "Journal workspace and periods", "القيود والفترات المالية"],
      ["financial-reports", "Financial reports", "التقارير المالية"],
    ] as [string, string, string][]
  ).filter(([id]) => destinations.includes(id));
  return (
    <section className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div>
          <h2 className="text-xl font-semibold">
            {l("Nexus Configuration Center", "مركز تهيئة Nexus")}
          </h2>
          <p className="text-sm text-muted-foreground">{scope.company_name}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => reload((v) => v + 1)}
        >
          {l("Refresh", "تحديث")}
        </Button>
      </header>
      {message && (
        <p role="alert" className="rounded-md border p-3 text-sm">
          {message}
        </p>
      )}
      {!data ? (
        <p role="status" className="rounded-md border p-4 text-sm">
          {error?.key === key
            ? error.message === "denied"
              ? l("Company settings access denied.", "لا تتوفر صلاحية إعدادات الشركة.")
              : l("Configuration could not be loaded. Retry.", "تعذر تحميل التهيئة. أعد المحاولة.")
            : l("Loading company configuration…", "جارٍ تحميل تهيئة الشركة…")}
        </p>
      ) : (
        <>
          <form
            key={key}
            className="grid gap-4 rounded-lg border bg-card p-4"
            onSubmit={(e) =>
              void save(e, async (f) => {
                const country = String(f.get("country") ?? "");
                if (
                  country &&
                  !data.reference.countries.some((c) => c.code === country) &&
                  country !== data.settings.country_code
                )
                  throw new Error("Unknown country");
                const latest = settingsSchema.parse(
                  await callRpc(
                    "bmk_company_settings_get",
                    scopedArgs("bmk_company_settings_get", scope),
                    token,
                  ),
                );
                if (JSON.stringify(latest) !== JSON.stringify(data.settings))
                  throw new Error("Concurrent change");
                const policy = String(f.get("posting_policy") ?? "maker_checker_poster");
                if (policy !== "direct" && policy !== "maker_checker_poster")
                  throw new Error("Invalid posting policy");
                await callRpc(
                  "bmk_set_company_settings",
                  scopedArgs("bmk_set_company_settings", scope, {
                    p_country: country,
                    p_tax_regime: String(f.get("tax") ?? "").trim(),
                    p_fiscal_calendar: String(f.get("calendar") ?? "").trim(),
                  }),
                  token,
                );
                if (policy !== data.settings.posting_policy)
                  await callRpc(
                    "bmk_set_company_posting_policy",
                    scopedArgs("bmk_set_company_posting_policy", scope, { p_policy: policy }),
                    token,
                  );
              })
            }
          >
            <h3 className="font-semibold">
              {l("Company localization", "التوطين وإعدادات الشركة")}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                {l("Functional currency (read only)", "العملة الوظيفية (للقراءة فقط)")}
                <Input value={data.settings.base_currency} readOnly dir="ltr" />
              </label>
              <label className="grid gap-1 text-sm">
                {l("Group presentation currency", "عملة عرض المجموعة")}
                <Input
                  value={data.settings.group_presentation_currency ?? "—"}
                  readOnly
                  dir="ltr"
                />
              </label>
              <label className="grid gap-1 text-sm">
                {l("Country", "الدولة")}
                <select
                  name="country"
                  defaultValue={data.settings.country_code ?? ""}
                  className={selectClass}
                >
                  <option value="">{l("Not configured", "غير محددة")}</option>
                  {data.settings.country_code &&
                    !data.reference.countries.some(
                      (c) => c.code === data.settings.country_code,
                    ) && (
                      <option value={data.settings.country_code}>
                        {data.settings.country_code}
                      </option>
                    )}
                  {data.reference.countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {arabic ? c.name_ar : c.name_en} ({c.code})
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                {l("Group default country", "الدولة الافتراضية للمجموعة")}
                <Input value={data.settings.group_default_country ?? "—"} readOnly dir="ltr" />
              </label>
              <label className="grid gap-1 text-sm">
                {l("Tax regime identifier", "معرف النظام الضريبي")}
                <Input name="tax" defaultValue={data.settings.tax_regime ?? ""} />
              </label>
              <label className="grid gap-1 text-sm">
                {l("Posting policy", "سياسة الترحيل")}
                <select
                  name="posting_policy"
                  defaultValue={data.settings.posting_policy}
                  className={selectClass}
                >
                  <option value="maker_checker_poster">
                    {l(
                      "Entry, review and posting (separate people)",
                      "إدخال ومراجعة وترحيل (أشخاص منفصلون)",
                    )}
                  </option>
                  <option value="direct">
                    {l(
                      "Direct posting: save posts automatically",
                      "ترحيل مباشر: الحفظ يرحّل تلقائياً",
                    )}
                  </option>
                </select>
                <span className="text-xs text-muted-foreground">
                  {l(
                    "For companies without enough users for separation of duties. Direct posting still enforces balance, period, account and audit checks on the server.",
                    "للشركات التي لا يتوفر لديها عدد كافٍ من المستخدمين لفصل المهام. يظل الترحيل المباشر خاضعاً لتحقق الخادم من التوازن والفترة والحسابات والتدقيق.",
                  )}
                </span>
              </label>
              <label className="grid gap-1 text-sm">
                {l("Fiscal calendar identifier", "معرف التقويم المالي")}
                <Input name="calendar" defaultValue={data.settings.fiscal_calendar ?? ""} />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              {l(
                "These settings are metadata. Saving does not change the functional currency, generate fiscal periods, migrate tax rules or certify local compliance.",
                "هذه إعدادات وصفية. الحفظ لا يغير العملة الوظيفية أو ينشئ الفترات أو يرحّل القواعد الضريبية أو يثبت الامتثال المحلي.",
              )}
            </p>
            <Button disabled={busy} className="w-fit">
              {busy
                ? l("Saving…", "جارٍ الحفظ…")
                : l("Save company settings", "حفظ إعدادات الشركة")}
            </Button>
          </form>
          <section className="grid gap-3 rounded-lg border bg-card p-4">
            <h3 className="font-semibold">{l("Entity numbering", "ترقيم السجلات")}</h3>
            <p className="text-xs text-muted-foreground">
              {l(
                "Only existing, active company-specific schemes can be edited here. Group defaults are read only. The server must keep sequences monotonic.",
                "يمكن تعديل مخططات الشركة الحالية والنشطة فقط. إعدادات المجموعة للقراءة فقط. يجب أن يمنع الخادم تراجع التسلسل.",
              )}
            </p>
            {!data.numbering ? (
              <p className="text-sm">
                {l("Numbering access unavailable.", "إعدادات الترقيم غير متاحة.")}
              </p>
            ) : data.numbering.schemes.length === 0 ? (
              <p className="text-sm">
                {l("No numbering schemes returned.", "لا توجد مخططات ترقيم.")}
              </p>
            ) : (
              data.numbering.schemes
                .filter((s) => s.company_id === null || s.company_id === company_id)
                .map((s) => {
                  const next = sequenceValue(s.seq_next),
                    editable = s.active && s.company_id === company_id && next !== null;
                  return (
                    <form
                      key={key + s.id}
                      className="grid gap-2 rounded-md border p-3"
                      onSubmit={(e) =>
                        void save(e, async (f) => {
                          if (!editable) throw new Error("Read only");
                          const args = numberingArgs({
                            entity_type: s.entity_type,
                            prefix: String(f.get("prefix") ?? ""),
                            suffix: String(f.get("suffix") ?? ""),
                            separator: String(f.get("separator") ?? ""),
                            pad: String(f.get("pad") ?? ""),
                            next: String(f.get("next") ?? ""),
                          });
                          await callRpc(
                            "bmk_set_numbering_scheme",
                            scopedArgs("bmk_set_numbering_scheme", scope, args),
                            token,
                          );
                        })
                      }
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <bdi className="font-medium" dir="ltr">
                          {s.entity_type}
                        </bdi>
                        <span className="text-xs text-muted-foreground">
                          {s.company_id === null
                            ? l("Group default", "إعداد المجموعة")
                            : s.active
                              ? l("Company scheme", "مخطط الشركة")
                              : l("Inactive", "غير نشط")}
                        </span>
                      </div>
                      <fieldset disabled={!editable || busy} className="grid gap-2 sm:grid-cols-3">
                        {(
                          [
                            ["prefix", l("Prefix", "بادئة"), s.prefix],
                            ["suffix", l("Suffix", "لاحقة"), s.suffix],
                            ["separator", l("Separator", "فاصل"), s.separator],
                            ["pad", l("Digits", "عدد الخانات"), String(s.pad)],
                            [
                              "next",
                              l("Next number (minimum)", "الرقم التالي (الحد الأدنى)"),
                              next ?? "",
                            ],
                          ] as const
                        ).map(([name, label, value]) => (
                          <label key={name} className="grid gap-1 text-sm">
                            {label}
                            <Input
                              name={name}
                              defaultValue={value}
                              dir="ltr"
                              required={name === "pad" || name === "next"}
                              inputMode={name === "pad" || name === "next" ? "numeric" : undefined}
                            />
                          </label>
                        ))}
                      </fieldset>
                      {editable ? (
                        <Button type="submit" variant="outline" className="w-fit" disabled={busy}>
                          {l("Save scheme", "حفظ المخطط")}
                        </Button>
                      ) : next === null ? (
                        <p className="text-xs">
                          {l(
                            "Exact next number unavailable; editing disabled.",
                            "الرقم التالي الدقيق غير متاح؛ التعديل معطل.",
                          )}
                        </p>
                      ) : null}
                    </form>
                  );
                })
            )}
          </section>
          <details className="rounded-lg border bg-card p-4">
            <summary className="cursor-pointer font-semibold">
              {l("Active currency catalog", "دليل العملات النشطة")}
            </summary>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="p-2 text-start">{l("Code", "الرمز")}</th>
                    <th className="p-2 text-start">{l("Currency", "العملة")}</th>
                    <th className="p-2 text-start">{l("Decimal places", "المنازل العشرية")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.reference.currencies.map((c) => (
                    <tr key={c.code} className="border-t">
                      <td className="p-2">
                        <bdi dir="ltr">{c.code}</bdi>
                      </td>
                      <td className="p-2">{arabic ? c.name_ar : c.name_en}</td>
                      <td className="p-2">{c.decimals}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
      <AdminMfaEnrollment arabic={arabic} token={token} />
      {shortcuts.length > 0 && (
        <section className="grid gap-2 rounded-lg border p-4">
          <h3 className="font-semibold">
            {l("Related configuration and finance workspaces", "مساحات التهيئة والمالية المرتبطة")}
          </h3>
          <div className="flex flex-wrap gap-2">
            {shortcuts.map(([id, en, ar]) => (
              <Button key={id} type="button" variant="outline" onClick={() => onNavigate(id)}>
                {l(en, ar)}
              </Button>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
