import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { callRpc, RpcError } from "@/lib/bmk/rpc";
import {
  addCompany,
  applyPlan,
  initialWizard,
  nextStep,
  parseWizard,
  prevStep,
  serializeWizard,
  setMode,
  validateWizardStep,
  wizardSteps,
  wizardStorageKey,
  type SetupWizardState,
  type WizardCompany,
} from "@/lib/bmk/setupWizard";

type Overview = {
  groups: { id: string; code: string; name: string }[];
  companies: { code: string }[];
  presentation_currency: string | null;
};

export function SetupWizard({
  token,
  arabic,
  tenantId,
}: {
  token: string;
  arabic: boolean;
  tenantId: string;
}) {
  const l = (en: string, ar: string) => (arabic ? ar : en);
  const [s, setS] = useState<SetupWizardState>(
    () =>
      parseWizard(
        typeof localStorage !== "undefined"
          ? localStorage.getItem(wizardStorageKey(tenantId))
          : null,
      ) ?? initialWizard(),
  );
  const [overview, setOverview] = useState<Overview | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const steps = wizardSteps(s);
  const step = steps[Math.min(s.step, steps.length - 1)] ?? "mode";
  const existing = overview?.companies.map((c) => c.code) ?? [];

  useEffect(() => {
    localStorage.setItem(wizardStorageKey(tenantId), serializeWizard(s));
  }, [s, tenantId]);
  useEffect(() => {
    void callRpc<Overview>("bmk_group_overview", { t: tenantId }, token)
      .then((o) => {
        setOverview(o);
        setS((v) =>
          v.groupName
            ? v
            : {
                ...v,
                groupName: o.groups[0]?.name ?? "",
                presentationCurrency: o.presentation_currency ?? "",
              },
        );
      })
      .catch(() =>
        setNotice(
          l(
            "Could not load group data; check your role.",
            "تعذر تحميل بيانات المجموعة؛ تحقق من صلاحيتك.",
          ),
        ),
      );
  }, [tenantId, token]); // eslint-disable-line react-hooks/exhaustive-deps

  const patchCompany = (i: number, patch: Partial<WizardCompany>) =>
    setS((v) => ({
      ...v,
      companies: v.companies.map((c, j) => (j === i ? { ...c, ...patch } : c)),
    }));

  async function apply() {
    const groupId = overview?.groups[0]?.id;
    if (!groupId) {
      setNotice(l("No group found for this account.", "لا توجد مجموعة لهذا الحساب."));
      return;
    }
    if (validateWizardStep(s, existing).length) {
      setNotice(l("Fix the highlighted fields first.", "صحّح الحقول أولاً."));
      return;
    }
    setBusy(true);
    let state = s;
    for (let i = 0; i < state.companies.length; i++) {
      let c = state.companies[i]!;
      try {
        for (const op of applyPlan(c)) {
          if (op === "create") {
            const id = await callRpc<string>(
              "bmk_group_create_company",
              {
                t: tenantId,
                p_group_id: groupId,
                p_code: c.companyCode.trim(),
                p_name: c.companyName.trim(),
                p_currency: c.baseCurrency.trim().toUpperCase(),
                p_branch_code: c.branchCode.trim(),
                p_branch_name: c.branchName.trim(),
              },
              token,
            );
            c = { ...c, companyId: id, progress: "created" };
          } else if (op === "chart") {
            await callRpc("bmk_seed_accounts", { t: tenantId, c: c.companyId }, token);
            c = { ...c, progress: "chart" };
          } else if (op === "fiscal") {
            await callRpc(
              "bmk_setup_fiscal_year",
              {
                t: tenantId,
                c: c.companyId,
                year_code: c.fiscalYearCode.trim(),
                starts_on: c.startsOn,
                ends_on: c.endsOn,
              },
              token,
            );
            c = { ...c, progress: "fiscal" };
          } else {
            await callRpc(
              "bmk_set_company_settings",
              {
                t: tenantId,
                c: c.companyId,
                p_country: c.countryCode.trim().toUpperCase() || null,
                p_tax_regime: c.taxRegime.trim() || null,
                p_fiscal_calendar: c.fiscalCalendar.trim() || null,
              },
              token,
            );
            let policyPending = false;
            try {
              await callRpc(
                "bmk_set_company_posting_policy",
                { t: tenantId, c: c.companyId, p_policy: c.postingPolicy },
                token,
              );
            } catch (e) {
              // Migration 0073 not applied live yet: keep the explicit choice in
              // wizard state and warn; never claim direct posting is active.
              if (e instanceof RpcError && (e.status === 404 || e.code === "PGRST202"))
                policyPending = true;
              else throw e;
            }
            c = {
              ...c,
              progress: "done",
              error: policyPending
                ? l(
                    "Posting policy choice saved in the wizard; it activates after migration 0073 is applied.",
                    "حُفظ اختيار سياسة الترحيل في المعالج؛ يُفعّل بعد تطبيق الترحيل 0073.",
                  )
                : null,
            };
          }
          state = { ...state, companies: state.companies.map((x, j) => (j === i ? c : x)) };
          setS(state);
        }
      } catch (e) {
        c = { ...c, progress: "failed", error: e instanceof Error ? e.message : "failed" };
        state = { ...state, companies: state.companies.map((x, j) => (j === i ? c : x)) };
        setS(state);
        setNotice(
          l(
            `Stopped at ${c.companyName || c.companyCode}. Progress is saved; fix and resume.`,
            `توقف عند ${c.companyName || c.companyCode}. التقدم محفوظ؛ صحّح واستكمل.`,
          ),
        );
        setBusy(false);
        return;
      }
    }
    setS({ ...state, finished: true });
    setNotice(
      l(
        "Setup complete. You can rerun the wizard to add more companies.",
        "اكتملت التهيئة. يمكنك إعادة تشغيل المعالج لإضافة شركات.",
      ),
    );
    setBusy(false);
  }

  const field = (label: string, value: string, onChange: (v: string) => void, type = "text") => (
    <label className="grid gap-1 text-sm">
      {label}
      <Input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11"
      />
    </label>
  );
  const ci = step.startsWith("company:") ? Number(step.split(":")[1]) : -1;
  const company = ci >= 0 ? s.companies[ci] : undefined;

  return (
    <section
      dir={arabic ? "rtl" : "ltr"}
      className="grid gap-4 rounded-lg border bg-card p-4 text-start"
      aria-label={l("Setup Wizard", "معالج الإعداد")}
    >
      <header>
        <h3 className="text-lg font-semibold">{l("Setup Wizard", "معالج الإعداد")}</h3>
        <p className="text-sm text-muted-foreground">
          {l("Step", "خطوة")} {Math.min(s.step + 1, steps.length)} / {steps.length} ·{" "}
          {l(
            "Progress is saved automatically; resume anytime.",
            "يُحفظ التقدم تلقائياً؛ استكمل في أي وقت.",
          )}
        </p>
        <progress
          value={Math.min(s.step + 1, steps.length)}
          max={steps.length}
          className="w-full"
        />
      </header>

      {step === "mode" && (
        <fieldset className="grid gap-2">
          <legend className="font-medium">
            {l(
              "Is this a group of companies or a single company?",
              "هل هذه مجموعة شركات أم شركة واحدة؟",
            )}
          </legend>
          {(["group", "single"] as const).map((m) => (
            <Button
              key={m}
              type="button"
              variant={s.mode === m ? "default" : "outline"}
              className="min-h-11"
              onClick={() => setS(setMode(s, m))}
            >
              {m === "group"
                ? l("Group of companies", "مجموعة شركات")
                : l("Single company", "شركة واحدة")}
            </Button>
          ))}
        </fieldset>
      )}
      {step === "group" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {field(l("Group name", "اسم المجموعة"), s.groupName, (v) => setS({ ...s, groupName: v }))}
          {field(
            l("Presentation currency (e.g. AED)", "عملة العرض (مثال AED)"),
            s.presentationCurrency,
            (v) => setS({ ...s, presentationCurrency: v.toUpperCase() }),
          )}
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {l(
              "The group is set up first, then each company is created and configured in turn.",
              "تُهيأ المجموعة أولاً، ثم تُنشأ كل شركة وتُضبط إعداداتها بالترتيب.",
            )}
          </p>
        </div>
      )}
      {company && (
        <div className="grid gap-3 sm:grid-cols-2">
          <h4 className="font-medium sm:col-span-2">
            {l(
              `Company ${ci + 1} of ${s.companies.length}`,
              `الشركة ${ci + 1} من ${s.companies.length}`,
            )}
          </h4>
          {field(l("Company code", "كود الشركة"), company.companyCode, (v) =>
            patchCompany(ci, { companyCode: v }),
          )}
          {field(l("Company name", "اسم الشركة"), company.companyName, (v) =>
            patchCompany(ci, { companyName: v }),
          )}
          {field(
            l("Country code (e.g. EG, SA, AE)", "كود الدولة (مثال EG, SA, AE)"),
            company.countryCode,
            (v) => patchCompany(ci, { countryCode: v.toUpperCase() }),
          )}
          {field(
            l("Base currency (e.g. EGP)", "العملة الأساسية (مثال EGP)"),
            company.baseCurrency,
            (v) => patchCompany(ci, { baseCurrency: v.toUpperCase() }),
          )}
          {field(l("Branch code", "كود الفرع"), company.branchCode, (v) =>
            patchCompany(ci, { branchCode: v }),
          )}
          {field(l("Branch name", "اسم الفرع"), company.branchName, (v) =>
            patchCompany(ci, { branchName: v }),
          )}
          {field(l("Tax regime", "النظام الضريبي"), company.taxRegime, (v) =>
            patchCompany(ci, { taxRegime: v }),
          )}
          {field(
            l("Accounting framework (IFRS / local)", "الإطار المحاسبي (IFRS / محلي)"),
            company.framework,
            (v) => patchCompany(ci, { framework: v }),
          )}
          {field(l("Fiscal year code", "كود السنة المالية"), company.fiscalYearCode, (v) =>
            patchCompany(ci, { fiscalYearCode: v }),
          )}
          {field(
            l("Fiscal year starts", "بداية السنة المالية"),
            company.startsOn,
            (v) => patchCompany(ci, { startsOn: v }),
            "date",
          )}
          {field(
            l("Fiscal year ends", "نهاية السنة المالية"),
            company.endsOn,
            (v) => patchCompany(ci, { endsOn: v }),
            "date",
          )}
          <fieldset className="grid gap-2 sm:col-span-2">
            <legend className="font-medium">
              {l("Posting policy for this company", "سياسة الترحيل لهذه الشركة")}
            </legend>
            <p className="text-sm text-muted-foreground">
              {l(
                "Choose direct posting if the company does not have enough users for separate entry, review and posting.",
                "اختر الترحيل المباشر إذا لم يكن لدى الشركة عدد كافٍ من المستخدمين لفصل الإدخال والمراجعة والترحيل.",
              )}
            </p>
            {(
              [
                [
                  "maker_checker_poster",
                  l(
                    "Entry, review and posting (separate people)",
                    "إدخال ومراجعة وترحيل (أشخاص منفصلون)",
                  ),
                ],
                [
                  "direct",
                  l(
                    "Direct posting: save posts automatically",
                    "ترحيل مباشر: الحفظ يرحّل تلقائياً",
                  ),
                ],
              ] as const
            ).map(([value, caption]) => (
              <Button
                key={value}
                type="button"
                variant={company.postingPolicy === value ? "default" : "outline"}
                className="min-h-11 justify-start"
                aria-pressed={company.postingPolicy === value}
                onClick={() => patchCompany(ci, { postingPolicy: value })}
              >
                {caption}
              </Button>
            ))}
          </fieldset>
          {s.mode === "group" && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setS(addCompany(s))}
            >
              {l("Add another company", "إضافة شركة أخرى")}
            </Button>
          )}
        </div>
      )}
      {step === "review" && (
        <div className="grid gap-2 text-sm">
          <p>
            {s.mode === "group"
              ? `${l("Group", "المجموعة")}: ${s.groupName}`
              : l("Single company", "شركة واحدة")}
          </p>
          {s.companies.map((c, i) => (
            <p key={i}>
              <bdi>{c.companyCode}</bdi> · {c.companyName} · {c.countryCode} · {c.baseCurrency} ·{" "}
              {c.postingPolicy === "direct"
                ? l("Direct posting", "ترحيل مباشر")
                : l("Entry / review / posting", "إدخال / مراجعة / ترحيل")}{" "}
              · {c.progress}
              {c.error ? ` · ${c.error}` : ""}
            </p>
          ))}
          <Button type="button" className="min-h-11" disabled={busy} onClick={() => void apply()}>
            {busy
              ? l("Setting up…", "جارٍ التهيئة…")
              : l("Create and configure everything", "إنشاء وتهيئة كل شيء")}
          </Button>
        </div>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      <footer className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={s.step === 0 || busy}
          onClick={() => setS(prevStep(s))}
        >
          {l("Back", "رجوع")}
        </Button>
        {step !== "review" && (
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            onClick={() => {
              const n = nextStep(s, existing);
              if (n.step === s.step)
                setNotice(l("Complete this step first.", "أكمل هذه الخطوة أولاً."));
              setS(n);
            }}
          >
            {l("Next", "التالي")}
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          disabled={busy}
          onClick={() => {
            localStorage.removeItem(wizardStorageKey(tenantId));
            setS(initialWizard());
          }}
        >
          {l("Start over", "البدء من جديد")}
        </Button>
      </footer>
    </section>
  );
}
