import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  allocateLandedCost,
  assessNrv,
  cogsProposal,
  fifoValuation,
  issueFifo,
  issueWeightedAverage,
  nrvReversal,
  nrvReversalProposal,
  nrvWriteDownProposal,
  receiveFifo,
  receiveWeightedAverage,
} from "@/lib/bmk/inventoryCosting";
import type { JournalLineProposal } from "@/lib/bmk/financialEngines";

/**
 * Screens for the executable IAS 2 inventory costing engine (PR #339 core).
 * The engine is a pure calculation core, so this workspace compares FIFO
 * layers with the moving weighted average, allocates landed cost and
 * measures NRV in the browser, labelling every journal as a proposal only:
 * nothing is saved or posted here. Persistence (tables/RPCs) and posting
 * stay pending an owner-approved Lovable managed migration; posting then
 * goes through the governed path (per-company policy), never from this
 * screen directly. RTM stays 0/106.
 */

type Label = (en: string, ar: string) => string;
type Tab = "costing" | "landed" | "nrv";

const toMinor = (major: string) => Math.round(Number(major || "0") * 100);
const toMilli = (units: string) => Math.round(Number(units || "0") * 1000);
const fmt = (minor: number) =>
  (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtQty = (milli: number) =>
  (milli / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });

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

function Proposal({ title, lines }: { title: string; lines: JournalLineProposal[] | null }) {
  if (!lines) return null;
  return (
    <Result title={title}>
      <ul className="grid gap-1 text-sm">
        {lines.map((l, i) => (
          <li key={i} dir="ltr">
            {l.debitMinor > 0
              ? `Dr ${l.accountCode} ${fmt(l.debitMinor)}`
              : `Cr ${l.accountCode} ${fmt(l.creditMinor)}`}
          </li>
        ))}
      </ul>
    </Result>
  );
}

