import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { purchaseReturn, salesReturn, type ReturnResult } from "@/lib/bmk/returns";

/**
 * Returns / credit-debit note workspace (RTM OPS-003).
 *
 * Calculation and balanced journal proposal only, on top of the pure core
 * in src/lib/bmk/returns.ts: prices, tax rates and unit costs are taken
 * from the original document lines entered here, and the core fails closed
 * on over-return, unknown/duplicate lines and note-id reuse. Nothing is
 * saved, posted or stock-moved from this screen; persistence, RPCs and the
 * governed posting path await an owner-approved managed migration, and
 * posting then follows the company posting policy. OPS-003 is not
 * accepted; RTM stays 0/106, Blueprint stays review_candidate.
 */

type Label = (en: string, ar: string) => string;
type Kind = "sales" | "purchase";
type Condition = "restock" | "scrap";

type Row = {
  id: string;
  quantity: string;
  unitPrice: string;
  taxPercent: string;
  unitCost: string;
  returnQuantity: string;
  priorReturned: string;
  condition: Condition;
};

const fmt = (minor: number) =>
  (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Exact major -> minor conversion; more than 2 decimals fails closed. */
function toMinor(major: string, field: string): number {
  const value = major.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) {
    throw new Error(`${field} must be a non-negative amount with at most 2 decimals`);
  }
  const [whole = "0", fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** Tax percent (at most 2 decimals) -> exact basis points for the core. */
function toBasisPoints(percent: string, field: string): number {
  const value = percent.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) {
    throw new Error(`${field} must be a tax percent with at most 2 decimals`);
  }
  const [whole = "0", fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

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

const SALES_ACCOUNTS = [
  ["salesReturns", "Sales returns account", "حساب مردودات المبيعات", "4100"],
  ["taxPayable", "Output tax payable account", "حساب ضريبة المخرجات المستحقة", "2700"],
  ["receivable", "Receivable account", "حساب الذمم المدينة", "1200"],
  ["inventory", "Inventory account", "حساب المخزون", "1300"],
  ["costOfSales", "Cost of sales account", "حساب تكلفة المبيعات", "5100"],
  ["scrapLoss", "Scrap loss account", "حساب خسارة الإتلاف", "5900"],
] as const;

const PURCHASE_ACCOUNTS = [
  ["payable", "Payable account", "حساب الذمم الدائنة", "2100"],
  ["purchaseReturns", "Purchase returns account", "حساب مردودات المشتريات", "5200"],
  [
    "taxReceivable",
    "Input tax receivable account",
    "حساب ضريبة المدخلات القابلة للاسترداد",
    "1400",
  ],
  ["inventoryAdjustment", "Inventory adjustment account", "حساب تسوية المخزون", "5300"],
  ["inventory", "Inventory account", "حساب المخزون", "1300"],
] as const;

export function ReturnsWorkspace({ companyId, arabic }: { companyId: string; arabic: boolean }) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [kind, setKind] = useState<Kind>("sales");
  const [noteId, setNoteId] = useState("CN-1");
  const [originalDocumentId, setOriginalDocumentId] = useState("INV-1");
  // Acceptance example from the core tests: net 400, tax 45, gross 445,
  // restock cost 180, scrap cost 60.
  const [rows, setRows] = useState<Row[]>([
    {
      id: "L1",
      quantity: "10",
      unitPrice: "100",
      taxPercent: "15",
      unitCost: "60",
      returnQuantity: "3",
      priorReturned: "0",
      condition: "restock",
    },
    {
      id: "L2",
      quantity: "5",
      unitPrice: "20",
      taxPercent: "0",
      unitCost: "12",
      returnQuantity: "5",
      priorReturned: "0",
      condition: "scrap",
    },
  ]);
  const [accounts, setAccounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      [...SALES_ACCOUNTS, ...PURCHASE_ACCOUNTS].map(([key, , , code]) => [key, code]),
    ),
  );

  const updateRow = (index: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));

  const result = useMemo((): { value: ReturnResult | null; error: string | null } => {
    try {
      const originalLines = rows.map((r) => ({
        id: r.id.trim(),
        quantity: Number(r.quantity),
        unitPriceMinor: toMinor(r.unitPrice, `unit price of ${r.id || "line"}`),
        taxBasisPoints: toBasisPoints(r.taxPercent, `tax percent of ${r.id || "line"}`),
        unitCostMinor: toMinor(r.unitCost, `unit cost of ${r.id || "line"}`),
      }));
      const returnLines = rows.map((r) => ({
        originalLineId: r.id.trim(),
        quantity: Number(r.returnQuantity),
        priorReturnedQuantity: Number(r.priorReturned),
        // Purchase returns go back to the supplier; the core refuses scrap
        // there, so the screen never offers it for that kind.
        condition: kind === "purchase" ? ("restock" as const) : r.condition,
      }));
      const base = {
        noteId: noteId.trim(),
        originalDocumentId: originalDocumentId.trim(),
        originalLines,
        returnLines,
        dimensions: { companyId },
      };
      const value =
        kind === "sales"
          ? salesReturn({
              ...base,
              accounts: {
                salesReturns: accounts["salesReturns"] ?? "",
                taxPayable: accounts["taxPayable"] ?? "",
                receivable: accounts["receivable"] ?? "",
                inventory: accounts["inventory"] ?? "",
                costOfSales: accounts["costOfSales"] ?? "",
                scrapLoss: accounts["scrapLoss"] ?? "",
              },
            })
          : purchaseReturn({
              ...base,
              accounts: {
                payable: accounts["payable"] ?? "",
                purchaseReturns: accounts["purchaseReturns"] ?? "",
                taxReceivable: accounts["taxReceivable"] ?? "",
                inventoryAdjustment: accounts["inventoryAdjustment"] ?? "",
                inventory: accounts["inventory"] ?? "",
              },
            });
      return { value, error: null };
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [kind, noteId, originalDocumentId, rows, accounts, companyId]);

  const tabs: { id: Kind; en: string; ar: string }[] = [
    { id: "sales", en: "Sales return (credit note)", ar: "مردودات مبيعات (إشعار دائن)" },
    { id: "purchase", en: "Purchase return (debit note)", ar: "مردودات مشتريات (إشعار مدين)" },
  ];
  const accountFields = kind === "sales" ? SALES_ACCOUNTS : PURCHASE_ACCOUNTS;

  return (
    <section className="grid gap-4" aria-labelledby="returns">
      <h2 id="returns" className="text-xl font-semibold">
        {label("Returns & credit/debit notes", "المرتجعات وإشعارات الخصم والإضافة")}
      </h2>
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        {label(
          "Calculation and journal proposal only: nothing is saved, posted or stock-moved from this screen. Prices, tax rates and unit costs come from the original document lines, and cumulative returns can never exceed the original quantity. Persistence and posting await an owner-approved managed migration and then follow the company posting policy.",
          "حساب واقتراح قيد فقط: لا يُحفظ ولا يُرحَّل ولا تُحرَّك أي كمية مخزون من هذه الشاشة. الأسعار ونسب الضريبة وتكاليف الوحدة مأخوذة من سطور المستند الأصلي، ولا يمكن أن تتجاوز المرتجعات التراكمية الكمية الأصلية. الحفظ والترحيل ينتظران ترحيلاً مداراً بموافقة المالك ثم يتبعان سياسة ترحيل الشركة.",
        )}
      </p>
      <div role="tablist" className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <Button
            key={t.id}
            role="tab"
            aria-selected={kind === t.id}
            size="sm"
            variant={kind === t.id ? "default" : "outline"}
            onClick={() => setKind(t.id)}
          >
            {label(t.en, t.ar)}
          </Button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={label("Note number", "رقم الإشعار")}
          value={noteId}
          onChange={setNoteId}
          type="text"
        />
        <Field
          label={label("Original document number", "رقم المستند الأصلي")}
          value={originalDocumentId}
          onChange={setOriginalDocumentId}
          type="text"
        />
      </div>

      <div className="grid gap-3">
        {rows.map((row, i) => (
          <fieldset key={i} className="grid gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-semibold">
              {label(`Original line ${i + 1}`, `سطر المستند الأصلي ${i + 1}`)}
            </legend>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field
                label={label("Line id", "معرّف السطر")}
                value={row.id}
                onChange={(v) => updateRow(i, { id: v })}
                type="text"
              />
              <Field
                label={label("Original quantity", "الكمية الأصلية")}
                value={row.quantity}
                onChange={(v) => updateRow(i, { quantity: v })}
              />
              <Field
                label={label("Original unit price", "سعر الوحدة الأصلي")}
                value={row.unitPrice}
                onChange={(v) => updateRow(i, { unitPrice: v })}
              />
              <Field
                label={label("Original tax %", "نسبة الضريبة الأصلية %")}
                value={row.taxPercent}
                onChange={(v) => updateRow(i, { taxPercent: v })}
              />
              <Field
                label={label("Original unit cost", "تكلفة الوحدة الأصلية")}
                value={row.unitCost}
                onChange={(v) => updateRow(i, { unitCost: v })}
              />
              <Field
                label={label("Return quantity", "كمية المرتجع")}
                value={row.returnQuantity}
                onChange={(v) => updateRow(i, { returnQuantity: v })}
              />
              <Field
                label={label("Previously returned", "المرتجع سابقاً")}
                value={row.priorReturned}
                onChange={(v) => updateRow(i, { priorReturned: v })}
              />
              <label className="grid gap-1 text-sm">
                <span>{label("Condition", "حالة البضاعة")}</span>
                <select
                  className="rounded-md border bg-background p-2"
                  value={kind === "purchase" ? "restock" : row.condition}
                  disabled={kind === "purchase"}
                  onChange={(e) => updateRow(i, { condition: e.target.value as Condition })}
                >
                  <option value="restock">
                    {kind === "purchase"
                      ? label("Back to supplier", "تُعاد إلى المورد")
                      : label("Restock to inventory", "تُعاد إلى المخزون")}
                  </option>
                  {kind === "sales" && (
                    <option value="scrap">{label("Scrap as loss", "تُتلف كخسارة")}</option>
                  )}
                </select>
              </label>
            </div>
            <div>
              <Button
                size="sm"
                variant="outline"
                disabled={rows.length === 1}
                onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
              >
                {label("Remove line", "حذف السطر")}
              </Button>
            </div>
          </fieldset>
        ))}
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                {
                  id: `L${prev.length + 1}`,
                  quantity: "1",
                  unitPrice: "0",
                  taxPercent: "0",
                  unitCost: "0",
                  returnQuantity: "1",
                  priorReturned: "0",
                  condition: "restock",
                },
              ])
            }
          >
            {label("Add original line", "إضافة سطر من المستند الأصلي")}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {accountFields.map(([key, en, ar]) => (
          <Field
            key={key}
            label={label(en, ar)}
            value={accounts[key] ?? ""}
            onChange={(v) => setAccounts((prev) => ({ ...prev, [key]: v }))}
            type="text"
          />
        ))}
      </div>

      {result.error || !result.value ? (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Result title={label("Net (before tax)", "الصافي (قبل الضريبة)")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.netMinor)}
              </p>
            </Result>
            <Result title={label("Tax reversed", "الضريبة المعكوسة")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.taxMinor)}
              </p>
            </Result>
            <Result title={label("Gross note amount", "إجمالي مبلغ الإشعار")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.grossMinor)}
              </p>
            </Result>
            <Result
              title={
                kind === "sales"
                  ? label("Restock cost", "تكلفة المعاد إلى المخزون")
                  : label("Inventory out at original cost", "الخارج من المخزون بالتكلفة الأصلية")
              }
            >
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.restockCostMinor)}
              </p>
            </Result>
            {kind === "sales" && (
              <Result title={label("Scrap cost (loss)", "تكلفة المُتلف (خسارة)")}>
                <p dir="ltr" className="text-lg font-semibold">
                  {fmt(result.value.scrapCostMinor)}
                </p>
              </Result>
            )}
          </div>
          <Result title={label("Line detail", "تفاصيل السطور")}>
            <ul className="grid gap-1 text-sm">
              {result.value.lines.map((l) => (
                <li key={l.originalLineId} dir="ltr">
                  {`${l.originalLineId} x${l.quantity} net ${fmt(l.netMinor)} tax ${fmt(l.taxMinor)} gross ${fmt(l.grossMinor)} cost ${fmt(l.costMinor)} ${l.condition}`}
                </li>
              ))}
            </ul>
          </Result>
          <Result title={label("Balanced journal proposal", "اقتراح القيد المتوازن")}>
            <ul className="grid gap-1 text-sm">
              {result.value.journalProposal.map((l, i) => (
                <li key={i} dir="ltr">
                  {l.debitMinor > 0
                    ? `Dr ${l.accountCode} ${fmt(l.debitMinor)}`
                    : `Cr ${l.accountCode} ${fmt(l.creditMinor)}`}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              {label(
                "Proposal only: this journal is not posted and no stock movement is created.",
                "اقتراح فقط: لا يُرحَّل هذا القيد ولا تُنشأ أي حركة مخزون.",
              )}
            </p>
          </Result>
        </>
      )}
    </section>
  );
}
