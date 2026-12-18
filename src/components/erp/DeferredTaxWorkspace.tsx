import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  deferredTax,
  type DeferredTaxInput,
  type TemporaryDifferenceOrigin,
} from "@/lib/bmk/deferredTax";

/**
 * Screen for the IAS 12 deferred tax engine (2026-12-18). The engine is a
 * pure calculation core, so this workspace computes the recognised deferred
 * tax asset/liability, the recoverability cap, offsetting presentation, the
 * movement by origin and a balanced journal proposal in the browser and
 * labels them as proposals only: nothing is saved or posted here.
 * Persistence (tables/RPCs) and posting stay pending an owner-approved
 * Lovable managed migration; posting then goes through the governed path
 * (per-company policy), never from this screen directly. The enacted rate,
 * tax bases and recoverability assessment are the caller's inputs; this is
 * not tax advice. RTM stays 0/106, Blueprint stays review_candidate.
 */

type Label = (en: string, ar: string) => string;

const toMinor = (major: string) => Math.round(Number(major || "0") * 100);
const toBps = (percent: string) => Math.round(Number(percent || "0") * 100);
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

function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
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

export function DeferredTaxWorkspace({
  companyId,
  arabic,
}: {
  companyId: string;
  arabic: boolean;
}) {
  const label: Label = (en, ar) => (arabic ? ar : en);

  // Acceptance example: PPE carrying 1,000,000 vs tax base 600,000 at 9%
  // gives a 36,000 deferred tax liability; a 500,000 provision (tax base 0)
  // at 9% gives a 45,000 deferred tax asset.
  const [assetCarrying, setAssetCarrying] = useState("1000000");
  const [assetTaxBase, setAssetTaxBase] = useState("600000");
  const [assetRate, setAssetRate] = useState("9");
  const [assetOrigin, setAssetOrigin] = useState<TemporaryDifferenceOrigin>("profit_or_loss");
  const [assetExempt, setAssetExempt] = useState(false);
  const [liabilityCarrying, setLiabilityCarrying] = useState("500000");
  const [liabilityTaxBase, setLiabilityTaxBase] = useState("0");
  const [liabilityRate, setLiabilityRate] = useState("9");
  const [liabilityOrigin, setLiabilityOrigin] =
    useState<TemporaryDifferenceOrigin>("profit_or_loss");
  const [liabilityExempt, setLiabilityExempt] = useState(false);

  const [unusedLosses, setUnusedLosses] = useState("0");
  const [unusedCredits, setUnusedCredits] = useState("0");
  const [lossRate, setLossRate] = useState("9");
  // Empty = recoverability asserted without a cap (IAS 12.24/12.34).
  const [probableProfit, setProbableProfit] = useState("");

  const [offsetRight, setOffsetRight] = useState(true);
  const [offsetAuthority, setOffsetAuthority] = useState(true);
  const [offsetEntity, setOffsetEntity] = useState(true);

  const [dtaAccount, setDtaAccount] = useState("1160");
  const [dtlAccount, setDtlAccount] = useState("2160");
  const [taxExpenseAccount, setTaxExpenseAccount] = useState("7110");
  const [ociAccount, setOciAccount] = useState("7130");
  const [equityAccount, setEquityAccount] = useState("3130");

  const result = useMemo(() => {
    try {
      const input: DeferredTaxInput = {
        items: [
          {
            id: "asset",
            kind: "asset",
            carryingMinor: toMinor(assetCarrying),
            taxBaseMinor: toMinor(assetTaxBase),
            rateBasisPoints: toBps(assetRate),
            origin: assetOrigin,
            ...(assetExempt ? { exemptInitialRecognition: true } : {}),
          },
          {
            id: "liability",
            kind: "liability",
            carryingMinor: toMinor(liabilityCarrying),
            taxBaseMinor: toMinor(liabilityTaxBase),
            rateBasisPoints: toBps(liabilityRate),
            origin: liabilityOrigin,
            ...(liabilityExempt ? { exemptInitialRecognition: true } : {}),
          },
        ],
        unusedLossesMinor: toMinor(unusedLosses),
        unusedCreditsMinor: toMinor(unusedCredits),
        lossRateBasisPoints: toBps(lossRate),
        ...(probableProfit.trim() === ""
          ? {}
          : { probableFutureTaxableProfitMinor: toMinor(probableProfit) }),
        offset: {
          legallyEnforceableRight: offsetRight,
          sameTaxAuthority: offsetAuthority,
          sameTaxableEntity: offsetEntity,
        },
        accounts: {
          deferredTaxAsset: dtaAccount,
          deferredTaxLiability: dtlAccount,
          taxExpense: taxExpenseAccount,
          oci: ociAccount,
          equity: equityAccount,
        },
        dimensions: { companyId },
      };
      return { value: deferredTax(input), error: null as string | null };
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [
    assetCarrying,
    assetTaxBase,
    assetRate,
    assetOrigin,
    assetExempt,
    liabilityCarrying,
    liabilityTaxBase,
    liabilityRate,
    liabilityOrigin,
    liabilityExempt,
    unusedLosses,
    unusedCredits,
    lossRate,
    probableProfit,
    offsetRight,
    offsetAuthority,
    offsetEntity,
    dtaAccount,
    dtlAccount,
    taxExpenseAccount,
    ociAccount,
    equityAccount,
    companyId,
  ]);

  const originOptions: { id: TemporaryDifferenceOrigin; en: string; ar: string }[] = [
    { id: "profit_or_loss", en: "Profit or loss", ar: "الربح أو الخسارة" },
    { id: "oci", en: "Other comprehensive income", ar: "الدخل الشامل الآخر" },
    { id: "equity", en: "Equity", ar: "حقوق الملكية" },
  ];
  const originSelect = (
    text: string,
    value: TemporaryDifferenceOrigin,
    onChange: (v: TemporaryDifferenceOrigin) => void,
  ) => (
    <label className="grid gap-1 text-sm">
      <span>{text}</span>
      <select
        className="rounded-md border bg-background p-2"
        value={value}
        onChange={(e) => onChange(e.target.value as TemporaryDifferenceOrigin)}
      >
        {originOptions.map((o) => (
          <option key={o.id} value={o.id}>
            {label(o.en, o.ar)}
          </option>
        ))}
      </select>
    </label>
  );

  const itemName = (id: string) =>
    id === "asset"
      ? label("Asset (e.g. PPE)", "أصل (مثل الممتلكات والمعدات)")
      : id === "liability"
        ? label("Liability (e.g. provision)", "التزام (مثل المخصص)")
        : id === "unused-tax-losses"
          ? label("Unused tax losses", "الخسائر الضريبية غير المستخدمة")
          : label("Unused tax credits", "الائتمانات الضريبية غير المستخدمة");
  const classificationName = (c: string) =>
    c === "taxable"
      ? label("Taxable (DTL)", "خاضع للضريبة (التزام ضريبي مؤجل)")
      : c === "deductible"
        ? label("Deductible (DTA)", "قابل للخصم (أصل ضريبي مؤجل)")
        : c === "exempt"
          ? label("Exempt (initial recognition)", "معفى (الاعتراف الأولي)")
          : label("No difference", "لا فرق");

  const v = result.value;

  return (
    <section className="grid gap-4" aria-labelledby="deferred-tax">
      <h2 id="deferred-tax" className="text-xl font-semibold">
        {label("Deferred tax (IAS 12)", "الضريبة المؤجلة (IAS 12)")}
      </h2>
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        {label(
          "Calculation and journal proposal only: nothing is saved or posted from this screen, and this is not tax advice. Persistence tables/RPCs await an owner-approved managed migration, and posting then follows the company posting policy.",
          "حساب واقتراح قيد فقط: لا يُحفظ ولا يُرحَّل شيء من هذه الشاشة، وليس هذا مشورة ضريبية. جداول الحفظ وواجهاتها تنتظر ترحيلاً مداراً بموافقة المالك، ويتبع الترحيل بعدها سياسة ترحيل الشركة.",
        )}
      </p>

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
          label={label("Asset enacted rate %", "معدل الأصل المقرر %")}
          value={assetRate}
          onChange={setAssetRate}
        />
        {originSelect(label("Asset origin", "مصدر الأصل"), assetOrigin, setAssetOrigin)}
        <Check
          label={label(
            "Asset exempt on initial recognition (IAS 12.15)",
            "الأصل معفى عند الاعتراف الأولي (IAS 12.15)",
          )}
          checked={assetExempt}
          onChange={setAssetExempt}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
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
          label={label("Liability enacted rate %", "معدل الالتزام المقرر %")}
          value={liabilityRate}
          onChange={setLiabilityRate}
        />
        {originSelect(
          label("Liability origin", "مصدر الالتزام"),
          liabilityOrigin,
          setLiabilityOrigin,
        )}
        <Check
          label={label(
            "Liability exempt on initial recognition (IAS 12.24)",
            "الالتزام معفى عند الاعتراف الأولي (IAS 12.24)",
          )}
          checked={liabilityExempt}
          onChange={setLiabilityExempt}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label={label("Unused tax losses", "الخسائر الضريبية غير المستخدمة")}
          value={unusedLosses}
          onChange={setUnusedLosses}
        />
        <Field
          label={label("Unused tax credits", "الائتمانات الضريبية غير المستخدمة")}
          value={unusedCredits}
          onChange={setUnusedCredits}
        />
        <Field
          label={label("Loss/credit rate %", "معدل الخسائر والائتمانات %")}
          value={lossRate}
          onChange={setLossRate}
        />
        <Field
          label={label(
            "Probable future taxable profit (empty = no cap)",
            "الربح الخاضع للضريبة المحتمل مستقبلاً (فارغ = بلا سقف)",
          )}
          value={probableProfit}
          onChange={setProbableProfit}
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Check
          label={label(
            "Legally enforceable offset right (IAS 12.74)",
            "حق مقاصة قابل للإنفاذ قانوناً (IAS 12.74)",
          )}
          checked={offsetRight}
          onChange={setOffsetRight}
        />
        <Check
          label={label("Same taxation authority", "جهة الضريبة نفسها")}
          checked={offsetAuthority}
          onChange={setOffsetAuthority}
        />
        <Check
          label={label("Same taxable entity", "الكيان الخاضع للضريبة نفسه")}
          checked={offsetEntity}
          onChange={setOffsetEntity}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label={label("Deferred tax asset account", "حساب الأصل الضريبي المؤجل")}
          value={dtaAccount}
          onChange={setDtaAccount}
          type="text"
        />
        <Field
          label={label("Deferred tax liability account", "حساب الالتزام الضريبي المؤجل")}
          value={dtlAccount}
          onChange={setDtlAccount}
          type="text"
        />
        <Field
          label={label("Tax expense account", "حساب مصروف الضريبة")}
          value={taxExpenseAccount}
          onChange={setTaxExpenseAccount}
          type="text"
        />
        <Field
          label={label("OCI account", "حساب الدخل الشامل الآخر")}
          value={ociAccount}
          onChange={setOciAccount}
          type="text"
        />
        <Field
          label={label("Equity account", "حساب حقوق الملكية")}
          value={equityAccount}
          onChange={setEquityAccount}
          type="text"
        />
      </div>

      {result.error || !v ? (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      ) : (
        <>
          <Result title={label("Temporary differences", "الفروق المؤقتة")}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-3 py-2 text-start">{label("Item", "البند")}</th>
                    <th className="px-3 py-2 text-start">
                      {label("Classification", "التصنيف")}
                    </th>
                    <th className="px-3 py-2 text-start">{label("Difference", "الفرق")}</th>
                    <th className="px-3 py-2 text-start">{label("Recognised", "المعترف به")}</th>
                    <th className="px-3 py-2 text-start">
                      {label("Unrecognised (cap)", "غير المعترف به (السقف)")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {v.items.map((item) => (
                    <tr key={item.id} className="border-t">
                      <td className="px-3 py-2">{itemName(item.id)}</td>
                      <td className="px-3 py-2">{classificationName(item.classification)}</td>
                      <td className="px-3 py-2" dir="ltr">
                        {fmt(item.differenceMinor)}
                      </td>
                      <td className="px-3 py-2" dir="ltr">
                        {fmt(item.recognisedMinor)}
                      </td>
                      <td className="px-3 py-2" dir="ltr">
                        {fmt(item.unrecognisedMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Result>
          <div className="grid gap-3 sm:grid-cols-3">
            <Result title={label("Gross deferred tax asset", "الأصل الضريبي المؤجل الإجمالي")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(v.grossDeferredTaxAssetMinor)}
              </p>
            </Result>
            <Result
              title={label("Gross deferred tax liability", "الالتزام الضريبي المؤجل الإجمالي")}
            >
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(v.grossDeferredTaxLiabilityMinor)}
              </p>
            </Result>
            <Result title={label("Unrecognised DTA (cap)", "الأصل غير المعترف به (السقف)")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(v.unrecognisedDeferredTaxAssetMinor)}
              </p>
            </Result>
            <Result title={label("Presented DTA", "الأصل الضريبي المؤجل المعروض")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(v.presentedDeferredTaxAssetMinor)}
              </p>
            </Result>
            <Result title={label("Presented DTL", "الالتزام الضريبي المؤجل المعروض")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(v.presentedDeferredTaxLiabilityMinor)}
              </p>
            </Result>
            <Result title={label("Offsetting (IAS 12.74)", "المقاصة (IAS 12.74)")}>
              <p className="text-lg font-semibold">
                {v.offsetApplied
                  ? label("Offset applied: Yes", "المقاصة مطبقة: نعم")
                  : label("Offset applied: No", "المقاصة مطبقة: لا")}
              </p>
              <p className="text-xs text-muted-foreground">
                {label("Exempt difference", "الفرق المعفى")}:{" "}
                <span dir="ltr">{fmt(v.exemptDifferenceMinor)}</span>
              </p>
            </Result>
          </div>
          <Result title={label("Movement by origin (IAS 12.58)", "الحركة حسب المصدر (IAS 12.58)")}>
            <ul className="grid gap-1 text-sm">
              {originOptions.map((o) => (
                <li key={o.id}>
                  {label(o.en, o.ar)}: <span dir="ltr">{fmt(v.movementByOriginMinor[o.id])}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              {label(
                "Positive = net deferred tax asset increase.",
                "الموجب يعني زيادة صافي الأصل الضريبي المؤجل.",
              )}
            </p>
          </Result>
          <Result title={label("Journal proposal (balanced)", "اقتراح القيد (متوازن)")}>
            {v.journalProposal.length === 0 ? (
              <p className="text-sm">{label("No movement.", "لا حركة.")}</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {v.journalProposal.map((l, i) => (
                  <li key={i} dir="ltr">
                    {l.debitMinor > 0
                      ? `Dr ${l.accountCode} ${fmt(l.debitMinor)}`
                      : `Cr ${l.accountCode} ${fmt(l.creditMinor)}`}
                  </li>
                ))}
              </ul>
            )}
          </Result>
        </>
      )}
    </section>
  );
}
