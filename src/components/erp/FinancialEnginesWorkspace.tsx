import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  allocateTransactionPrice,
  contractBalance,
  cumulativeRevenue,
  expectedCreditLoss,
  periodRevenue,
  prepaidAmortizationProposal,
  prepaidSchedule,
  provisionClosing,
  settleAccrual,
  type PrepaidKind,
} from "@/lib/bmk/financialEngines";

/**
 * Screens for the owner-approved Prepaid / Accrual / Revenue engines
 * (2026-12-18). The engines are a pure calculation core, so this workspace
 * computes schedules and balanced journal proposals in the browser and
 * labels them as proposals only: nothing is saved or posted here.
 * Persistence (tables/RPCs) and posting stay pending an owner-approved
 * Lovable managed migration; posting then goes through the governed path
 * (per-company policy), never from this screen directly. RTM stays 0/106.
 */

type Label = (en: string, ar: string) => string;
type Tab = "prepaid" | "accrual" | "revenue";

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

export function FinancialEnginesWorkspace({
  companyId,
  arabic,
}: {
  companyId: string;
  arabic: boolean;
}) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [tab, setTab] = useState<Tab>("prepaid");

  // Prepaid / deferred revenue inputs (acceptance example: 120,000 / 12).
  const [kind, setKind] = useState<PrepaidKind>("prepaid_expense");
  const [total, setTotal] = useState("120000");
  const [startPeriod, setStartPeriod] = useState("2026-01");
  const [months, setMonths] = useState("12");
  const [controlAccount, setControlAccount] = useState("1150");
  const [recognitionAccount, setRecognitionAccount] = useState("6100");

  // Accrual / provision inputs.
  const [opening, setOpening] = useState("50000");
  const [charged, setCharged] = useState("20000");
  const [used, setUsed] = useState("12000");
  const [released, setReleased] = useState("3000");
  const [unwind, setUnwind] = useState("1000");
  const [accrued, setAccrued] = useState("10000");
  const [actual, setActual] = useState("10800");
  const [exposure, setExposure] = useState("200000");
  const [pd, setPd] = useState("5");
  const [lgd, setLgd] = useState("40");

  // Revenue (IFRS 15) inputs.
  const [price, setPrice] = useState("100000");
  const [ssp1, setSsp1] = useState("60000");
  const [ssp2, setSsp2] = useState("60000");
  const [prevProgress, setPrevProgress] = useState("25");
  const [progress, setProgress] = useState("60");
  const [billed, setBilled] = useState("70000");

  const prepaid = useMemo(() => {
    try {
      const contract = {
        id: "preview",
        kind,
        totalMinor: toMinor(total),
        startPeriod,
        months: Number(months),
        controlAccount,
        recognitionAccount,
        dimensions: { companyId },
      };
      const schedule = prepaidSchedule(contract);
      const first = schedule[0] ? prepaidAmortizationProposal(contract, schedule[0].period) : null;
      return { schedule, first, error: null as string | null };
    } catch (e) {
      return {
        schedule: [],
        first: null,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [kind, total, startPeriod, months, controlAccount, recognitionAccount, companyId]);

  const accrual = useMemo(() => {
    try {
      return {
        closing: provisionClosing({
          openingMinor: toMinor(opening),
          chargedMinor: toMinor(charged),
          usedMinor: toMinor(used),
          releasedMinor: toMinor(released),
          discountUnwindMinor: toMinor(unwind),
        }),
        settlement: settleAccrual(toMinor(accrued), toMinor(actual)),
        ecl: expectedCreditLoss(
          toMinor(exposure),
          Math.round(Number(pd || "0") * 100),
          Math.round(Number(lgd || "0") * 100),
        ),
        error: null as string | null,
      };
    } catch (e) {
      return {
        closing: 0,
        settlement: null,
        ecl: 0,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [opening, charged, used, released, unwind, accrued, actual, exposure, pd, lgd]);

  const revenue = useMemo(() => {
    try {
      const allocated = allocateTransactionPrice(toMinor(price), [
        { id: "PO-1", standalonePriceMinor: toMinor(ssp1), satisfied: "over_time" },
        { id: "PO-2", standalonePriceMinor: toMinor(ssp2), satisfied: "point_in_time" },
      ]);
      const first = allocated[0]!;
      const prevBps = Math.round(Number(prevProgress || "0") * 100);
      const bps = Math.round(Number(progress || "0") * 100);
      const cumulative = cumulativeRevenue(first.allocatedMinor, bps);
      return {
        allocated,
        cumulative,
        period: periodRevenue(first.allocatedMinor, prevBps, bps),
        balance: contractBalance(cumulative, toMinor(billed)),
        error: null as string | null,
      };
    } catch (e) {
      return {
        allocated: [],
        cumulative: 0,
        period: 0,
        balance: null,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [price, ssp1, ssp2, prevProgress, progress, billed]);

  const tabs: { id: Tab; en: string; ar: string }[] = [
    { id: "prepaid", en: "Prepaid engine", ar: "محرك المصروفات والإيرادات المقدمة" },
    { id: "accrual", en: "Accrual engine", ar: "محرك الاستحقاقات والمخصصات" },
    { id: "revenue", en: "Revenue engine (IFRS 15)", ar: "محرك الاعتراف بالإيراد (IFRS 15)" },
  ];

  return (
    <section className="grid gap-4" aria-labelledby="financial-engines">
      <h2 id="financial-engines" className="text-xl font-semibold">
        {label("Financial engines", "المحركات المالية")}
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
            aria-selected={tab === t.id}
            size="sm"
            variant={tab === t.id ? "default" : "outline"}
            onClick={() => setTab(t.id)}
          >
            {label(t.en, t.ar)}
          </Button>
        ))}
      </div>

      {tab === "prepaid" && (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-sm">
              <span>{label("Kind", "النوع")}</span>
              <select
                className="rounded-md border bg-background p-2"
                value={kind}
                onChange={(e) => setKind(e.target.value as PrepaidKind)}
              >
                <option value="prepaid_expense">{label("Prepaid expense", "مصروف مقدم")}</option>
                <option value="deferred_revenue">{label("Deferred revenue", "إيراد مقدم")}</option>
              </select>
            </label>
            <Field
              label={label("Total amount", "المبلغ الإجمالي")}
              value={total}
              onChange={setTotal}
            />
            <Field
              label={label("Start period (yyyy-mm)", "فترة البدء (yyyy-mm)")}
              value={startPeriod}
              onChange={setStartPeriod}
              type="text"
            />
            <Field label={label("Months", "عدد الأشهر")} value={months} onChange={setMonths} />
            <Field
              label={label("Control account", "حساب الرقابة")}
              value={controlAccount}
              onChange={setControlAccount}
              type="text"
            />
            <Field
              label={label("Recognition account", "حساب الاعتراف")}
              value={recognitionAccount}
              onChange={setRecognitionAccount}
              type="text"
            />
          </div>
          {prepaid.error ? (
            <p role="alert" className="text-sm text-destructive">
              {prepaid.error}
            </p>
          ) : (
            <>
              <Result title={label("Amortisation schedule", "جدول الإطفاء")}>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="px-3 py-2 text-start">{label("Period", "الفترة")}</th>
                        <th className="px-3 py-2 text-start">{label("Amount", "المبلغ")}</th>
                        <th className="px-3 py-2 text-start">{label("Cumulative", "المتراكم")}</th>
                        <th className="px-3 py-2 text-start">{label("Remaining", "المتبقي")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {prepaid.schedule.map((e) => (
                        <tr key={e.idempotencyKey} className="border-t">
                          <td className="px-3 py-2" dir="ltr">
                            {e.period}
                          </td>
                          <td className="px-3 py-2" dir="ltr">
                            {fmt(e.amountMinor)}
                          </td>
                          <td className="px-3 py-2" dir="ltr">
                            {fmt(e.cumulativeMinor)}
                          </td>
                          <td className="px-3 py-2" dir="ltr">
                            {fmt(e.remainingMinor)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Result>
              {prepaid.first && (
                <Result
                  title={label(
                    `First-period journal proposal (${prepaid.first.entry.period})`,
                    `اقتراح قيد الفترة الأولى (${prepaid.first.entry.period})`,
                  )}
                >
                  <ul className="grid gap-1 text-sm">
                    {prepaid.first.lines.map((l, i) => (
                      <li key={i} dir="ltr">
                        {l.debitMinor > 0
                          ? `Dr ${l.accountCode} ${fmt(l.debitMinor)}`
                          : `Cr ${l.accountCode} ${fmt(l.creditMinor)}`}
                      </li>
                    ))}
                  </ul>
                </Result>
              )}
            </>
          )}
        </div>
      )}

      {tab === "accrual" && (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Provision opening", "رصيد المخصص الافتتاحي")}
              value={opening}
              onChange={setOpening}
            />
            <Field label={label("Charged", "المكوَّن")} value={charged} onChange={setCharged} />
            <Field label={label("Used", "المستخدم")} value={used} onChange={setUsed} />
            <Field label={label("Released", "المحرَّر")} value={released} onChange={setReleased} />
            <Field
              label={label("Discount unwind (IAS 37)", "فك الخصم (IAS 37)")}
              value={unwind}
              onChange={setUnwind}
            />
            <Field
              label={label("Accrued estimate", "الاستحقاق المقدَّر")}
              value={accrued}
              onChange={setAccrued}
            />
            <Field
              label={label("Actual invoice/payment", "الفاتورة أو الدفع الفعلي")}
              value={actual}
              onChange={setActual}
            />
            <Field
              label={label("ECL exposure", "التعرض للخسارة الائتمانية")}
              value={exposure}
              onChange={setExposure}
            />
            <Field label={label("PD %", "احتمال التعثر %")} value={pd} onChange={setPd} />
            <Field label={label("LGD %", "الخسارة عند التعثر %")} value={lgd} onChange={setLgd} />
          </div>
          {accrual.error ? (
            <p role="alert" className="text-sm text-destructive">
              {accrual.error}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Result title={label("Provision closing (IAS 37)", "رصيد المخصص الختامي (IAS 37)")}>
                <p dir="ltr" className="text-lg font-semibold">
                  {fmt(accrual.closing)}
                </p>
              </Result>
              <Result title={label("Accrual settlement difference", "فرق تسوية الاستحقاق")}>
                <p dir="ltr" className="text-lg font-semibold">
                  {accrual.settlement ? fmt(accrual.settlement.differenceMinor) : "—"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {label(
                    "Positive = extra expense, negative = income.",
                    "الموجب مصروف إضافي والسالب إيراد.",
                  )}
                </p>
              </Result>
              <Result
                title={label(
                  "Expected credit loss (IFRS 9)",
                  "الخسارة الائتمانية المتوقعة (IFRS 9)",
                )}
              >
                <p dir="ltr" className="text-lg font-semibold">
                  {fmt(accrual.ecl)}
                </p>
              </Result>
            </div>
          )}
        </div>
      )}

      {tab === "revenue" && (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Transaction price", "سعر المعاملة")}
              value={price}
              onChange={setPrice}
            />
            <Field
              label={label("Obligation 1 standalone price", "السعر المستقل للالتزام الأول")}
              value={ssp1}
              onChange={setSsp1}
            />
            <Field
              label={label("Obligation 2 standalone price", "السعر المستقل للالتزام الثاني")}
              value={ssp2}
              onChange={setSsp2}
            />
            <Field
              label={label("Previous progress %", "نسبة الإنجاز السابقة %")}
              value={prevProgress}
              onChange={setPrevProgress}
            />
            <Field
              label={label("Current progress %", "نسبة الإنجاز الحالية %")}
              value={progress}
              onChange={setProgress}
            />
            <Field
              label={label("Billed to date", "المفوتر حتى الآن")}
              value={billed}
              onChange={setBilled}
            />
          </div>
          {revenue.error ? (
            <p role="alert" className="text-sm text-destructive">
              {revenue.error}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <Result title={label("Allocated transaction price", "توزيع سعر المعاملة")}>
                <ul className="grid gap-1 text-sm">
                  {revenue.allocated.map((o) => (
                    <li key={o.id} dir="ltr">
                      {o.id}: {fmt(o.allocatedMinor)} (
                      {o.satisfied === "over_time" ? "over time" : "point in time"})
                    </li>
                  ))}
                </ul>
              </Result>
              <Result title={label("Obligation 1 recognition", "الاعتراف بالالتزام الأول")}>
                <ul className="grid gap-1 text-sm">
                  <li dir="ltr">
                    {label("Cumulative revenue", "الإيراد المتراكم")}: {fmt(revenue.cumulative)}
                  </li>
                  <li dir="ltr">
                    {label("Period revenue", "إيراد الفترة")}: {fmt(revenue.period)}
                  </li>
                  <li dir="ltr">
                    {label("Contract asset", "أصل العقد")}:{" "}
                    {revenue.balance ? fmt(revenue.balance.contractAssetMinor) : "—"}
                  </li>
                  <li dir="ltr">
                    {label("Contract liability", "التزام العقد")}:{" "}
                    {revenue.balance ? fmt(revenue.balance.contractLiabilityMinor) : "—"}
                  </li>
                </ul>
              </Result>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
