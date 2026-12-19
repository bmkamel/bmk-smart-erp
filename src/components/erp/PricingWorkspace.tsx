import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { priceQuote, type QuoteResult } from "@/lib/bmk/pricing";

/**
 * Price lists & discount approvals workspace (RTM OPS-008).
 *
 * Calculation only, on top of the pure core in src/lib/bmk/pricing.ts: an
 * approved, effective-dated price-list version prices each quote line
 * (quantity breaks, hard discount cap, manager/director approval above
 * the thresholds, one currency with no invented exchange rate). Nothing
 * is saved and no quote is converted to an order from this screen;
 * persistence, RPCs and quote-to-order conversion await an owner-approved
 * managed migration. OPS-008 is not accepted; RTM stays 0/106, Blueprint
 * stays review_candidate.
 */

type Label = (en: string, ar: string) => string;

type BreakRow = { itemId: string; minQuantity: string; unitPrice: string; maxDiscount: string };
type QuoteRow = { itemId: string; quantity: string; discount: string; taxPercent: string };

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

/** Percent (at most 2 decimals) -> exact basis points for the core. */
function toBasisPoints(percent: string, field: string): number {
  const value = percent.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(value)) {
    throw new Error(`${field} must be a percent with at most 2 decimals`);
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

export function PricingWorkspace({ companyId, arabic }: { companyId: string; arabic: boolean }) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  void companyId; // calculation only; company scope arrives with persistence
  const [date, setDate] = useState("2026-12-19");
  const [currency, setCurrency] = useState("SAR");
  const [effectiveFrom, setEffectiveFrom] = useState("2026-01-01");
  const [effectiveTo, setEffectiveTo] = useState("2027-01-01");
  const [autoMax, setAutoMax] = useState("5");
  const [managerMax, setManagerMax] = useState("15");
  // Acceptance example from the core tests: list 1000, discount 90,
  // net 910, tax 121.50, gross 1031.50, manager approval.
  const [breaks, setBreaks] = useState<BreakRow[]>([
    { itemId: "ITEM-1", minQuantity: "1", unitPrice: "100", maxDiscount: "20" },
    { itemId: "ITEM-1", minQuantity: "10", unitPrice: "90", maxDiscount: "25" },
    { itemId: "ITEM-2", minQuantity: "1", unitPrice: "20", maxDiscount: "10" },
  ]);
  const [quoteRows, setQuoteRows] = useState<QuoteRow[]>([
    { itemId: "ITEM-1", quantity: "10", discount: "10", taxPercent: "15" },
    { itemId: "ITEM-2", quantity: "5", discount: "0", taxPercent: "0" },
  ]);

  const result = useMemo((): { value: QuoteResult | null; error: string | null } => {
    try {
      const value = priceQuote({
        versions: [
          {
            id: "PL-2026",
            version: 2,
            status: "approved",
            currency: currency.trim().toUpperCase(),
            effectiveFrom,
            effectiveTo: effectiveTo || undefined,
            breaks: breaks.map((b) => ({
              itemId: b.itemId.trim(),
              minQuantity: Number(b.minQuantity),
              unitPriceMinor: toMinor(b.unitPrice, `unit price of ${b.itemId || "item"}`),
              maxDiscountBasisPoints: toBasisPoints(
                b.maxDiscount,
                `max discount of ${b.itemId || "item"}`,
              ),
            })),
          },
        ],
        date,
        currency: currency.trim().toUpperCase(),
        lines: quoteRows.map((r) => ({
          itemId: r.itemId.trim(),
          quantity: Number(r.quantity),
          discountBasisPoints: toBasisPoints(r.discount, `discount of ${r.itemId || "item"}`),
          taxBasisPoints: toBasisPoints(r.taxPercent, `tax percent of ${r.itemId || "item"}`),
        })),
        approvalPolicy: {
          autoApproveMaxDiscountBasisPoints: toBasisPoints(autoMax, "auto-approval threshold"),
          managerMaxDiscountBasisPoints: toBasisPoints(managerMax, "manager threshold"),
        },
      });
      return { value, error: null };
    } catch (e) {
      return { value: null, error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [date, currency, effectiveFrom, effectiveTo, autoMax, managerMax, breaks, quoteRows]);

  const approvalText = (level: QuoteResult["approval"]) =>
    level === "none"
      ? label("No approval required", "لا يلزم اعتماد")
      : level === "manager"
        ? label("Manager approval required", "يلزم اعتماد المدير")
        : label("Director approval required", "يلزم اعتماد المدير العام");

  return (
    <section className="grid gap-4" aria-labelledby="pricing">
      <h2 id="pricing" className="text-xl font-semibold">
        {label("Price lists & discount approvals", "قوائم الأسعار واعتماد الخصومات")}
      </h2>
      <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        {label(
          "Calculation only: nothing is saved and no quote is converted to an order from this screen. Only the approved price-list version effective on the quote date prices each line, a discount above the price-list cap is refused, and no exchange rate is invented. Persistence and quote-to-order conversion await an owner-approved managed migration.",
          "حساب فقط: لا يُحفظ شيء ولا يُحوَّل أي عرض سعر إلى أمر بيع من هذه الشاشة. إصدار قائمة الأسعار المعتمد والساري في تاريخ العرض وحده يُسعِّر كل سطر، والخصم فوق سقف القائمة مرفوض، ولا يُخترع أي سعر صرف. الحفظ وتحويل العرض إلى أمر ينتظران ترحيلاً مداراً بموافقة المالك.",
        )}
      </p>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          label={label("Quote date", "تاريخ العرض")}
          value={date}
          onChange={setDate}
          type="date"
        />
        <Field
          label={label("Currency", "العملة")}
          value={currency}
          onChange={setCurrency}
          type="text"
        />
        <Field
          label={label("Price list effective from", "سريان القائمة من")}
          value={effectiveFrom}
          onChange={setEffectiveFrom}
          type="date"
        />
        <Field
          label={label("Effective to (exclusive)", "السريان إلى (غير شامل)")}
          value={effectiveTo}
          onChange={setEffectiveTo}
          type="date"
        />
        <Field
          label={label("Auto-approve discount up to %", "اعتماد تلقائي لخصم حتى %")}
          value={autoMax}
          onChange={setAutoMax}
        />
        <Field
          label={label("Manager approves up to %", "المدير يعتمد حتى %")}
          value={managerMax}
          onChange={setManagerMax}
        />
      </div>

      <div className="grid gap-3">
        {breaks.map((row, i) => (
          <fieldset key={i} className="grid gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-semibold">
              {label(`Price break ${i + 1}`, `شريحة سعر ${i + 1}`)}
            </legend>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field
                label={label("Item", "الصنف")}
                value={row.itemId}
                onChange={(v) =>
                  setBreaks((prev) => prev.map((r, j) => (j === i ? { ...r, itemId: v } : r)))
                }
                type="text"
              />
              <Field
                label={label("From quantity", "من كمية")}
                value={row.minQuantity}
                onChange={(v) =>
                  setBreaks((prev) => prev.map((r, j) => (j === i ? { ...r, minQuantity: v } : r)))
                }
              />
              <Field
                label={label("Unit price", "سعر الوحدة")}
                value={row.unitPrice}
                onChange={(v) =>
                  setBreaks((prev) => prev.map((r, j) => (j === i ? { ...r, unitPrice: v } : r)))
                }
              />
              <Field
                label={label("Max discount % (hard cap)", "أقصى خصم % (سقف صارم)")}
                value={row.maxDiscount}
                onChange={(v) =>
                  setBreaks((prev) => prev.map((r, j) => (j === i ? { ...r, maxDiscount: v } : r)))
                }
              />
            </div>
            <div>
              <Button
                size="sm"
                variant="outline"
                disabled={breaks.length === 1}
                onClick={() => setBreaks((prev) => prev.filter((_, j) => j !== i))}
              >
                {label("Remove price break", "حذف شريحة السعر")}
              </Button>
            </div>
          </fieldset>
        ))}
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setBreaks((prev) => [
                ...prev,
                {
                  itemId: `ITEM-${prev.length + 1}`,
                  minQuantity: "1",
                  unitPrice: "0",
                  maxDiscount: "0",
                },
              ])
            }
          >
            {label("Add price break", "إضافة شريحة سعر")}
          </Button>
        </div>
      </div>

      <div className="grid gap-3">
        {quoteRows.map((row, i) => (
          <fieldset key={i} className="grid gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-semibold">
              {label(`Quote line ${i + 1}`, `سطر عرض السعر ${i + 1}`)}
            </legend>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field
                label={label("Item", "الصنف")}
                value={row.itemId}
                onChange={(v) =>
                  setQuoteRows((prev) => prev.map((r, j) => (j === i ? { ...r, itemId: v } : r)))
                }
                type="text"
              />
              <Field
                label={label("Quantity", "الكمية")}
                value={row.quantity}
                onChange={(v) =>
                  setQuoteRows((prev) => prev.map((r, j) => (j === i ? { ...r, quantity: v } : r)))
                }
              />
              <Field
                label={label("Discount %", "الخصم %")}
                value={row.discount}
                onChange={(v) =>
                  setQuoteRows((prev) => prev.map((r, j) => (j === i ? { ...r, discount: v } : r)))
                }
              />
              <Field
                label={label("Tax %", "الضريبة %")}
                value={row.taxPercent}
                onChange={(v) =>
                  setQuoteRows((prev) =>
                    prev.map((r, j) => (j === i ? { ...r, taxPercent: v } : r)),
                  )
                }
              />
            </div>
            <div>
              <Button
                size="sm"
                variant="outline"
                disabled={quoteRows.length === 1}
                onClick={() => setQuoteRows((prev) => prev.filter((_, j) => j !== i))}
              >
                {label("Remove quote line", "حذف سطر العرض")}
              </Button>
            </div>
          </fieldset>
        ))}
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setQuoteRows((prev) => [
                ...prev,
                {
                  itemId: `ITEM-${prev.length + 1}`,
                  quantity: "1",
                  discount: "0",
                  taxPercent: "0",
                },
              ])
            }
          >
            {label("Add quote line", "إضافة سطر عرض")}
          </Button>
        </div>
      </div>

      {result.error || !result.value ? (
        <p role="alert" className="text-sm text-destructive">
          {result.error}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Result title={label("List total", "إجمالي القائمة")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.listMinor)}
              </p>
            </Result>
            <Result title={label("Discount", "الخصم")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.discountMinor)}
              </p>
            </Result>
            <Result title={label("Net (before tax)", "الصافي (قبل الضريبة)")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.netMinor)}
              </p>
            </Result>
            <Result title={label("Tax", "الضريبة")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.taxMinor)}
              </p>
            </Result>
            <Result title={label("Gross quote amount", "إجمالي مبلغ العرض")}>
              <p dir="ltr" className="text-lg font-semibold">
                {fmt(result.value.grossMinor)}
              </p>
            </Result>
            <Result title={label("Discount approval", "اعتماد الخصم")}>
              <p className="text-lg font-semibold">{approvalText(result.value.approval)}</p>
            </Result>
          </div>
          <Result title={label("Line detail", "تفاصيل السطور")}>
            <ul className="grid gap-1 text-sm">
              {result.value.lines.map((l) => (
                <li key={l.itemId} dir="ltr">
                  {`${l.itemId} x${l.quantity} @ ${fmt(l.unitPriceMinor)} (${l.priceListId} v${l.priceListVersion}, break from ${l.breakMinQuantity}) net ${fmt(l.netMinor)} tax ${fmt(l.taxMinor)} gross ${fmt(l.grossMinor)} approval ${l.approval}`}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              {label(
                "Proposal only: this quote is not saved and no sales order is created.",
                "اقتراح فقط: لا يُحفظ هذا العرض ولا يُنشأ أي أمر بيع.",
              )}
            </p>
          </Result>
        </>
      )}
    </section>
  );
}
