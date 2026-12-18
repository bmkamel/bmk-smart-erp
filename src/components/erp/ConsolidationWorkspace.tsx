import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  acquisitionAccounting,
  advanceConsolidation,
  consolidationWorksheet,
  dividendElimination,
  equityMethod,
  intercompanyBalanceElimination,
  intercompanyMatching,
  intercompanySaleElimination,
  investmentElimination,
  lossOfControlDisposal,
  nciRollForward,
  ownershipChangeWithoutLossOfControl,
  translateForeignOperation,
  type ConsolidationAccounts,
  type ConsolidationControl,
} from "@/lib/bmk/consolidation";

/**
 * Group consolidation & intercompany screens: acquisition and NCI,
 * eliminations with the consolidation worksheet, foreign-operation
 * translation and the equity method, and matching with pack controls.
 * Calculation and balanced elimination-journal proposals only: nothing is
 * saved or posted here and no consolidated statements are published.
 * Cross-company access stays restricted to users authorised in the group
 * companies for intercompany; entity packs, persistence and published
 * statements await an owner-approved Lovable managed migration, and
 * posting then follows the per-company policy. Reference implementation
 * of IFRS 3/10, IAS 21/28 — not accounting advice for a specific group.
 * RTM stays 0/106, Blueprint stays review_candidate.
 */

type Label = (en: string, ar: string) => string;
type Tab = "acquisition" | "eliminations" | "translation" | "controls";