export function InventoryCostingWorkspace({
  companyId,
  arabic,
}: {
  companyId: string;
  arabic: boolean;
}) {
  const label: Label = (en, ar) => (arabic ? ar : en);
  const [tab, setTab] = useState<Tab>("costing");

  // FIFO vs weighted average inputs (two receipts, one issue).
  const [qty1, setQty1] = useState("100");
  const [unit1, setUnit1] = useState("10");
  const [qty2, setQty2] = useState("50");
  const [unit2, setUnit2] = useState("12");
  const [issueQty, setIssueQty] = useState("120");
  const [cogsAccount, setCogsAccount] = useState("5100");
  const [inventoryAccount, setInventoryAccount] = useState("1200");

  // Landed cost inputs (IAS 2.11 capitalisable, IAS 2.16 expensed).
  const [lineA, setLineA] = useState("60000");
  const [lineB, setLineB] = useState("40000");
  const [freight, setFreight] = useState("5000");
  const [duty, setDuty] = useState("3000");
  const [otherCategory, setOtherCategory] = useState("direct_handling");
  const [otherAmount, setOtherAmount] = useState("0");

  // NRV inputs (IAS 2.9 measurement, IAS 2.33 capped reversal).
  const [nrvQty, setNrvQty] = useState("100");
  const [carrying, setCarrying] = useState("1200");
  const [sellingPrice, setSellingPrice] = useState("11");
  const [completeCost, setCompleteCost] = useState("0.5");
  const [sellCost, setSellCost] = useState("1");
  const [originalCost, setOriginalCost] = useState("1200");
  const [priorWriteDown, setPriorWriteDown] = useState("250");
  const [recoveredNrv, setRecoveredNrv] = useState("1100");
  const [writeDownAccount, setWriteDownAccount] = useState("5150");

  const costing = useMemo(() => {
    try {
      const layer = (id: string, qty: string, unit: string) => ({
        id,
        qtyMilli: toMilli(qty),
        totalCostMinor: Math.round((toMilli(qty) * toMinor(unit)) / 1000),
      });
      const layers = receiveFifo(
        receiveFifo([], layer("L1", qty1, unit1)),
        layer("L2", qty2, unit2),
      );
      const onHand = fifoValuation(layers);
      const fifo = issueFifo(layers, toMilli(issueQty));
      const pool = receiveWeightedAverage(
        receiveWeightedAverage(
          { qtyMilli: 0, totalCostMinor: 0 },
          toMilli(qty1),
          layers[0]!.totalCostMinor,
        ),
        toMilli(qty2),
        layers[1]!.totalCostMinor,
      );
      const average = issueWeightedAverage(pool, toMilli(issueQty));
      return {
        onHand,
        fifo,
        average,
        fifoRemaining: fifoValuation(fifo.remainingLayers),
        proposal:
          fifo.costMinor > 0
            ? cogsProposal(cogsAccount, inventoryAccount, fifo.costMinor, { companyId })
            : null,
        error: null as string | null,
      };
    } catch (e) {
      return {
        onHand: null,
        fifo: null,
        average: null,
        fifoRemaining: null,
        proposal: null,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [qty1, unit1, qty2, unit2, issueQty, cogsAccount, inventoryAccount, companyId]);

  const landed = useMemo(() => {
    try {
      return {
        rows: allocateLandedCost(
          [
            { id: "A", valueMinor: toMinor(lineA) },
            { id: "B", valueMinor: toMinor(lineB) },
          ],
          [
            { category: "freight_in", amountMinor: toMinor(freight) },
            { category: "import_duty", amountMinor: toMinor(duty) },
            { category: otherCategory, amountMinor: toMinor(otherAmount) },
          ],
        ),
        error: null as string | null,
      };
    } catch (e) {
      return { rows: [], error: e instanceof Error ? e.message : "Invalid input" };
    }
  }, [lineA, lineB, freight, duty, otherCategory, otherAmount]);

  const nrv = useMemo(() => {
    try {
      const assessment = assessNrv({
        qtyMilli: toMilli(nrvQty),
        carryingMinor: toMinor(carrying),
        estimatedSellingPricePerUnitMinor: toMinor(sellingPrice),
        costsToCompletePerUnitMinor: toMinor(completeCost),
        costsToSellPerUnitMinor: toMinor(sellCost),
      });
      const reversal = nrvReversal({
        originalCostMinor: toMinor(originalCost),
        carryingMinor: toMinor(originalCost) - toMinor(priorWriteDown),
        priorWriteDownMinor: toMinor(priorWriteDown),
        nrvTotalMinor: toMinor(recoveredNrv),
      });
      return {
        assessment,
        reversal,
        writeDownProposal:
          assessment.writeDownMinor > 0
            ? nrvWriteDownProposal(writeDownAccount, inventoryAccount, assessment.writeDownMinor, {
                companyId,
              })
            : null,
        reversalProposal:
          reversal > 0
            ? nrvReversalProposal(inventoryAccount, writeDownAccount, reversal, { companyId })
            : null,
        error: null as string | null,
      };
    } catch (e) {
      return {
        assessment: null,
        reversal: 0,
        writeDownProposal: null,
        reversalProposal: null,
        error: e instanceof Error ? e.message : "Invalid input",
      };
    }
  }, [
    nrvQty,
    carrying,
    sellingPrice,
    completeCost,
    sellCost,
    originalCost,
    priorWriteDown,
    recoveredNrv,
    writeDownAccount,
    inventoryAccount,
    companyId,
  ]);

  const tabs: { id: Tab; en: string; ar: string }[] = [
    {
      id: "costing",
      en: "FIFO vs weighted average (IAS 2)",
      ar: "الوارد أولاً مقابل المتوسط المرجح (IAS 2)",
    },
    { id: "landed", en: "Landed cost (IAS 2.11)", ar: "التكلفة الواصلة (IAS 2.11)" },
    { id: "nrv", en: "Net realisable value (IAS 2.9)", ar: "صافي القيمة القابلة للتحقق (IAS 2.9)" },
  ];

  return (
    <section className="grid gap-4" aria-labelledby="inventory-costing">
      <h2 id="inventory-costing" className="text-xl font-semibold">
        {label("Inventory costing", "تكلفة المخزون")}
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

      {tab === "costing" && (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Receipt 1 quantity", "كمية الاستلام الأول")}
              value={qty1}
              onChange={setQty1}
            />
            <Field
              label={label("Receipt 1 unit cost", "تكلفة وحدة الاستلام الأول")}
              value={unit1}
              onChange={setUnit1}
            />
            <Field
              label={label("Receipt 2 quantity", "كمية الاستلام الثاني")}
              value={qty2}
              onChange={setQty2}
            />
            <Field
              label={label("Receipt 2 unit cost", "تكلفة وحدة الاستلام الثاني")}
              value={unit2}
              onChange={setUnit2}
            />
            <Field
              label={label("Issue quantity", "كمية الصرف")}
              value={issueQty}
              onChange={setIssueQty}
            />
            <Field
              label={label("Cost of sales account", "حساب تكلفة المبيعات")}
              value={cogsAccount}
              onChange={setCogsAccount}
              type="text"
            />
            <Field
              label={label("Inventory account", "حساب المخزون")}
              value={inventoryAccount}
              onChange={setInventoryAccount}
              type="text"
            />
          </div>
          {costing.error ? (
            <p role="alert" className="text-sm text-destructive">
              {costing.error}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Result title={label("FIFO (IAS 2)", "الوارد أولاً يُصرف أولاً (IAS 2)")}>
                  <ul className="grid gap-1 text-sm">
                    <li dir="ltr">
                      {label("On hand before issue", "الرصيد قبل الصرف")}:{" "}
                      {costing.onHand
                        ? `${fmtQty(costing.onHand.qtyMilli)} / ${fmt(costing.onHand.totalCostMinor)}`
                        : "—"}
                    </li>
                    {costing.fifo?.consumed.map((c) => (
                      <li key={c.layerId} dir="ltr">
                        {c.layerId}: {fmtQty(c.qtyMilli)} → {fmt(c.costMinor)}
                      </li>
                    ))}
                    <li dir="ltr">
                      {label("Issue cost", "تكلفة الصرف")}:{" "}
                      {costing.fifo ? fmt(costing.fifo.costMinor) : "—"}
                    </li>
                    <li dir="ltr">
                      {label("Remaining", "المتبقي")}:{" "}
                      {costing.fifoRemaining
                        ? `${fmtQty(costing.fifoRemaining.qtyMilli)} / ${fmt(costing.fifoRemaining.totalCostMinor)}`
                        : "—"}
                    </li>
                  </ul>
                </Result>
                <Result
                  title={label("Moving weighted average (IAS 2)", "المتوسط المرجح المتحرك (IAS 2)")}
                >
                  <ul className="grid gap-1 text-sm">
                    <li dir="ltr">
                      {label("Issue cost", "تكلفة الصرف")}:{" "}
                      {costing.average ? fmt(costing.average.costMinor) : "—"}
                    </li>
                    <li dir="ltr">
                      {label("Remaining", "المتبقي")}:{" "}
                      {costing.average
                        ? `${fmtQty(costing.average.state.qtyMilli)} / ${fmt(costing.average.state.totalCostMinor)}`
                        : "—"}
                    </li>
                  </ul>
                </Result>
              </div>
              <Proposal
                title={label(
                  "FIFO cost-of-sales journal proposal",
                  "اقتراح قيد تكلفة المبيعات بالوارد أولاً",
                )}
                lines={costing.proposal}
              />
            </>
          )}
        </div>
      )}

      {tab === "landed" && (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Line A value", "قيمة البند أ")}
              value={lineA}
              onChange={setLineA}
            />
            <Field
              label={label("Line B value", "قيمة البند ب")}
              value={lineB}
              onChange={setLineB}
            />
            <Field
              label={label("Freight in", "أجور النقل الواردة")}
              value={freight}
              onChange={setFreight}
            />
            <Field
              label={label("Import duty", "الرسوم الجمركية")}
              value={duty}
              onChange={setDuty}
            />
            <label className="grid gap-1 text-sm">
              <span>{label("Other additional cost category", "فئة التكلفة الإضافية الأخرى")}</span>
              <select
                className="rounded-md border bg-background p-2"
                value={otherCategory}
                onChange={(e) => setOtherCategory(e.target.value)}
              >
                <option value="direct_handling">
                  {label("Direct handling (capitalise)", "مناولة مباشرة (تُرسمل)")}
                </option>
                <option value="non_recoverable_tax">
                  {label("Non-recoverable tax (capitalise)", "ضريبة غير قابلة للاسترداد (تُرسمل)")}
                </option>
                <option value="storage">
                  {label("Storage (IAS 2.16 expense)", "تخزين (مصروف وفق IAS 2.16)")}
                </option>
                <option value="abnormal_waste">
                  {label("Abnormal waste (IAS 2.16 expense)", "هدر غير طبيعي (مصروف وفق IAS 2.16)")}
                </option>
                <option value="selling_cost">
                  {label("Selling cost (IAS 2.16 expense)", "تكلفة بيع (مصروف وفق IAS 2.16)")}
                </option>
              </select>
            </label>
            <Field
              label={label("Other additional cost amount", "مبلغ التكلفة الإضافية الأخرى")}
              value={otherAmount}
              onChange={setOtherAmount}
            />
          </div>
          {landed.error ? (
            <p role="alert" className="text-sm text-destructive">
              {landed.error}
            </p>
          ) : (
            <Result
              title={label("Landed cost allocation by value", "توزيع التكلفة الواصلة بحسب القيمة")}
            >
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="px-3 py-2 text-start">{label("Line", "البند")}</th>
                      <th className="px-3 py-2 text-start">{label("Value", "القيمة")}</th>
                      <th className="px-3 py-2 text-start">
                        {label("Allocated additional", "الموزَّع من التكاليف الإضافية")}
                      </th>
                      <th className="px-3 py-2 text-start">
                        {label("Landed cost", "التكلفة الواصلة")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {landed.rows.map((r) => (
                      <tr key={r.id} className="border-t">
                        <td className="px-3 py-2" dir="ltr">
                          {r.id}
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          {fmt(r.valueMinor)}
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          {fmt(r.allocatedAdditionalMinor)}
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          {fmt(r.landedCostMinor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Result>
          )}
        </div>
      )}

      {tab === "nrv" && (
        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field
              label={label("Quantity on hand", "الكمية المتوافرة")}
              value={nrvQty}
              onChange={setNrvQty}
            />
            <Field
              label={label("Carrying amount (cost)", "القيمة الدفترية (التكلفة)")}
              value={carrying}
              onChange={setCarrying}
            />
            <Field
              label={label("Estimated selling price per unit", "سعر البيع التقديري للوحدة")}
              value={sellingPrice}
              onChange={setSellingPrice}
            />
            <Field
              label={label("Costs to complete per unit", "تكاليف الإتمام للوحدة")}
              value={completeCost}
              onChange={setCompleteCost}
            />
            <Field
              label={label("Costs to sell per unit", "تكاليف البيع للوحدة")}
              value={sellCost}
              onChange={setSellCost}
            />
            <Field
              label={label("Original cost (reversal cap)", "التكلفة الأصلية (سقف العكس)")}
              value={originalCost}
              onChange={setOriginalCost}
            />
            <Field
              label={label("Prior write-down", "التخفيض السابق")}
              value={priorWriteDown}
              onChange={setPriorWriteDown}
            />
            <Field
              label={label("Recovered NRV total", "إجمالي صافي القيمة بعد الاسترداد")}
              value={recoveredNrv}
              onChange={setRecoveredNrv}
            />
            <Field
              label={label("Write-down expense account", "حساب مصروف التخفيض")}
              value={writeDownAccount}
              onChange={setWriteDownAccount}
              type="text"
            />
            <Field
              label={label("Inventory account", "حساب المخزون")}
              value={inventoryAccount}
              onChange={setInventoryAccount}
              type="text"
            />
          </div>
          {nrv.error ? (
            <p role="alert" className="text-sm text-destructive">
              {nrv.error}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Result
                  title={label(
                    "Lower of cost and NRV (IAS 2.9)",
                    "الأقل من التكلفة وصافي القيمة (IAS 2.9)",
                  )}
                >
                  <ul className="grid gap-1 text-sm">
                    <li dir="ltr">
                      {label("NRV per unit", "صافي القيمة للوحدة")}:{" "}
                      {nrv.assessment ? fmt(nrv.assessment.nrvPerUnitMinor) : "—"}
                    </li>
                    <li dir="ltr">
                      {label("NRV total", "إجمالي صافي القيمة")}:{" "}
                      {nrv.assessment ? fmt(nrv.assessment.nrvTotalMinor) : "—"}
                    </li>
                    <li dir="ltr">
                      {label("Carrying after measurement", "القيمة الدفترية بعد القياس")}:{" "}
                      {nrv.assessment ? fmt(nrv.assessment.carryingMinor) : "—"}
                    </li>
                    <li dir="ltr">
                      {label("Write-down", "مبلغ التخفيض")}:{" "}
                      {nrv.assessment ? fmt(nrv.assessment.writeDownMinor) : "—"}
                    </li>
                  </ul>
                </Result>
                <Result title={label("Capped reversal (IAS 2.33)", "عكس التخفيض بسقف (IAS 2.33)")}>
                  <p dir="ltr" className="text-lg font-semibold">
                    {fmt(nrv.reversal)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {label(
                      "Never above the prior write-down or original cost.",
                      "لا يتجاوز التخفيض السابق ولا التكلفة الأصلية.",
                    )}
                  </p>
                </Result>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Proposal
                  title={label("Write-down journal proposal", "اقتراح قيد التخفيض")}
                  lines={nrv.writeDownProposal}
                />
                <Proposal
                  title={label("Reversal journal proposal", "اقتراح قيد عكس التخفيض")}
                  lines={nrv.reversalProposal}
                />
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
