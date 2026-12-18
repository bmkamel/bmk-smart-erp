import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  endOfServiceBenefit,
  type EosbJurisdiction,
  type EosbTermination,
} from "@/lib/bmk/endOfService";

/**
 * End-of-service benefit (EOSB) screens for the UAE (Federal Decree-Law
 * 33/2021, Article 51) and Saudi Arabia (Labour Law Articles 84-85).
 * Calculation and balanced provision-journal proposals only: nothing is
 * saved or posted here. Persistence tables/RPCs await an owner-approved
 * Lovable managed migration; posting then follows the per-company policy.
 * Legal references are shown for orientation and are not legal advice.
 * RTM stays 0/106, Blueprint stays review_candidate.
 */

type Label = (en: string, ar: string) => string;

const toMinor = (major: string) => Math.round(Number(major || "0") * 100);
const fmt = (minor: number) =>
  (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Field({
  label,
  value,
  onChange,
  type = "number",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      <Input
        type={type}
        dir="ltr"
        inputMode={type === "number" ? "decimal" : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function Result({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2 rounded-md border p-3" aria-label={title}>
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  );
}

export function EndOfServiceWorkspace({
  companyId,
  arabic,
}: {
  companyId: string;
  arabic: boolean;
}) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [jurisdiction, setJurisdiction] = useState<EosbJurisdiction>("UAE");
  const [termination, setTermination] = useState<EosbTermination>("end_of_relationship");
  // Acceptance example (UAE): basic 10,000 x 8 years (96 months) = 65,000.
  const [wage, setWage] = useState("10000");
  const [serviceMonths, setServiceMonths] = useState("96");
  const [expenseAccount, setExpenseAccount] = useState("6250");
  const [provisionAccount, setProvisionAccount] = useState("2350");

  const result = useMemo(() => {
    try {
      const value = endOfServiceBenefit({
        jurisdiction,
        termination,
        serviceMonths: Number(serviceMonths),
        monthlyWageMinor: toMinor(wage),
        expenseAccount,
        provisionAccount,
        dimensions: { companyId },
      });
      return { value, error: null as string | null };
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [jurisdiction, termination, serviceMonths, wage, expenseAccount, provisionAccount, companyId]);

  const tabs: { id: EosbJurisdiction; en: string; ar: string }[] = [
    { id: "UAE", en: "UAE (Decree-Law 33/2021)", ar: "الإمارات (المرسوم بقانون 33/2021)" },
    { id: "SA", en: "Saudi Arabia (Articles 84-85)", ar: "السعودية (المادتان 84 و85)" },
  ];

  return (
    <section className="grid gap-4" aria-labelledby="end-of-service">
      <h2 id="end-of-service" className="text-xl font-semibold">
        {label("End-of-service benefit (EOSB)", "مكافأة نهاية الخدمة")}
      </h2>
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        {label(
          "Calculation and journal proposals only: nothing is saved or posted from this screen. Persistence tables/RPCs await an owner-approved managed migration, and posting then follows the company posting policy.",
          "حساب واقتراح قيود فقط: لا يُحفظ ولا يُرحَّل شيء من هذه الشاشة. جداول الحفظ وواجهاتها تنتظر ترحيلاً مداراً بموافقة المالك، ويتبع الترحيل بعدها سياسة ترحيل الشركة.",
        )}
      </p>
      <div role="tablist" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button
            key={t.id}
            role="tab"
            aria-selected={jurisdiction === t.id}
            size="sm"
            variant={jurisdiction === t.id ? "default" : "outline"}
            onClick={() => setJurisdiction(t.id)}
          >
            {label(t.en, t.ar)}
          </Button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label={
            jurisdiction === "UAE"
              ? label("Last monthly BASIC wage", "الأجر الأساسي الشهري الأخير")
              : label(
                  "Last monthly wage incl. fixed allowances",
                  "الأجر الشهري الأخير شاملاً البدلات الثابتة",
                )
          }
          value={wage}
          onChange={setWage}
        />
        <Field
          label={label("Continuous service (whole months)", "الخدمة المتصلة (أشهر كاملة)")}
          value={serviceMonths}
          onChange={setServiceMonths}
        />
        <label className="grid gap-1 text-sm">
          <span>{label("Reason for ending", "سبب انتهاء العلاقة")}</span>
          <select
            className="rounded-md border bg-background p-2"
            value={termination}
            onChange={(e) => setTermination(e.target.value as EosbTermination)}
          >
            <option value="end_of_relationship">
              {label("End of relationship (non-resignation)", "انتهاء العلاقة (غير الاستقالة)")}
            </option>
            <option value="resignation">{label("Resignation", "الاستقالة")}</option>
          </select>
        </label>
        <Field
          label={label("EOSB expense account", "حساب مصروف مزايا نهاية الخدمة")}
          value={expenseAccount}
          onChange={setExpenseAccount}
          type="text"
        />
        <Field
          label={label("EOSB provision account", "حساب مخصص مكافأة نهاية الخدمة")}
          value={provisionAccount}
          onChange={setProvisionAccount}
          type="text"
        />
      </div>

      {result.error || !result.value ? (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Result title={label("Full entitlement", "الاستحقاق الكامل")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.fullEntitlementMinor)}
              </p>
            </Result>
            <Result title={label("Resignation fraction", "نسبة الاستقالة المطبقة")}>
              <p dir="ltr" className="text-lg font-semibold">
                {result.value.fractionNumerator}/{result.value.fractionDenominator}
              </p>
            </Result>
            <Result title={label("Payable at termination", "المستحق عند انتهاء العلاقة")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.payableMinor)}
              </p>
            </Result>
            <Result title={label("Current-year accrual", "استحقاق السنة الجارية")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.currentYearAccrualMinor)}
              </p>
              <p className="text-xs text-muted-foreground">
                {label(
                  "Increase in the full entitlement over the last 12 months of service.",
                  "الزيادة في الاستحقاق الكامل خلال آخر 12 شهراً من الخدمة.",
                )}
              </p>
            </Result>
            {jurisdiction === "UAE" && (
              <Result title={label("Two-year cap", "سقف أجر السنتين")}>
                <p dir="ltr" className="text-lg font-semibold">
                  {result.value.capMinor !== null ? fmt(result.value.capMinor) : "—"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {result.value.capApplied
                    ? label(
                        "Cap applied: the raw entitlement exceeded 24 x monthly basic wage (conservative reading; the law caps by total wage, which may be higher).",
                        "طُبِّق السقف: تجاوز الاستحقاق قبل السقف 24 ضعف الأجر الأساسي الشهري (قراءة محافظة؛ فالسقف قانوناً على الأجر الكلي وقد يكون أعلى).",
                      )
                    : label(
                        "Cap not reached (24 x monthly basic wage, conservative reading; the law caps by total wage).",
                        "لم يُبلغ السقف (24 ضعف الأجر الأساسي الشهري، قراءة محافظة؛ فالسقف قانوناً على الأجر الكلي).",
                      )}
                </p>
              </Result>
            )}
          </div>
          <Result
            title={label(
              "Provision journal proposal (total payable)",
              "اقتراح قيد المخصص (إجمالي المستحق)",
            )}
          >
            {result.value.lines.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {label(
                  "Nothing is payable, so no journal is proposed.",
                  "لا مستحق، فلا يُقترح أي قيد.",
                )}
              </p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {result.value.lines.map((l, i) => (
                  <li key={i} dir="ltr">
                    {l.debitMinor > 0
                      ? `Dr ${l.accountCode} ${fmt(l.debitMinor)}`
                      : `Cr ${l.accountCode} ${fmt(l.creditMinor)}`}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">
              {label(
                "Dr EOSB expense / Cr EOSB provision for the total payable; recognise the current-year accrual each period instead of re-booking the total.",
                "مدين مصروف مزايا نهاية الخدمة / دائن مخصص مكافأة نهاية الخدمة بإجمالي المستحق؛ ويُعترف سنوياً باستحقاق السنة الجارية بدلاً من إعادة قيد الإجمالي.",
              )}
            </p>
          </Result>
        </>
      )}

      <p className="text-xs text-muted-foreground">
        {jurisdiction === "UAE"
          ? label(
              "Reference: UAE Federal Decree-Law 33/2021, Article 51 — no entitlement before one continuous year; 21 days of the last basic wage per year for the first five years and 30 days thereafter, fractions pro-rated after the first year, daily wage = monthly basic / 30, capped at two years' wage, with no reduction on resignation under the current law.",
              "المرجع: المرسوم بقانون اتحادي 33/2021 مادة 51 — لا استحقاق قبل سنة خدمة متصلة؛ 21 يوماً من الأجر الأساسي الأخير عن كل سنة من أول خمس سنوات و30 يوماً عن كل سنة بعدها، وكسور السنة بالتناسب بعد السنة الأولى، والأجر اليومي هو الأساسي الشهري مقسوماً على 30، وبسقف أجر سنتين، ودون تخفيض عند الاستقالة في القانون الحالي.",
            )
          : label(
              "Reference: Saudi Labour Law Articles 84-85 — half a month of the last wage (including fixed allowances) per year for the first five years and a full month thereafter, fractions pro-rated, no minimum service except on resignation (under 2 years: nothing; 2-5 years: one third; over 5 and under 10: two thirds; 10+: full). Article 87 exceptions (force majeure, marriage, childbirth) are out of scope.",
              "المرجع: نظام العمل السعودي المادتان 84 و85 — نصف شهر من الأجر الأخير شاملاً البدلات الثابتة عن كل سنة من أول خمس سنوات وشهر كامل عن كل سنة بعدها، وكسور السنة بالتناسب، ولا حد أدنى للخدمة إلا عند الاستقالة (أقل من سنتين: لا شيء؛ من سنتين إلى خمس: الثلث؛ أكثر من خمس وأقل من عشر: الثلثان؛ عشر فأكثر: كامل). استثناءات المادة 87 (القوة القاهرة والزواج والولادة) خارج النطاق.",
            )}{" "}
        {label(
          "Service fractions are pro-rated by whole months here (an operational approximation of the statutory fraction). Special regimes (DIFC, ADGM, citizens' pension schemes) are out of scope. This is a calculation reference, not legal advice.",
          "تُحسب كسور الخدمة هنا بالتناسب الشهري (تقريب تشغيلي للكسر القانوني). الأنظمة الخاصة (DIFC وADGM ومعاشات المواطنين) خارج النطاق. هذا مرجع حسابي وليس استشارة قانونية.",
        )}
      </p>
    </section>
  );
}