const toMinor = (major: string) => Math.round(Number(major || "0") * 100);
const toBps = (percent: string) => Math.round(Number(percent || "0") * 100);
const fmt = (minor: number) =>
  (minor / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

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

const ACCOUNTS: ConsolidationAccounts = {
  subsidiaryEquity: "3100",
  goodwill: "1710",
  investment: "1720",
  nci: "3200",
  bargainPurchaseGain: "4900",
  intercompanyReceivable: "1410",
  intercompanyPayable: "2410",
  sales: "4100",
  costOfSales: "5100",
  inventory: "1310",
  interestIncome: "4600",
  interestExpense: "5600",
  dividendIncome: "4610",
  dividendsPaid: "3300",
  fixedAssets: "1510",
  depreciationExpense: "6200",
  accumulatedDepreciation: "1520",
  gainOnDisposal: "4620",
};

export function ConsolidationWorkspace({
  companyId,
  arabic,
}: {
  companyId: string;
  arabic: boolean;
}) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [tab, setTab] = useState<Tab>("acquisition");
  // Acceptance example: 80% acquired for 960,000 over identifiable net
  // assets of 1,000,000 (NCI 200,000, goodwill 160,000); subsidiary
  // profit 150,000, OCI 10,000, dividends 50,000 (NCI closes 222,000);
  // intercompany sale 500,000 at 20% margin, 40% unsold (unrealised
  // profit 40,000); foreign operation CTA 48,250; associate carrying
  // amount 425,000; disposal gain 182,000.
  const [ownership, setOwnership] = useState("80");
  const [consideration, setConsideration] = useState("960000");
  const [netAssets, setNetAssets] = useState("1000000");
  const [subProfit, setSubProfit] = useState("150000");
  const [subDividends, setSubDividends] = useState("50000");
  const [icSale, setIcSale] = useState("500000");
  const [icMargin, setIcMargin] = useState("20");
  const [icUnsold, setIcUnsold] = useState("40");
  const [icReceivable, setIcReceivable] = useState("300000");
  const [icPayable, setIcPayable] = useState("295000");
  const [control, setControl] = useState<ConsolidationControl>({ status: "draft" });
  const [controlError, setControlError] = useState<string | null>(null);

  const acquisition = useMemo(() => {
    try {
      const value = acquisitionAccounting({
        ownershipBps: toBps(ownership),
        considerationMinor: toMinor(consideration),
        identifiableNetAssetsMinor: toMinor(netAssets),
        nciBasis: "proportionate",
      });
      const nci = nciRollForward({
        openingMinor: value.nciMinor,
        nciBps: value.nciBps,
        subsidiaryProfitMinor: toMinor(subProfit),
        subsidiaryOciMinor: 1_000_000,
        subsidiaryDividendsMinor: toMinor(subDividends),
      });
      const journal = investmentElimination({
        subsidiaryEquityAtAcquisitionMinor: toMinor(netAssets),
        acquisition: value,
        accounts: ACCOUNTS,
        dimensions: { companyId },
      });
      const ownershipChange = ownershipChangeWithoutLossOfControl({
        considerationMinor: 18_000_000,
        nciCarryingAcquiredMinor: 11_000_000,
      });
      const disposal = lossOfControlDisposal({
        proceedsMinor: 110_000_000,
        retainedInterestFairValueMinor: 26_000_000,
        netAssetsDerecognisedMinor: 140_000_000,
        nciDerecognisedMinor: nci.closingMinor,
      });
      return { value, nci, journal, ownershipChange, disposal, error: null as string | null };
    } catch (e) {
      return {
        value: null,
        nci: null,
        journal: null,
        ownershipChange: null,
        disposal: null,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [ownership, consideration, netAssets, subProfit, subDividends, companyId]);

  const eliminations = useMemo(() => {
    if (!acquisition.value) return null;
    try {
      const sale = intercompanySaleElimination({
        saleMinor: toMinor(icSale),
        marginBps: toBps(icMargin),
        unsoldBps: toBps(icUnsold),
        direction: "upstream",
        nciBps: acquisition.value.nciBps,
        accounts: ACCOUNTS,
        dimensions: { companyId },
      });
      const balance = intercompanyBalanceElimination({
        receivableMinor: toMinor(icReceivable),
        payableMinor: toMinor(icPayable),
        accounts: ACCOUNTS,
        dimensions: { companyId },
      });
      const dividend = dividendElimination({
        subsidiaryDividendsMinor: toMinor(subDividends),
        ownershipBps: acquisition.value.ownershipBps,
        accounts: ACCOUNTS,
        dimensions: { companyId },
      });
      const worksheet = consolidationWorksheet({
        entities: [
          {
            entityId: "parent",
            lines: [
              { accountCode: "1720", debitMinor: toMinor(consideration), creditMinor: 0 },
              { accountCode: "1410", debitMinor: toMinor(icReceivable), creditMinor: 0 },
              { accountCode: "4100", debitMinor: 0, creditMinor: toMinor(icSale) },
              {
                accountCode: "3000",
                debitMinor: 0,
                creditMinor: toMinor(consideration) + toMinor(icReceivable) - toMinor(icSale),
              },
            ],
          },
          {
            entityId: "subsidiary",
            lines: [
              { accountCode: "1310", debitMinor: toMinor(netAssets), creditMinor: 0 },
              {
                accountCode: "5100",
                debitMinor: toMinor(icSale) - sale.unrealisedProfitMinor - 4_000_000,
                creditMinor: 0,
              },
              { accountCode: "2410", debitMinor: 0, creditMinor: toMinor(icPayable) },
              { accountCode: "3100", debitMinor: 0, creditMinor: toMinor(netAssets) },
              {
                // External sales balancing the subsidiary pack.
                accountCode: "4100",
                debitMinor: 0,
                creditMinor:
                  toMinor(icSale) - sale.unrealisedProfitMinor - 4_000_000 - toMinor(icPayable),
              },
            ],
          },
        ],
        eliminations: [
          investmentElimination({
            subsidiaryEquityAtAcquisitionMinor: toMinor(netAssets),
            acquisition: acquisition.value,
            accounts: ACCOUNTS,
            dimensions: { companyId },
          }),
          sale.journal,
        ],
      });
      return { sale, balance, dividend, worksheet, error: null as string | null };
    } catch (e) {
      return {
        sale: null,
        balance: null,
        dividend: null,
        worksheet: null,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [
    acquisition.value,
    icSale,
    icMargin,
    icUnsold,
    icReceivable,
    icPayable,
    subDividends,
    consideration,
    netAssets,
    companyId,
  ]);

  const translation = useMemo(() => {
    try {
      const fx = translateForeignOperation({
        assetsFcMinor: 200_000_000,
        liabilitiesFcMinor: 80_000_000,
        openingEquityFcMinor: 90_000_000,
        profitFcMinor: 35_000_000,
        dividendsFcMinor: 5_000_000,
        closingRateMicro: 250_000,
        averageRateMicro: 240_000,
        historicalRateMicro: 200_000,
        dividendRateMicro: 245_000,
        nciBps: acquisition.value?.nciBps ?? 2_000,
      });
      const associate = equityMethod({
        openingCarryingMinor: 40_000_000,
        ownershipBps: 3_000,
        associateProfitMinor: 20_000_000,
        dividendsReceivedMinor: 1_500_000,
        impairmentMinor: 2_000_000,
      });
      return { fx, associate, error: null as string | null };
    } catch (e) {
      return {
        fx: null,
        associate: null,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [acquisition.value]);

  const matching = useMemo(
    () =>
      intercompanyMatching({
        pairs: [
          {
            pairId: "IC-1",
            entityA: "parent",
            entityB: "subsidiary",
            receivableMinor: toMinor(icReceivable),
            payableMinor: toMinor(icPayable),
          },
          {
            pairId: "IC-2",
            entityA: "parent",
            entityB: "subsidiary-2",
            receivableMinor: 5_000_000,
            payableMinor: 5_000_000,
          },
        ],
      }),
    [icReceivable, icPayable],
  );

  const tabs: { id: Tab; en: string; ar: string }[] = [
    { id: "acquisition", en: "Acquisition & NCI", ar: "الاستحواذ وحقوق غير المسيطرين" },
    { id: "eliminations", en: "Eliminations & worksheet", ar: "الاستبعادات وورقة التوحيد" },
    { id: "translation", en: "Translation & associates", ar: "الترجمة والشركات الزميلة" },
    { id: "controls", en: "Matching & controls", ar: "المطابقة والضوابط" },
  ];

  const actors = ["group-preparer", "group-reviewer", "cfo", "group-publisher"];
  const nextActor =
    control.status === "draft"
      ? actors[0]
      : control.status === "matched"
        ? actors[1]
        : control.status === "eliminations_reviewed"
          ? actors[2]
          : control.status === "approved"
            ? actors[3]
            : null;

  function advance(actor: string) {
    try {
      setControl(advanceConsolidation(control, actor));
      setControlError(null);
    } catch (e) {
      setControlError(e instanceof Error ? e.message : "Invalid transition");
    }
  }

  return (
    <section className="grid gap-4" aria-labelledby="consolidation">
      <h2 id="consolidation" className="text-xl font-semibold">
        {label("Group consolidation & intercompany", "توحيد المجموعة والمعاملات بين الشركات")}
      </h2>
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        {label(
          "Calculation and elimination-journal proposals only: nothing is saved or posted from this screen and no consolidated statements are published. Entity packs and persistence await an owner-approved managed migration; cross-company access stays restricted to users authorised in the group companies for intercompany.",
          "حساب واقتراح قيود استبعاد فقط: لا يُحفظ ولا يُرحَّل شيء من هذه الشاشة، ولا تُنشر قوائم موحدة. حزم الشركات والحفظ تنتظر ترحيلاً مداراً بموافقة المالك، ويبقى الوصول بين الشركات مقصوراً على المستخدمين المخوّلين في شركات المجموعة للمعاملات البينية.",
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

      {tab === "acquisition" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Ownership %", "نسبة الملكية %")}
              value={ownership}
              onChange={setOwnership}
            />
            <Field
              label={label("Consideration", "مقابل الاستحواذ")}
              value={consideration}
              onChange={setConsideration}
            />
            <Field
              label={label(
                "Identifiable net assets (fair value)",
                "صافي الأصول المحددة (القيمة العادلة)",
              )}
              value={netAssets}
              onChange={setNetAssets}
            />
            <Field
              label={label("Subsidiary profit", "ربح الشركة التابعة")}
              value={subProfit}
              onChange={setSubProfit}
            />
            <Field
              label={label("Subsidiary dividends", "توزيعات الشركة التابعة")}
              value={subDividends}
              onChange={setSubDividends}
            />
          </div>
          {acquisition.error && (
            <p role="alert" className="text-sm text-destructive">
              {acquisition.error}
            </p>
          )}
          {acquisition.value && acquisition.nci && acquisition.journal && (
            <Result
              title={label("Acquisition and NCI result", "نتيجة الاستحواذ وحقوق غير المسيطرين")}
            >
              <p dir="ltr">
                {label("Goodwill", "الشهرة")}: {fmt(acquisition.value.goodwillMinor)} ·{" "}
                {label("NCI at acquisition", "حقوق غير المسيطرين عند الاستحواذ")}:{" "}
                {fmt(acquisition.value.nciMinor)}
              </p>
              <p dir="ltr" className="text-lg font-semibold">
                {label("NCI closing", "رصيد حقوق غير المسيطرين الختامي")}:{" "}
                {fmt(acquisition.nci.closingMinor)}
              </p>
              <ul dir="ltr" className="grid gap-1 text-sm">
                {acquisition.journal.map((line) => (
                  <li key={line.accountCode}>
                    {line.debitMinor > 0 ? "Dr" : "Cr"} {line.accountCode}{" "}
                    {fmt(line.debitMinor || line.creditMinor)}
                  </li>
                ))}
              </ul>
              {acquisition.ownershipChange && acquisition.disposal && (
                <p dir="ltr" className="text-sm">
                  {label(
                    "Buying a further stake without losing control: parent-equity difference",
                    "شراء حصة إضافية دون فقدان السيطرة: فرق حقوق الملكية الأم",
                  )}
                  : {fmt(acquisition.ownershipChange.parentEquityDifferenceMinor)} ·{" "}
                  {label("Loss-of-control disposal gain", "ربح فقدان السيطرة")}:{" "}
                  {fmt(acquisition.disposal.gainMinor)}
                </p>
              )}
            </Result>
          )}
        </>
      )}

      {tab === "eliminations" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Intercompany sale", "المبيعات بين الشركات")}
              value={icSale}
              onChange={setIcSale}
            />
            <Field
              label={label("Margin %", "هامش الربح %")}
              value={icMargin}
              onChange={setIcMargin}
            />
            <Field
              label={label("Unsold in inventory %", "غير المباع في المخزون %")}
              value={icUnsold}
              onChange={setIcUnsold}
            />
            <Field
              label={label("Intercompany receivable", "الذمم بين الشركات")}
              value={icReceivable}
              onChange={setIcReceivable}
            />
            <Field
              label={label("Intercompany payable", "الدائنون بين الشركات")}
              value={icPayable}
              onChange={setIcPayable}
            />
          </div>
          {eliminations?.error && (
            <p role="alert" className="text-sm text-destructive">
              {eliminations.error}
            </p>
          )}
          {eliminations?.sale && eliminations.balance && eliminations.worksheet && (
            <Result title={label("Eliminations and worksheet", "الاستبعادات وورقة التوحيد")}>
              <p dir="ltr">
                {label("Unrealised profit in inventory", "الربح غير المحقق في المخزون")}:{" "}
                {fmt(eliminations.sale.unrealisedProfitMinor)} ·{" "}
                {label("borne by NCI (upstream)", "يتحمله غير المسيطرين (صاعد)")}:{" "}
                {fmt(eliminations.sale.nciShareOfUnrealisedMinor)}
              </p>
              <p dir="ltr">
                {label("Balance eliminated", "الرصيد المستبعد")}:{" "}
                {fmt(eliminations.balance.eliminatedMinor)} ·{" "}
                {label("matching difference (never plugged)", "فرق المطابقة (لا يُسوّى قسراً)")}:{" "}
                {fmt(eliminations.balance.differenceMinor)}
              </p>
              <p dir="ltr" className="text-lg font-semibold">
                {label("Consolidated trial balance", "ميزان المراجعة الموحد")}:{" "}
                {fmt(eliminations.worksheet.consolidatedDebitMinor)} ={" "}
                {fmt(eliminations.worksheet.consolidatedCreditMinor)}
              </p>
              <ul dir="ltr" className="grid gap-1 text-sm">
                {eliminations.worksheet.consolidated.map((line) => (
                  <li key={line.accountCode}>
                    {line.debitMinor > 0 ? "Dr" : "Cr"} {line.accountCode}{" "}
                    {fmt(line.debitMinor || line.creditMinor)}
                  </li>
                ))}
              </ul>
            </Result>
          )}
        </>
      )}

      {tab === "translation" && translation.fx && translation.associate && (
        <Result title={label("Translation and equity method", "الترجمة وطريقة حقوق الملكية")}>
          <p dir="ltr">
            {label(
              "Foreign-operation net assets (closing rate)",
              "صافي أصول العملية الأجنبية (سعر الإقفال)",
            )}
            : {fmt(translation.fx.netAssetsMinor)} ·{" "}
            {label("profit (average rate)", "الربح (السعر المتوسط)")}:{" "}
            {fmt(translation.fx.profitMinor)}
          </p>
          <p dir="ltr" className="text-lg font-semibold">
            {label(
              "Cumulative translation adjustment (OCI)",
              "فروق الترجمة التراكمية (الدخل الشامل الآخر)",
            )}
            : {fmt(translation.fx.ctaMinor)}
          </p>
          <p dir="ltr">
            {label("CTA parent / NCI", "فروق الترجمة: الأم / غير المسيطرين")}:{" "}
            {fmt(translation.fx.ctaParentMinor)} / {fmt(translation.fx.ctaNciMinor)}
          </p>
          <p dir="ltr">
            {label(
              "Associate carrying amount (30%, equity method)",
              "القيمة الدفترية للشركة الزميلة (30%، طريقة حقوق الملكية)",
            )}
            : {fmt(translation.associate.closingCarryingMinor)}
          </p>
        </Result>
      )}

      {tab === "controls" && (
        <Result
          title={label(
            "Intercompany matching and pack controls",
            "مطابقة المعاملات البينية وضوابط الحزمة",
          )}
        >
          <p dir="ltr">
            {label("Matched pairs", "الأزواج المطابقة")}: {matching.matched.length} ·{" "}
            {label("differences to investigate", "فروق قيد التحقق")}: {matching.differences.length}{" "}
            ({fmt(matching.totalDifferenceMinor)})
          </p>
          <ul dir="ltr" className="grid gap-1 text-sm">
            {matching.differences.map((d) => (
              <li key={d.pairId}>
                {d.pairId} {d.entityA} / {d.entityB}: {fmt(d.receivableMinor)} vs{" "}
                {fmt(d.payableMinor)} · {label("difference", "الفرق")} {fmt(d.differenceMinor)}
              </li>
            ))}
          </ul>
          <p dir="ltr">
            {label("Status", "الحالة")}: {control.status}
          </p>
          {controlError && (
            <p role="alert" className="text-sm text-destructive">
              {controlError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {nextActor && (
              <Button size="sm" onClick={() => advance(nextActor)}>
                {label(`Advance as ${nextActor}`, `تقدم بصفة ${nextActor}`)}
              </Button>
            )}
            {control.status === "matched" && (
              <Button size="sm" variant="outline" onClick={() => advance("group-preparer")}>
                {label("Attempt self-review", "محاولة المراجعة الذاتية")}
              </Button>
            )}
          </div>
        </Result>
      )}
    </section>
  );
}
