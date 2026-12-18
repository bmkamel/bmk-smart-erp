import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  advanceAdjustment,
  advanceLedgerPeriod,
  allTrialBalances,
  assertPostingAllowed,
  closingEntryProposal,
  depreciationDifference,
  ledgerProfitMinor,
  provisionDifference,
  reconcileLedgers,
  revenueTimingDifference,
  selectReportingLedger,
  type AdjustmentControl,
  type LedgerDefinition,
  type LedgerJournalEntry,
  type LedgerPeriodState,
} from "@/lib/bmk/parallelLedgers";

/**
 * Parallel ledgers & multi-GAAP screens: ledger set with a trial
 * balance per ledger, GAAP-difference adjustments, primary-vs-parallel
 * reconciliation, and independent period close with adjustment
 * controls. Calculation and journal proposals only: nothing is saved
 * or posted here. Persistence awaits an owner-approved Lovable managed
 * migration (0070-0076 also still code only); which principle governs
 * an entity is configurable per entity/jurisdiction and is never
 * imposed by this screen. RTM stays 0/106, Blueprint review_candidate.
 */

type Label = (en: string, ar: string) => string;
type Tab = "ledgers" | "differences" | "reconciliation" | "close";

const toMinor = (major: string) => Math.round(Number(major || "0") * 100);
const fmt = (minor: number) =>
  (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span>{label}</span>
      <Input
        type="number"
        dir="ltr"
        inputMode="decimal"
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

const LEDGERS: LedgerDefinition[] = [
  {
    id: "led-ifrs",
    code: "IFRS",
    principle: "IFRS",
    currency: "AED",
    fiscalYearStartMonth: 1,
    isPrimary: true,
    purposes: ["financial_statements", "consolidation"],
  },
  {
    id: "led-local",
    code: "LOCAL",
    principle: "local_gaap",
    currency: "AED",
    fiscalYearStartMonth: 1,
    isPrimary: false,
    purposes: ["statutory_filing"],
  },
  {
    id: "led-tax",
    code: "TAX",
    principle: "tax",
    currency: "AED",
    fiscalYearStartMonth: 1,
    isPrimary: false,
    purposes: ["tax_filing"],
  },
];

const COMMON: LedgerJournalEntry[] = [
  {
    id: "JE-SALE",
    period: "2026-12",
    scope: "common",
    category: "sale",
    lines: [
      { account: "1100 Cash", debitMinor: 100_000_000, creditMinor: 0 },
      { account: "4100 Revenue", debitMinor: 0, creditMinor: 100_000_000 },
    ],
  },
  {
    id: "JE-OPEX",
    period: "2026-12",
    scope: "common",
    category: "opex",
    lines: [
      { account: "6100 Operating expense", debitMinor: 60_000_000, creditMinor: 0 },
      { account: "1100 Cash", debitMinor: 0, creditMinor: 60_000_000 },
    ],
  },
  {
    id: "JE-DEP",
    period: "2026-12",
    scope: "common",
    category: "depreciation",
    lines: [
      { account: "6200 Depreciation expense", debitMinor: 5_000_000, creditMinor: 0 },
      { account: "1590 Accumulated depreciation", debitMinor: 0, creditMinor: 5_000_000 },
    ],
  },
  {
    id: "JE-PROV",
    period: "2026-12",
    scope: "common",
    category: "provision",
    lines: [
      { account: "6300 Provision expense", debitMinor: 8_000_000, creditMinor: 0 },
      { account: "2400 Provision", debitMinor: 0, creditMinor: 8_000_000 },
    ],
  },
];

const REVENUE = ["4100 Revenue"];
const EXPENSES = ["6100 Operating expense", "6200 Depreciation expense", "6300 Provision expense"];

export function ParallelLedgersWorkspace({
  companyId,
  arabic,
}: {
  companyId: string;
  arabic: boolean;
}) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [tab, setTab] = useState<Tab>("ledgers");
  // Acceptance example: asset 500,000 over 10 years (primary) vs 5
  // years (tax) = +50,000 tax depreciation; contract 200,000 recognised
  // 75% primary vs 100% tax = +50,000 tax revenue; provision 80,000
  // recognised in primary only = -80,000 in tax. Primary profit
  // 270,000; tax profit 350,000; difference fully explained.
  const [assetCost, setAssetCost] = useState("500000");
  const [primaryLife, setPrimaryLife] = useState("10");
  const [parallelLife, setParallelLife] = useState("5");
  const [contract, setContract] = useState("200000");
  const [provision, setProvision] = useState("80000");
  const [period, setPeriod] = useState<LedgerPeriodState>({
    ledgerId: "led-tax",
    period: "2026-12",
    status: "open",
  });
  const [control, setControl] = useState<AdjustmentControl>({
    status: "draft",
    preparedBy: "accountant",
  });
  const [controlError, setControlError] = useState<string | null>(null);

  const model = useMemo(() => {
    try {
      const depreciation = depreciationDifference({
        id: "ADJ-DEP",
        period: "2026-12",
        targetLedgerId: "led-tax",
        costMinor: toMinor(assetCost),
        residualMinor: 0,
        primaryLifeYears: Number(primaryLife),
        parallelLifeYears: Number(parallelLife),
        elapsedYears: 1,
        expenseAccount: "6200 Depreciation expense",
        accumulatedAccount: "1590 Accumulated depreciation",
      });
      const revenue = revenueTimingDifference({
        id: "ADJ-REV",
        period: "2026-12",
        targetLedgerId: "led-tax",
        contractMinor: toMinor(contract),
        primaryRecognisedBps: 7_500,
        parallelRecognisedBps: 10_000,
        deferredAccount: "2300 Deferred revenue",
        revenueAccount: "4100 Revenue",
      });
      const prov = provisionDifference({
        id: "ADJ-PROV",
        period: "2026-12",
        targetLedgerId: "led-tax",
        amountMinor: toMinor(provision),
        primaryRecognisedBps: 10_000,
        parallelRecognisedBps: 0,
        expenseAccount: "6300 Provision expense",
        provisionAccount: "2400 Provision",
      });
      const adjustments = [depreciation, revenue, prov];
      const specific = adjustments
        .map((a) => a.entry)
        .filter((e): e is LedgerJournalEntry => e !== null);
      const entries = [...COMMON, ...specific];
      const tbs = allTrialBalances(LEDGERS, entries);
      const primary = tbs[0]!;
      const tax = tbs[2]!;
      const reconciliation = reconcileLedgers(primary, tax, specific, LEDGERS);
      const closing = closingEntryProposal({
        id: "CLOSE-TAX",
        period: "2026-12",
        ledgerId: "led-tax",
        tb: tax,
        revenueAccounts: REVENUE,
        expenseAccounts: EXPENSES,
        retainedEarningsAccount: "3200 Retained earnings",
      });
      const consolidationLedger = selectReportingLedger(LEDGERS, "consolidation");
      return {
        ok: true as const,
        depreciation,
        revenue,
        prov,
        tbs,
        primary,
        tax,
        reconciliation,
        closing,
        consolidationLedger,
      };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [assetCost, primaryLife, parallelLife, contract, provision]);

  const tabs: { id: Tab; en: string; ar: string }[] = [
    { id: "ledgers", en: "Ledgers & trial balances", ar: "الدفاتر وموازين المراجعة" },
    { id: "differences", en: "GAAP differences", ar: "فروق المبادئ المحاسبية" },
    { id: "reconciliation", en: "Reconciliation", ar: "تسوية الدفاتر" },
    { id: "close", en: "Close & controls", ar: "الإغلاق والضوابط" },
  ];

  const act = (fn: () => void) => {
    try {
      fn();
      setControlError(null);
    } catch (e) {
      setControlError(e instanceof Error ? e.message : "Invalid action");
    }
  };

  return (
    <section className="grid gap-4" aria-labelledby="parallel-ledgers">
      <h2 id="parallel-ledgers" className="text-xl font-semibold">
        {label("Parallel ledgers & multi-GAAP", "الدفاتر المتوازية وتعدد المبادئ المحاسبية")}
      </h2>
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        {label(
          "Calculation and journal proposals only: nothing is saved or posted from this screen. The governing principle is configurable per entity and jurisdiction and is never imposed; common postings reach every ledger, ledger-specific postings reach exactly one, and a consolidation reads exactly one ledger per entity. Persistence awaits an owner-approved managed migration.",
          "حساب واقتراح قيود فقط: لا يُحفظ ولا يُرحَّل شيء من هذه الشاشة. المبدأ الحاكم قابل للتهيئة لكل منشأة ودولة ولا يُفرض أبداً؛ القيود المشتركة تصل إلى كل دفتر، والقيود الخاصة تصل إلى دفتر واحد فقط، والتوحيد يقرأ دفتراً واحداً لكل منشأة. الحفظ ينتظر ترحيلاً مداراً بموافقة المالك.",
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

      {!model.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {model.error}
        </p>
      ) : tab === "ledgers" ? (
        <div className="grid gap-3">
          {model.tbs.map((tb, i) => (
            <Result
              key={tb.ledgerId}
              title={`${LEDGERS[i]!.code} — ${label("trial balance", "ميزان المراجعة")}`}
            >
              <p className="text-sm">
                {label("Principle", "المبدأ")}: <bdi dir="ltr">{LEDGERS[i]!.principle}</bdi>
                {" · "}
                {label("Currency", "العملة")}: <bdi dir="ltr">{LEDGERS[i]!.currency}</bdi>
                {LEDGERS[i]!.isPrimary ? ` · ${label("Primary ledger", "الدفتر الأساسي")}` : ""}
              </p>
              <ul className="grid gap-1 text-sm">
                {Object.entries(tb.balances)
                  .sort()
                  .map(([account, value]) => (
                    <li key={account} className="flex justify-between gap-4">
                      <span>
                        <bdi dir="ltr">{account}</bdi>
                      </span>
                      <span dir="ltr">{fmt(value)}</span>
                    </li>
                  ))}
              </ul>
              <p className="text-sm font-medium">
                {label("Profit", "الربح")}:{" "}
                <span dir="ltr">{fmt(ledgerProfitMinor(tb, REVENUE, EXPENSES))}</span>
                {" · "}
                {label("Debit = Credit", "المدين = الدائن")}:{" "}
                <span dir="ltr">{fmt(tb.totalDebitMinor)}</span>
              </p>
            </Result>
          ))}
          <p className="text-sm text-muted-foreground">
            {label("Consolidation reads ledger", "التوحيد يقرأ الدفتر")}:{" "}
            <bdi dir="ltr">{model.consolidationLedger.code}</bdi>
            {" · "}
            {label("Company scope", "نطاق الشركة")}: <bdi dir="ltr">{companyId}</bdi>
          </p>
        </div>
      ) : tab === "differences" ? (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Asset cost", "تكلفة الأصل")}
              value={assetCost}
              onChange={setAssetCost}
            />
            <Field
              label={label("Primary useful life (years)", "العمر الإنتاجي الأساسي (سنوات)")}
              value={primaryLife}
              onChange={setPrimaryLife}
            />
            <Field
              label={label("Tax useful life (years)", "العمر الإنتاجي الضريبي (سنوات)")}
              value={parallelLife}
              onChange={setParallelLife}
            />
            <Field
              label={label("Contract amount (75% vs 100%)", "مبلغ العقد (75% مقابل 100%)")}
              value={contract}
              onChange={setContract}
            />
            <Field
              label={label("Provision (primary only)", "المخصص (في الأساسي فقط)")}
              value={provision}
              onChange={setProvision}
            />
          </div>
          <Result
            title={label("Ledger-specific adjustments (tax ledger)", "تسويات خاصة بالدفتر الضريبي")}
          >
            <ul className="grid gap-1 text-sm">
              <li className="flex justify-between">
                <span>{label("Depreciation difference", "فرق الإهلاك")}</span>
                <span dir="ltr">{fmt(model.depreciation.differenceMinor)}</span>
              </li>
              <li className="flex justify-between">
                <span>{label("Revenue timing difference", "فرق توقيت الإيراد")}</span>
                <span dir="ltr">{fmt(model.revenue.differenceMinor)}</span>
              </li>
              <li className="flex justify-between">
                <span>{label("Provision difference", "فرق المخصص")}</span>
                <span dir="ltr">{fmt(model.prov.differenceMinor)}</span>
              </li>
              <li className="flex justify-between font-medium">
                <span>{label("Primary profit → tax profit", "ربح الأساسي ← الربح الضريبي")}</span>
                <span dir="ltr">
                  {fmt(ledgerProfitMinor(model.primary, REVENUE, EXPENSES))} →{" "}
                  {fmt(ledgerProfitMinor(model.tax, REVENUE, EXPENSES))}
                </span>
              </li>
            </ul>
          </Result>
        </div>
      ) : tab === "reconciliation" ? (
        <Result title={label("Primary vs tax ledger", "الدفتر الأساسي مقابل الدفتر الضريبي")}>
          <ul className="grid gap-1 text-sm">
            {model.reconciliation.rows
              .filter((r) => r.differenceMinor !== 0)
              .map((r) => (
                <li key={r.account} className="flex justify-between gap-4">
                  <span>
                    <bdi dir="ltr">{r.account}</bdi>
                  </span>
                  <span dir="ltr">
                    {fmt(r.primaryMinor)} → {fmt(r.parallelMinor)} ({fmt(r.differenceMinor)})
                  </span>
                </li>
              ))}
          </ul>
          <p className="text-sm font-medium">
            {model.reconciliation.fullyExplained
              ? label(
                  "Fully explained by ledger-specific adjustments; unexplained 0.00.",
                  "مفسَّر بالكامل بالتسويات الخاصة بالدفتر؛ غير المفسَّر 0.00.",
                )
              : `${label("Unexplained remainder (never plugged)", "باقٍ غير مفسَّر (لا يُسوّى أبداً)")}: ${fmt(model.reconciliation.totalUnexplainedMinor)}`}
          </p>
        </Result>
      ) : (
        <div className="grid gap-3">
          <Result
            title={label(
              "Independent period close (tax ledger)",
              "إغلاق فترة مستقل (الدفتر الضريبي)",
            )}
          >
            <p className="text-sm">
              {label("Period", "الفترة")}: <bdi dir="ltr">{period.period}</bdi>
              {" · "}
              {label("Status", "الحالة")}: <bdi dir="ltr">{period.status}</bdi>
              {" · "}
              {label(
                "Closing profit to retained earnings",
                "ربح الإغلاق إلى الأرباح المحتجزة",
              )}: <span dir="ltr">{fmt(model.closing.profitMinor)}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  act(() => setPeriod(advanceLedgerPeriod(period, "soft_close", "accountant")))
                }
              >
                {label("Soft-close", "إغلاق مبدئي")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  act(() => setPeriod(advanceLedgerPeriod(period, "close", "controller")))
                }
              >
                {label("Close", "إغلاق")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => act(() => assertPostingAllowed(period))}
              >
                {label("Test ordinary posting", "اختبار قيد عادي")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => act(() => setPeriod(advanceLedgerPeriod(period, "reopen", "cfo")))}
              >
                {label("Reopen (different approver)", "إعادة فتح (معتمِد مختلف)")}
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {label(
                "Closing the tax ledger never closes the primary ledger.",
                "إغلاق الدفتر الضريبي لا يغلق الدفتر الأساسي أبداً.",
              )}
            </p>
          </Result>
          <Result
            title={label(
              "Adjustment controls (separation of duties)",
              "ضوابط التسويات (فصل المهام)",
            )}
          >
            <p className="text-sm">
              {label("Status", "الحالة")}: <bdi dir="ltr">{control.status}</bdi>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  act(() => setControl(advanceAdjustment(control, "review", "reviewer")))
                }
              >
                {label("Review", "مراجعة")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  act(() => setControl(advanceAdjustment(control, "approve", "approver")))
                }
              >
                {label("Approve", "اعتماد")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => act(() => setControl(advanceAdjustment(control, "post", "poster")))}
              >
                {label("Post", "ترحيل")}
              </Button>
            </div>
          </Result>
          {controlError && (
            <p role="alert" className="text-sm text-destructive">
              {controlError}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
