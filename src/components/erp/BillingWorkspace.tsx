import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  allocatePayment,
  dunning,
  prorateChange,
  quote,
  revenueSchedule,
  type SubscriptionState,
} from "@/lib/bmk/billing";

/**
 * Subscription billing screens (Nexus-5Batch-2/5): quote, mid-cycle
 * proration, collection/dunning and deferred-revenue recognition.
 * Calculation and balanced journal proposals only. No payment gateway is
 * connected, no card data is taken, no price is published and nothing is
 * saved, charged or posted from this screen: prices, tax and grace inputs
 * are the operator's, and live collection awaits a confirmed legal entity,
 * a gateway account and owner-approved managed persistence. RTM stays
 * 0/106, Blueprint stays review_candidate.
 */

type Label = (en: string, ar: string) => string;
type Tab = "quote" | "proration" | "collection" | "revenue";

const toMinor = (major: string) => Math.round(Number(major || "0") * 100);
const toBps = (percent: string) => Math.round(Number(percent || "0") * 100);
const toInt = (v: string) => Math.round(Number(v || "0"));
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

function Amount({ minor }: { minor: number }) {
  return (
    <p dir="ltr" className="text-lg font-semibold">
      {fmt(minor)}
    </p>
  );
}

function Journal({
  lines,
  label,
}: {
  lines: { accountCode: string; debitMinor: number; creditMinor: number }[];
  label: Label;
}) {
  if (lines.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        {label("No movement, so no journal is proposed.", "لا حركة، فلا يُقترح أي قيد.")}
      </p>
    );
  return (
    <ul className="grid gap-1 text-sm">
      {lines.map((l, i) => (
        <li key={i} dir="ltr">
          {l.debitMinor > 0
            ? `Dr ${l.accountCode} ${fmt(l.debitMinor)}`
            : `Cr ${l.accountCode} ${fmt(l.creditMinor)}`}
        </li>
      ))}
    </ul>
  );
}

