import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { currentTax, taxReconciliation, totalTaxExpense } from "@/lib/bmk/incomeTax";
import { deferredTax } from "@/lib/bmk/deferredTax";

/**
 * Income-tax screens (IAS 12): current tax, deferred tax and the
 * tax-expense reconciliation / effective rate, in one workspace.
 * Calculation and balanced journal proposals only: nothing is saved or
 * posted here. Persistence tables/RPCs await an owner-approved Lovable
 * managed migration; posting then follows the per-company policy. The
 * enacted rate, adjustment classification and loss-relief eligibility are
 * the caller's inputs per the jurisdiction's law — reference, not tax
 * advice. RTM stays 0/106, Blueprint stays review_candidate.
 */

type Label = (en: string, ar: string) => string;
type Tab = "current" | "deferred" | "reconciliation";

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
  if (lines.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {label("No movement, so no journal is proposed.", "لا حركة، فلا يُقترح أي قيد.")}
      </p>
    );
  }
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

export function IncomeTaxWorkspace({
  companyId,
  arabic,
}: {
  companyId: string;
  arabic: boolean;
}) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [tab, setTab] = useState<Tab>("current");

  // Current-tax acceptance example: profit 1,000,000 + permanent net 30,000
  // + temporary net 20,000 - losses utilised 50,000 = taxable 1,000,000 at
  // 9% = 90,000; + prior-period 2,000 = expense 92,000; less credits 5,000
  // and payments on account 60,000 = net payable 27,000.
  const [profit, setProfit] = useState("1000000");
  const [permanentAdd, setPermanentAdd] = useState("50000");
  const [permanentDeduct, setPermanentDeduct] = useState("20000");
  const [temporaryAdd, setTemporaryAdd] = useState("30000");
  const [temporaryDeduct, setTemporaryDeduct] = useState("10000");
  const [lossesCarried, setLossesCarried] = useState("80000");
  const [lossesUtilised, setLossesUtilised] = useState("50000");
  const [rate, setRate] = useState("9");
  const [credits, setCredits] = useState("5000");
  const [payments, setPayments] = useState("60000");
  const [priorPeriod, setPriorPeriod] = useState("2000");
  const [expenseAccount, setExpenseAccount] = useState("6700");
  const [payableAccount, setPayableAccount] = useState("2700");

  // Deferred-tax acceptance example at 9%: asset 500,000/400,000 -> DTL
  // 9,000; liability 200,000/120,000 -> DTA 7,200; unused losses 50,000 ->
  // 4,500; unused credits 1,000; probable profit 200,000 caps nothing here;
  // gross DTA 12,700 presented net of DTL = 3,700 when offset conditions hold.
  const [assetCarrying, setAssetCarrying] = useState("500000");
  const [assetTaxBase, setAssetTaxBase] = useState("400000");
  const [liabilityCarrying, setLiabilityCarrying] = useState("200000");
  const [liabilityTaxBase, setLiabilityTaxBase] = useState("120000");
  const [unusedLosses, setUnusedLosses] = useState("50000");
  const [unusedCredits, setUnusedCredits] = useState("1000");
  const [probableProfit, setProbableProfit] = useState("200000");
  const [offsetRight, setOffsetRight] = useState(true);
  const [offsetAuthority, setOffsetAuthority] = useState(true);
  const [offsetEntity, setOffsetEntity] = useState(true);
  const [dtaAccount, setDtaAccount] = useState("1750");
  const [dtlAccount, setDtlAccount] = useState("2750");

  // Reconciliation acceptance example: statutory 9% x 1,000,000 = 90,000
  // + permanent 2,700 + prior-period 2,000 - net loss/deferred benefit 6,400
  // = actual 88,300 (current 92,000 less deferred benefit 3,700); ETR 8.83%.
  const [reconPermanent, setReconPermanent] = useState("2700");
  const [reconPrior, setReconPrior] = useState("2000");
  const [reconOther, setReconOther] = useState("-6400");

  const current = useMemo(() => {
    try {
      const value = currentTax({
        accountingProfitMinor: toMinor(profit),
        adjustments: [
          { id: "permanent-add", kind: "permanent_add", amountMinor: toMinor(permanentAdd) },
          {
            id: "permanent-deduct",
            kind: "permanent_deduct",
            amountMinor: toMinor(permanentDeduct),
          },
          { id: "temporary-add", kind: "temporary_add", amountMinor: toMinor(temporaryAdd) },
          {
            id: "temporary-deduct",
            kind: "temporary_deduct",
            amountMinor: toMinor(temporaryDeduct),
          },
        ],
        lossesCarriedForwardMinor: toMinor(lossesCarried),
        lossesUtilisedMinor: toMinor(lossesUtilised),
        rateBasisPoints: toBps(rate),
        creditsAgainstPayableMinor: toMinor(credits),
        paymentsOnAccountMinor: toMinor(payments),
        priorPeriodAdjustmentMinor: toMinor(priorPeriod),
        accounts: { taxExpense: expenseAccount, taxPayable: payableAccount },
        dimensions: { companyId },
      });
      return { value, error: null as string | null };
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [
    profit,
    permanentAdd,
    permanentDeduct,
    temporaryAdd,
    temporaryDeduct,
    lossesCarried,
    lossesUtilised,
    rate,
    credits,
    payments,
    priorPeriod,
    expenseAccount,
    payableAccount,
    companyId,
  ]);

  const deferred = useMemo(() => {
    try {
      const value = deferredTax({
        items: [
          {
            id: "asset",
            kind: "asset",
            carryingMinor: toMinor(assetCarrying),
            taxBaseMinor: toMinor(assetTaxBase),
            rateBasisPoints: toBps(rate),
            origin: "profit_or_loss",
          },
          {
            id: "liability",
            kind: "liability",
            carryingMinor: toMinor(liabilityCarrying),
            taxBaseMinor: toMinor(liabilityTaxBase),
            rateBasisPoints: toBps(rate),
            origin: "profit_or_loss",
          },
        ],
        unusedLossesMinor: toMinor(unusedLosses),
        unusedCreditsMinor: toMinor(unusedCredits),
        lossRateBasisPoints: toBps(rate),
        probableFutureTaxableProfitMinor: toMinor(probableProfit),
        offset: {
          legallyEnforceableRight: offsetRight,
          sameTaxAuthority: offsetAuthority,
          sameTaxableEntity: offsetEntity,
        },
        accounts: {
          deferredTaxAsset: dtaAccount,
          deferredTaxLiability: dtlAccount,
          taxExpense: expenseAccount,
        },
        dimensions: { companyId },
      });
      return { value, error: null as string | null };
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [
    assetCarrying,
    assetTaxBase,
    liabilityCarrying,
    liabilityTaxBase,
    unusedLosses,
    unusedCredits,
    probableProfit,
    offsetRight,
    offsetAuthority,
    offsetEntity,
    dtaAccount,
    dtlAccount,
    expenseAccount,
    rate,
    companyId,
  ]);

  const reconciliation = useMemo(() => {
    if (!current.value || !deferred.value) return null;
    const total = totalTaxExpense({
      currentTaxExpenseMinor: current.value.currentTaxExpenseMinor,
      deferredMovementProfitOrLossMinor:
        deferred.value.movementByOriginMinor.profit_or_loss,
    });
    try {
      const value = taxReconciliation({
        accountingProfitMinor: toMinor(profit),
        statutoryRateBasisPoints: toBps(rate),
        items: [
          { id: "permanent", taxEffectMinor: toMinor(reconPermanent) },
          { id: "prior-period", taxEffectMinor: toMinor(reconPrior) },
          { id: "other", taxEffectMinor: toMinor(reconOther) },
        ],
        actualTaxExpenseMinor: total.totalTaxExpenseMinor,
      });
      return { value, total, error: null as string | null };
    } catch (e) {
      return {
        value: null,
        total,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [current.value, deferred.value, profit, rate, reconPermanent, reconPrior, reconOther]);

  const tabs: { id: Tab; en: string; ar: string }[] = [
    { id: "current", en: "Current tax", ar: "الضريبة الحالية" },
    { id: "deferred", en: "Deferred tax (IAS 12)", ar: "الضريبة المؤجلة (IAS 12)" },
    {
      id: "reconciliation",
      en: "Reconciliation & effective rate",
      ar: "التسوية والمعدل الفعّال",
    },
  ];

  return (
    <section className="grid gap-4" aria-labelledby="income-tax">
      <h2 id="income-tax" className="text-xl font-semibold">
        {label("Income tax (IAS 12)", "ضريبة الدخل (IAS 12)")}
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

      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label={label("Accounting profit / (loss)", "الربح المحاسبي / (الخسارة)")}
          value={profit}
          onChange={setProfit}
        />
        <Field
          label={label("Enacted tax rate %", "معدل الضريبة المقرر %")}
          value={rate}
          onChange={setRate}
        />
        <Field
          label={label("Tax expense account", "حساب مصروف الضريبة")}
          value={expenseAccount}
          onChange={setExpenseAccount}
          type="text"
        />
      </div>

      {tab === "current" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Permanent differences added", "فروق دائمة تُضاف")}
              value={permanentAdd}
              onChange={setPermanentAdd}
            />
            <Field
              label={label("Permanent differences deducted", "فروق دائمة تُخصم")}
              value={permanentDeduct}
              onChange={setPermanentDeduct}
            />
            <Field
              label={label("Temporary differences added", "فروق مؤقتة تُضاف")}
              value={temporaryAdd}
              onChange={setTemporaryAdd}
            />
            <Field
              label={label("Temporary differences deducted", "فروق مؤقتة تُخصم")}
              value={temporaryDeduct}
              onChange={setTemporaryDeduct}
            />
            <Field
              label={label("Losses carried forward", "خسائر مرحّلة")}
              value={lossesCarried}
              onChange={setLossesCarried}
            />
            <Field
              label={label("Losses utilised", "خسائر مستخدمة")}
              value={lossesUtilised}
              onChange={setLossesUtilised}
            />
            <Field
              label={label("Credits against amount payable", "ائتمانات مقابل المستحق")}
              value={credits}
              onChange={setCredits}
            />
            <Field
              label={label("Payments on account", "دفعات على الحساب")}
              value={payments}
              onChange={setPayments}
            />
            <Field
              label={label(
                "Prior-period under/(over) provision",
                "نقص/(زيادة) مخصص فترة سابقة",
              )}
              value={priorPeriod}
              onChange={setPriorPeriod}
            />
            <Field
              label={label("Tax payable account", "حساب الضريبة المستحقة")}
              value={payableAccount}
              onChange={setPayableAccount}
              type="text"
            />
          </div>
          {current.error || !current.value ? (
            <p role="alert" className="text-sm text-destructive">
              {current.error}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <Result title={label("Taxable profit", "الربح الخاضع للضريبة")}>
                  <Amount minor={current.value.taxableProfitMinor} />
                  <p className="text-xs text-muted-foreground">
                    {label(
                      `Before loss relief ${fmt(current.value.taxableBeforeLossReliefMinor)}; losses remaining ${fmt(current.value.lossesRemainingMinor)}.`,
                      `قبل إعفاء الخسائر ${fmt(current.value.taxableBeforeLossReliefMinor)}؛ والخسائر المتبقية ${fmt(current.value.lossesRemainingMinor)}.`,
                    )}
                  </p>
                </Result>
                <Result title={label("Current tax expense", "مصروف الضريبة الحالية")}>
                  <Amount minor={current.value.currentTaxExpenseMinor} />
                  <p className="text-xs text-muted-foreground">
                    {label(
                      `Gross tax ${fmt(current.value.grossCurrentTaxMinor)} plus prior-period adjustment. Credits and payments settle the payable; they do not reduce expense.`,
                      `الضريبة الإجمالية ${fmt(current.value.grossCurrentTaxMinor)} مضافاً إليها تعديل الفترة السابقة. الائتمانات والدفعات تسوّي المستحق ولا تخفض المصروف.`,
                    )}
                  </p>
                </Result>
                <Result
                  title={label(
                    "Net payable / (receivable)",
                    "صافي المستحق / (المسترد)",
                  )}
                >
                  <Amount minor={current.value.netPayableMinor} />
                </Result>
              </div>
              <Result
                title={label(
                  "Current-tax journal proposal",
                  "اقتراح قيد الضريبة الحالية",
                )}
              >
                <Journal lines={current.value.journalProposal} label={label} />
              </Result>
            </>
          )}
        </>
      )}

      {tab === "deferred" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Asset carrying amount", "القيمة الدفترية للأصل")}
              value={assetCarrying}
              onChange={setAssetCarrying}
            />
            <Field
              label={label("Asset tax base", "الأساس الضريبي للأصل")}
              value={assetTaxBase}
              onChange={setAssetTaxBase}
            />
            <Field
              label={label("Liability carrying amount", "القيمة الدفترية للالتزام")}
              value={liabilityCarrying}
              onChange={setLiabilityCarrying}
            />
            <Field
              label={label("Liability tax base", "الأساس الضريبي للالتزام")}
              value={liabilityTaxBase}
              onChange={setLiabilityTaxBase}
            />
            <Field
              label={label("Unused tax losses", "خسائر ضريبية غير مستخدمة")}
              value={unusedLosses}
              onChange={setUnusedLosses}
            />
            <Field
              label={label("Unused tax credits", "ائتمانات ضريبية غير مستخدمة")}
              value={unusedCredits}
              onChange={setUnusedCredits}
            />
            <Field
              label={label(
                "Probable future taxable profit (DTA cap)",
                "الربح الخاضع المحتمل مستقبلاً (سقف الأصل المؤجل)",
              )}
              value={probableProfit}
              onChange={setProbableProfit}
            />
            <Field
              label={label("Deferred tax asset account", "حساب الأصل الضريبي المؤجل")}
              value={dtaAccount}
              onChange={setDtaAccount}
              type="text"
            />
            <Field
              label={label(
                "Deferred tax liability account",
                "حساب الالتزام الضريبي المؤجل",
              )}
              value={dtlAccount}
              onChange={setDtlAccount}
              type="text"
            />
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            {(
              [
                [
                  offsetRight,
                  setOffsetRight,
                  "Legally enforceable right to set off",
                  "حق قانوني قابل للتنفيذ للمقاصة",
                ],
                [
                  offsetAuthority,
                  setOffsetAuthority,
                  "Same taxation authority",
                  "السلطة الضريبية نفسها",
                ],
                [
                  offsetEntity,
                  setOffsetEntity,
                  "Same taxable entity",
                  "الكيان الخاضع نفسه",
                ],
              ] as const
            ).map(([checked, setter, en, ar]) => (
              <label key={en} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setter(e.target.checked)}
                />
                <span>{label(en, ar)}</span>
              </label>
            ))}
          </div>
          {deferred.error || !deferred.value ? (
            <p role="alert" className="text-sm text-destructive">
              {deferred.error}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <Result title={label("Gross deferred tax asset", "الأصل الضريبي المؤجل الإجمالي")}>
                  <Amount minor={deferred.value.grossDeferredTaxAssetMinor} />
                  <p className="text-xs text-muted-foreground">
                    {label(
                      `Unrecognised under the recoverability cap: ${fmt(deferred.value.unrecognisedDeferredTaxAssetMinor)}.`,
                      `غير المعترف به بموجب سقف القابلية للاسترداد: ${fmt(deferred.value.unrecognisedDeferredTaxAssetMinor)}.`,
                    )}
                  </p>
                </Result>
                <Result
                  title={label(
                    "Gross deferred tax liability",
                    "الالتزام الضريبي المؤجل الإجمالي",
                  )}
                >
                  <Amount minor={deferred.value.grossDeferredTaxLiabilityMinor} />
                </Result>
                <Result title={label("Presented (IAS 12.74)", "العرض (IAS 12.74)")}>
                  <p dir="ltr" className="text-lg font-semibold">
                    {`DTA ${fmt(deferred.value.presentedDeferredTaxAssetMinor)} / DTL ${fmt(deferred.value.presentedDeferredTaxLiabilityMinor)}`}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {deferred.value.offsetApplied
                      ? label(
                          "Offset applied: all three conditions hold.",
                          "طُبِّقت المقاصة: تحققت الشروط الثلاثة.",
                        )
                      : label(
                          "Presented gross: an offset condition does not hold.",
                          "يُعرض بالإجمالي: أحد شروط المقاصة غير متحقق.",
                        )}
                  </p>
                </Result>
              </div>
              <Result
                title={label(
                  "Deferred-tax journal proposal",
                  "اقتراح قيد الضريبة المؤجلة",
                )}
              >
                <Journal lines={deferred.value.journalProposal} label={label} />
              </Result>
            </>
          )}
        </>
      )}

      {tab === "reconciliation" && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label(
                "Permanent differences (tax effect)",
                "الفروق الدائمة (الأثر الضريبي)",
              )}
              value={reconPermanent}
              onChange={setReconPermanent}
            />
            <Field
              label={label("Prior-period adjustment", "تعديل فترة سابقة")}
              value={reconPrior}
              onChange={setReconPrior}
            />
            <Field
              label={label(
                "Loss relief, credits & deferred movement (net)",
                "إعفاء الخسائر والائتمانات وحركة المؤجل (صافي)",
              )}
              value={reconOther}
              onChange={setReconOther}
            />
          </div>
          {!reconciliation || reconciliation.error || !reconciliation.value ? (
            <p role="alert" className="text-sm text-destructive">
              {reconciliation?.error ??
                label(
                  "Fix the current and deferred tabs first.",
                  "صحّح تبويبي الضريبة الحالية والمؤجلة أولاً.",
                )}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Result title={label("Tax at statutory rate", "الضريبة بالمعدل القانوني")}>
                <Amount minor={reconciliation.value.taxAtStatutoryRateMinor} />
              </Result>
              <Result title={label("Total tax expense", "إجمالي مصروف الضريبة")}>
                <Amount minor={reconciliation.total.totalTaxExpenseMinor} />
                <p className="text-xs text-muted-foreground">
                  {label(
                    `Current plus deferred through profit or loss (deferred ${fmt(reconciliation.total.deferredTaxExpenseMinor)}).`,
                    `الحالية مضافاً إليها المؤجلة عبر الربح أو الخسارة (المؤجلة ${fmt(reconciliation.total.deferredTaxExpenseMinor)}).`,
                  )}
                </p>
              </Result>
              <Result title={label("Effective tax rate", "المعدل الفعّال للضريبة")}>
                <p dir="ltr" className="text-lg font-semibold">
                  {reconciliation.value.effectiveRateBasisPoints === null
                    ? "—"
                    : `${(reconciliation.value.effectiveRateBasisPoints / 100).toFixed(2)}%`}
                </p>
              </Result>
              <Result title={label("Unexplained remainder", "الباقي غير المفسَّر")}>
                <Amount minor={reconciliation.value.unexplainedMinor} />
                <p className="text-xs text-muted-foreground">
                  {label(
                    "Reported as-is, never plugged: a non-zero remainder means the reconciliation is incomplete.",
                    "يُعرض كما هو ولا يُسدّ قسراً: الباقي غير الصفري يعني أن التسوية غير مكتملة.",
                  )}
                </p>
              </Result>
            </div>
          )}
        </>
      )}

      <p className="text-xs text-muted-foreground">
        {label(
          "Reference: IAS 12 — current tax on taxable profit at the enacted rate (12.46), deferred tax on temporary differences with the DTA recoverability cap (12.24/12.34), offset only with a legally enforceable right, the same authority and the same entity (12.74), movement following its origin (12.58/12.61A), and the statutory-to-effective reconciliation (12.81). Group relief, loss carry-back/expiry and uncertain tax treatments (IFRIC 23) are jurisdiction inputs outside this calculation core. This is a calculation reference, not tax advice.",
          "المرجع: IAS 12 — الضريبة الحالية على الربح الخاضع بالمعدل المقرر (12.46)، والضريبة المؤجلة على الفروق المؤقتة مع سقف قابلية استرداد الأصل المؤجل (12.24 و12.34)، والمقاصة فقط مع حق قانوني قابل للتنفيذ والسلطة نفسها والكيان نفسه (12.74)، واتباع الحركة لمصدرها (12.58 و12.61A)، وتسوية المعدل القانوني إلى الفعّال (12.81). إعفاء المجموعة وترحيل الخسائر للخلف وانتهاؤها والمعالجات الضريبية غير المؤكدة (IFRIC 23) مدخلات بحسب الولاية خارج نواة الحساب هذه. هذا مرجع حسابي وليس استشارة ضريبية.",
        )}
      </p>
    </section>
  );
}