function useCalc<T>(fn: () => T, deps: unknown[]): { value: T | null; error: string | null } {
  return useMemo(() => {
    try {
      return { value: fn(), error: null };
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : String(e) };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function BillingWorkspace({ companyId, arabic }: { companyId: string; arabic: boolean }) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [tab, setTab] = useState<Tab>("quote");
  const dims = { companyId };

  // Quote acceptance example: (10x50 + 10x30) x 12 = 9,600 gross,
  // -10% discount = 8,640 net, +5% tax 432, total 9,072.
  const [seats, setSeats] = useState("10");
  const [glPrice, setGlPrice] = useState("50");
  const [salesPrice, setSalesPrice] = useState("30");
  const [term, setTerm] = useState("12");
  const [discount, setDiscount] = useState("10");
  const [tax, setTax] = useState("5");
  const quoteResult = useCalc(
    () =>
      quote({
        lines: [
          { id: "gl", code: "gl", seats: toInt(seats), unitMonthlyMinor: toMinor(glPrice) },
          {
            id: "sales",
            code: "sales",
            seats: toInt(seats),
            unitMonthlyMinor: toMinor(salesPrice),
          },
        ],
        termMonths: toInt(term),
        discountBasisPoints: toBps(discount),
        taxBasisPoints: toBps(tax),
        accounts: { receivable: "1200", deferredRevenue: "2400", taxPayable: "2700" },
        dimensions: dims,
      }),
    [seats, glPrice, salesPrice, term, discount, tax, companyId],
  );

  const [oldCycle, setOldCycle] = useState("1200");
  const [newCycle, setNewCycle] = useState("1800");
  const [cycleDays, setCycleDays] = useState("30");
  const [daysUsed, setDaysUsed] = useState("10");
  const proration = useCalc(
    () =>
      prorateChange({
        oldCycleMinor: toMinor(oldCycle),
        newCycleMinor: toMinor(newCycle),
        cycleDays: toInt(cycleDays),
        daysUsed: toInt(daysUsed),
      }),
    [oldCycle, newCycle, cycleDays, daysUsed],
  );

  const [payment, setPayment] = useState("1500");
  const [state, setState] = useState<SubscriptionState>("active");
  const [periodEnd, setPeriodEnd] = useState("2027-01-31");
  const [today, setToday] = useState("2027-02-05");
  const [grace, setGrace] = useState("7");
  const collection = useCalc(
    () =>
      allocatePayment({
        invoices: [
          { id: "inv-2", dueOn: "2027-02-01", outstandingMinor: 50_000 },
          { id: "inv-1", dueOn: "2027-01-01", outstandingMinor: 90_720 },
        ],
        paymentMinor: toMinor(payment),
        accounts: { bank: "1100", receivable: "1200", customerCredit: "2450" },
        dimensions: dims,
      }),
    [payment, companyId],
  );
  const dunningResult = useCalc(
    () => dunning({ state, periodEndsOn: periodEnd, today, graceDays: toInt(grace) }),
    [state, periodEnd, today, grace],
  );

  const [startPeriod, setStartPeriod] = useState("2027-01");
  const revenue = useCalc(
    () =>
      revenueSchedule({
        netMinor: quoteResult.value?.netMinor ?? 864_000,
        startPeriod,
        termMonths: toInt(term),
        accounts: { deferredRevenue: "2400", revenue: "4100" },
        dimensions: dims,
      }),
    [quoteResult.value?.netMinor, startPeriod, term, companyId],
  );

  const tabs: { id: Tab; en: string; ar: string }[] = [
    { id: "quote", en: "Quote & invoice", ar: "العرض والفاتورة" },
    { id: "proration", en: "Mid-cycle change", ar: "التغيير أثناء الدورة" },
    { id: "collection", en: "Collection & dunning", ar: "التحصيل والتذكير بالسداد" },
    { id: "revenue", en: "Deferred revenue (IFRS 15)", ar: "الإيراد المؤجل (IFRS 15)" },
  ];

  return (
    <section className="grid gap-4" aria-labelledby="billing">
      <h2 id="billing" className="text-xl font-semibold">
        {label("Subscription billing", "فوترة الاشتراكات")}
      </h2>
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        {label(
          "Calculation and journal proposals only: no payment gateway is connected, no card is taken, no price is published and nothing is saved, charged or posted here. Live collection awaits a confirmed legal entity, a gateway account and owner-approved managed persistence.",
          "حساب واقتراح قيود فقط: لا بوابة دفع متصلة، ولا تُؤخذ بطاقات، ولا تُنشر أسعار، ولا يُحفظ أو يُخصم أو يُرحَّل شيء هنا. التحصيل الفعلي ينتظر كياناً قانونياً مؤكداً وحساب بوابة دفع وحفظاً مداراً بموافقة المالك.",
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

      {tab === "quote" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={label("Seats", "عدد المستخدمين")} value={seats} onChange={setSeats} />
            <Field
              label={label("Finance module, per seat/month", "وحدة المالية، للمستخدم شهرياً")}
              value={glPrice}
              onChange={setGlPrice}
            />
            <Field
              label={label("Sales module, per seat/month", "وحدة المبيعات، للمستخدم شهرياً")}
              value={salesPrice}
              onChange={setSalesPrice}
            />
            <Field label={label("Term (months)", "المدة (أشهر)")} value={term} onChange={setTerm} />
            <Field label={label("Discount %", "الخصم %")} value={discount} onChange={setDiscount} />
            <Field
              label={label("Tax % on net", "الضريبة % على الصافي")}
              value={tax}
              onChange={setTax}
            />
          </div>
          {quoteResult.error || !quoteResult.value ? (
            <p role="alert" className="text-sm text-destructive">
              {quoteResult.error}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <Result title={label("Gross / discount", "الإجمالي / الخصم")}>
                  <Amount minor={quoteResult.value.grossMinor} />
                  <p dir="ltr" className="text-sm text-muted-foreground">
                    -{fmt(quoteResult.value.discountMinor)}
                  </p>
                </Result>
                <Result title={label("Net (deferred revenue)", "الصافي (إيراد مؤجل)")}>
                  <Amount minor={quoteResult.value.netMinor} />
                  <p className="text-xs text-muted-foreground">
                    {label(
                      "Tax is a liability, never revenue.",
                      "الضريبة التزام، وليست إيراداً أبداً.",
                    )}
                  </p>
                </Result>
                <Result title={label("Total incl. tax", "الإجمالي شاملاً الضريبة")}>
                  <Amount minor={quoteResult.value.totalMinor} />
                  <p dir="ltr" className="text-sm text-muted-foreground">
                    {label("Tax", "الضريبة")} {fmt(quoteResult.value.taxMinor)}
                  </p>
                </Result>
              </div>
              <Result title={label("Invoice journal proposal", "اقتراح قيد الفاتورة")}>
                <Journal lines={quoteResult.value.journalProposal} label={label} />
              </Result>
            </>
          )}
        </>
      )}

      {tab === "proration" && (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field
              label={label("Old cycle amount", "مبلغ الدورة القديمة")}
              value={oldCycle}
              onChange={setOldCycle}
            />
            <Field
              label={label("New cycle amount", "مبلغ الدورة الجديدة")}
              value={newCycle}
              onChange={setNewCycle}
            />
            <Field
              label={label("Cycle days", "أيام الدورة")}
              value={cycleDays}
              onChange={setCycleDays}
            />
            <Field
              label={label("Days used", "الأيام المستخدمة")}
              value={daysUsed}
              onChange={setDaysUsed}
            />
          </div>
          {proration.error || !proration.value ? (
            <p role="alert" className="text-sm text-destructive">
              {proration.error}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Result title={label("Unused credit", "ائتمان الجزء غير المستخدم")}>
                <Amount minor={proration.value.unusedCreditMinor} />
              </Result>
              <Result
                title={label("New charge (remaining days)", "المبلغ الجديد (الأيام المتبقية)")}
              >
                <Amount minor={proration.value.newChargeMinor} />
              </Result>
              <Result title={label("Net due / (credit carried)", "صافي المستحق / (ائتمان مرحَّل)")}>
                <Amount minor={proration.value.netDueMinor} />
                {proration.value.creditCarriedMinor > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {label(
                      "A downgrade credit is carried forward, never silently refunded.",
                      "ائتمان التخفيض يُرحَّل إلى الأمام، ولا يُسترد تلقائياً أبداً.",
                    )}
                  </p>
                )}
              </Result>
            </div>
          )}
        </>
      )}

      {tab === "collection" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Payment received", "الدفعة المستلمة")}
              value={payment}
              onChange={setPayment}
            />
            <Field
              label={label("Period ends (yyyy-mm-dd)", "نهاية الفترة")}
              value={periodEnd}
              onChange={setPeriodEnd}
              type="text"
            />
            <Field
              label={label("Today (yyyy-mm-dd)", "اليوم")}
              value={today}
              onChange={setToday}
              type="text"
            />
            <Field label={label("Grace days", "أيام السماح")} value={grace} onChange={setGrace} />
            <label className="grid gap-1 text-sm">
              <span>{label("Subscription state", "حالة الاشتراك")}</span>
              <select
                className="h-10 rounded-md border bg-background px-2"
                value={state}
                onChange={(e) => setState(e.target.value as SubscriptionState)}
              >
                {(["trial", "active", "past_due", "suspended", "cancelled"] as const).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {collection.error || !collection.value ? (
            <p role="alert" className="text-sm text-destructive">
              {collection.error}
            </p>
          ) : (
            <>
              <Result
                title={label("Allocation, oldest due first", "التخصيص، الأقدم استحقاقاً أولاً")}
              >
                <ul className="grid gap-1 text-sm">
                  {collection.value.allocations.map((a) => (
                    <li key={a.invoiceId} dir="ltr">
                      {a.invoiceId}: {fmt(a.appliedMinor)} / {label("remaining", "المتبقي")}{" "}
                      {fmt(a.remainingMinor)}
                    </li>
                  ))}
                </ul>
                <p className="text-sm">
                  {label("Customer credit (overpayment)", "ائتمان العميل (زيادة السداد)")}:{" "}
                  <span dir="ltr">{fmt(collection.value.customerCreditMinor)}</span>
                </p>
              </Result>
              <Result title={label("Receipt journal proposal", "اقتراح قيد الاستلام")}>
                <Journal lines={collection.value.journalProposal} label={label} />
              </Result>
            </>
          )}
          {dunningResult.error || !dunningResult.value ? (
            <p role="alert" className="text-sm text-destructive">
              {dunningResult.error}
            </p>
          ) : (
            <Result title={label("Access decision", "قرار إتاحة الوصول")}>
              <p className="text-lg font-semibold">
                {dunningResult.value.state} —{" "}
                {dunningResult.value.accessAllowed
                  ? label("access allowed", "الوصول متاح")
                  : label("access suspended", "الوصول موقوف")}
              </p>
              <p className="text-xs text-muted-foreground">
                {label(
                  `Days past due ${dunningResult.value.daysPastDue}; reason ${dunningResult.value.reason}.`,
                  `أيام التأخر ${dunningResult.value.daysPastDue}؛ والسبب ${dunningResult.value.reason}.`,
                )}
              </p>
            </Result>
          )}
        </>
      )}

      {tab === "revenue" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("First service month (yyyy-mm)", "أول شهر خدمة")}
              value={startPeriod}
              onChange={setStartPeriod}
              type="text"
            />
            <Field label={label("Term (months)", "المدة (أشهر)")} value={term} onChange={setTerm} />
          </div>
          {revenue.error || !revenue.value ? (
            <p role="alert" className="text-sm text-destructive">
              {revenue.error}
            </p>
          ) : (
            <Result title={label("Recognition schedule", "جدول الاعتراف بالإيراد")}>
              <ul className="grid gap-1 text-sm">
                {revenue.value.schedule.map((s) => (
                  <li key={s.period} dir="ltr">
                    {s.period}: {fmt(s.recognisedMinor)} / {label("deferred", "المؤجل")}{" "}
                    {fmt(s.deferredAfterMinor)}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                {label(
                  "Straight-line over the service term; the schedule sums exactly to the net consideration.",
                  "على أساس القسط الثابت طوال مدة الخدمة؛ ويجمع الجدول تماماً إلى صافي المقابل.",
                )}
              </p>
            </Result>
          )}
        </>
      )}
    </section>
  );
}
