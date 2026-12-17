import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { callRpc, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import type { RpcName } from "@/lib/bmk/contract";
import { genericActionPlan } from "@/lib/bmk/genericFinanceControl";
import { displayDecimal, decimalText } from "@/lib/bmk/decimalText";
import { decimalTextSubtract } from "@/lib/bmk/financialWorkspace";
import {
  purchaseOrderInputLines,
  receiptInputLines,
  vendorInvoiceInputLines,
  type InvoiceInput,
  type ReceiptInput,
} from "@/lib/bmk/procurementWorkspace";

const enabled = import.meta.env["VITE_BMK_COMMERCIAL_QUANTITY_GUARDS_0054_APPLIED"] === "true";

const procurementSchema = z.object({
  purchase_orders: z.array(
    z.object({
      id: z.string(),
      po_number: z.string(),
      display_code: z.string().nullable().optional(),
      supplier_id: z.string(),
      order_date: z.string(),
      status: z.enum(["DRAFT", "APPROVED", "RECEIVED", "INVOICED", "CLOSED", "CANCELLED"]),
      subtotal: z.string(),
      tax_amount: z.string(),
      total: z.string(),
      lines: z.array(
        z.object({
          id: z.string(),
          line_no: z.number(),
          item_id: z.string().nullable(),
          description: z.string().nullable(),
          quantity: z.string(),
          unit_price: z.string(),
          received_qty: z.string(),
          invoiced_qty: z.string(),
        }),
      ),
    }),
  ),
  suppliers: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
  items: z.array(
    z.object({ id: z.string(), sku: z.string(), name: z.string(), tracked: z.boolean() }),
  ),
  warehouses: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
  accounts: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
});

type Data = z.infer<typeof procurementSchema>;
type DraftLine = {
  item_id: string;
  description: string;
  quantity: string;
  unit_price: string;
  expense_account_id: string;
};
const emptyLine = (): DraftLine => ({
  item_id: "",
  description: "",
  quantity: "",
  unit_price: "",
  expense_account_id: "",
});
const dateToday = () => new Date().toISOString().slice(0, 10);

type Props = { scope: Scope; token: string; arabic: boolean };
type L = (en: string, ar: string) => string;

export function ProcurementWorkspace({ scope, token, arabic }: Props) {
  const label: L = (en, ar) => (arabic ? ar : en);
  const { tenant_id, company_id, branch_id } = scope;
  const [dataState, setDataState] = useState<{ scopeKey: string; data: Data } | null>(null);
  const scopeKey = JSON.stringify([tenant_id, company_id, branch_id, token]);
  const data = dataState?.scopeKey === scopeKey ? dataState.data : null;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const requestLock = useRef(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [header, setHeader] = useState({
    supplier: "",
    po_number: "",
    order_date: dateToday(),
    notes: "",
  });
  const [draftLines, setDraftLines] = useState<DraftLine[]>([emptyLine()]);
  const activeScopeKey = useRef(scopeKey);
  activeScopeKey.current = scopeKey;
  const plan = genericActionPlan(
    ["bmk_approve_po", "bmk_receive_po", "bmk_invoice_po"],
    "procurement",
    { commercialQuantityMigrationVerified: enabled },
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);
    callRpc<unknown>(
      "bmk_procurement_workspace",
      scopedArgs("bmk_procurement_workspace", { tenant_id, company_id, branch_id }),
      token,
      controller.signal,
    )
      .then((value) => {
        const parsed = procurementSchema.parse(value);
        if (!controller.signal.aborted) {
          setDataState({
            scopeKey: JSON.stringify([tenant_id, company_id, branch_id, token]),
            data: parsed,
          });
          setSelectedId((current) => current || parsed.purchase_orders[0]?.id || "");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, revision]);

  useEffect(() => {
    setSelectedId("");
    setHeader({ supplier: "", po_number: "", order_date: dateToday(), notes: "" });
    setDraftLines([emptyLine()]);
    setNotice(null);
  }, [tenant_id, company_id, branch_id, token]);

  const order = data?.purchase_orders.find((row) => row.id === selectedId);
  const trackedItems = useMemo(
    () => new Set((data?.items ?? []).filter((item) => item.tracked).map((item) => item.id)),
    [data?.items],
  );
  const run = async (name: RpcName, args: Record<string, unknown>) => {
    if (requestLock.current) return;
    const operationScopeKey = scopeKey;
    requestLock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result = await callRpc<unknown>(name, scopedArgs(name, scope, args), token);
      if (activeScopeKey.current !== operationScopeKey) return;
      if (name === "bmk_save_po" && typeof result === "string") setSelectedId(result);
      setNotice({
        ok: true,
        text: label(
          "Saved. The procurement workspace is refreshed.",
          "تم الحفظ وتحديث مساحة المشتريات.",
        ),
      });
      setRevision((value) => value + 1);
    } catch (error) {
      if (activeScopeKey.current !== operationScopeKey) return;
      setNotice({
        ok: false,
        text:
          error instanceof RpcError && error.denied
            ? label("Access denied for this company.", "لا تتوفر صلاحية لهذا الإجراء في الشركة.")
            : label(
                "The server rejected the request. Check the values and order status.",
                "رفض الخادم الطلب. تحقق من القيم وحالة الأمر.",
              ),
      });
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  };

  const updateLine = (index: number, field: keyof DraftLine, value: string) => {
    setDraftLines((current) =>
      current.map((line, i) => (i === index ? { ...line, [field]: value } : line)),
    );
  };

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const supplier = header.supplier;
      const number = header.po_number.trim();
      if (!supplier || !number || !header.order_date)
        throw new Error("Supplier, PO number and date are required");
      const lines = purchaseOrderInputLines(
        draftLines.map((line) => ({
          item_id: line.item_id || null,
          description: line.description,
          quantity: line.quantity,
          unit_price: line.unit_price,
          expense_account_id: line.expense_account_id || null,
        })),
      );
      void run("bmk_save_po", {
        p_id: null,
        p_supplier: supplier,
        p_po_number: number,
        p_order_date: header.order_date,
        p_currency: "",
        p_notes: header.notes.trim(),
        p_lines: lines,
      });
    } catch (error) {
      setNotice({
        ok: false,
        text: label(
          error instanceof Error ? error.message : "Invalid order",
          "بيانات أمر الشراء غير مكتملة أو غير صالحة.",
        ),
      });
    }
  }

  function approve() {
    if (order) void run("bmk_approve_po", { p_po: order.id });
  }

  function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order || !data) return;
    const form = new FormData(event.currentTarget);
    try {
      const values: Record<string, ReceiptInput> = {};
      for (const line of order.lines) {
        values[line.id] = {
          quantity: String(form.get(`receipt-quantity-${line.id}`) ?? ""),
          warehouse_id: String(form.get(`receipt-warehouse-${line.id}`) ?? ""),
        };
      }
      const lines = receiptInputLines(order.lines, values, trackedItems);
      void run("bmk_receive_po", {
        p_po: order.id,
        p_receipt_date: String(form.get("receipt-date") ?? ""),
        p_grni_account: String(form.get("receipt-grni") ?? "") || null,
        p_lines: lines,
      });
    } catch (error) {
      setNotice({
        ok: false,
        text: label(
          error instanceof Error ? error.message : "Invalid receipt",
          "بيانات الاستلام غير مكتملة أو غير صالحة.",
        ),
      });
    }
  }

  function invoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order) return;
    const form = new FormData(event.currentTarget);
    try {
      const values: Record<string, InvoiceInput> = {};
      for (const line of order.lines) {
        values[line.id] = {
          quantity: String(form.get(`invoice-quantity-${line.id}`) ?? ""),
          amount: String(form.get(`invoice-amount-${line.id}`) ?? ""),
        };
      }
      const lines = vendorInvoiceInputLines(order.lines, values);
      const invoiceNumber = String(form.get("invoice-number") ?? "").trim();
      const invoiceDate = String(form.get("invoice-date") ?? "");
      if (!invoiceNumber || !invoiceDate) throw new Error("Invoice number and date are required");
      const taxAmount = decimalText(String(form.get("invoice-tax-amount") ?? "0"), "nonnegative");
      void run("bmk_invoice_po", {
        p_po: order.id,
        p_invoice_number: invoiceNumber,
        p_invoice_date: invoiceDate,
        p_tax_account: String(form.get("invoice-tax-account") ?? "") || null,
        p_tax_amount: taxAmount,
        p_grni_account: String(form.get("invoice-grni") ?? "") || null,
        p_lines: lines,
      });
    } catch (error) {
      setNotice({
        ok: false,
        text: label(
          error instanceof Error ? error.message : "Invalid invoice",
          "بيانات فاتورة المورد غير مكتملة أو غير صالحة.",
        ),
      });
    }
  }

  const accountOptions = (id: string, title: string) => (
    <label className="grid gap-1 text-sm">
      <span>{title}</span>
      <select name={id} dir="auto" className="rounded-md border bg-background p-2">
        <option value="">{label("Select account", "اختر الحساب")}</option>
        {(data?.accounts ?? []).map((account) => (
          <option key={account.id} value={account.id}>
            {account.code} — {account.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className="grid gap-4" aria-labelledby="procurement-title">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div>
          <h2 id="procurement-title" className="text-xl font-semibold">
            {label("Procurement", "المشتريات")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {label(
              "Purchase order → receipt → supplier invoice",
              "أمر شراء ← استلام ← فاتورة مورد",
            )}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={busy || loading}
          onClick={() => setRevision((value) => value + 1)}
        >
          {label("Refresh", "تحديث")}
        </Button>
      </header>

      {notice && (
        <p role={notice.ok ? "status" : "alert"} className="rounded-lg border p-3 text-sm">
          {notice.text}
        </p>
      )}
      {loadError ? (
        <div role="alert" className="rounded-xl border p-4 text-sm">
          {label(
            "Procurement data could not be loaded. Check company access and retry.",
            "تعذر تحميل بيانات المشتريات. تحقق من صلاحية الشركة وأعد المحاولة.",
          )}
          <Button
            type="button"
            variant="outline"
            className="ms-3"
            onClick={() => setRevision((value) => value + 1)}
          >
            {label("Retry", "إعادة المحاولة")}
          </Button>
        </div>
      ) : loading || !data ? (
        <p role="status" className="rounded-xl border p-4 text-sm">
          {label("Loading procurement data…", "جارٍ تحميل بيانات المشتريات…")}
        </p>
      ) : (
        <>
          <section
            className="grid gap-3 rounded-xl border bg-card p-4"
            aria-labelledby="po-create-title"
          >
            <h3 id="po-create-title" className="font-semibold">
              {label("Create a purchase order draft", "إنشاء مسودة أمر شراء")}
            </h3>
            <form onSubmit={saveDraft} className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 text-sm">
                  <span>{label("Supplier", "المورد")}</span>
                  <select
                    aria-label={label("Supplier", "المورد")}
                    dir="auto"
                    required
                    value={header.supplier}
                    onChange={(event) => setHeader((s) => ({ ...s, supplier: event.target.value }))}
                    className="rounded-md border bg-background p-2"
                  >
                    <option value="">{label("Select supplier", "اختر المورد")}</option>
                    {data.suppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.code} — {supplier.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span>{label("PO number", "رقم أمر الشراء")}</span>
                  <Input
                    aria-label={label("PO number", "رقم أمر الشراء")}
                    dir="ltr"
                    required
                    value={header.po_number}
                    onChange={(event) =>
                      setHeader((s) => ({ ...s, po_number: event.target.value }))
                    }
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  <span>{label("Order date", "تاريخ الأمر")}</span>
                  <Input
                    aria-label={label("Order date", "تاريخ الأمر")}
                    type="date"
                    required
                    value={header.order_date}
                    onChange={(event) =>
                      setHeader((s) => ({ ...s, order_date: event.target.value }))
                    }
                  />
                </label>
              </div>
              <label className="grid gap-1 text-sm">
                <span>{label("Order notes", "ملاحظات الأمر")}</span>
                <textarea
                  aria-label={label("Order notes", "ملاحظات الأمر")}
                  className="min-h-20 rounded-md border bg-background p-2"
                  value={header.notes}
                  onChange={(event) =>
                    setHeader((current) => ({ ...current, notes: event.target.value }))
                  }
                />
              </label>
              <p className="text-xs text-muted-foreground">
                {label(
                  "This workflow uses the company functional currency. Foreign-currency purchasing is not enabled here.",
                  "تستخدم هذه الدورة العملة الوظيفية للشركة. الشراء بعملة أجنبية غير مفعل هنا.",
                )}
              </p>
              <div className="grid gap-3">
                {draftLines.map((line, index) => (
                  <fieldset
                    key={index}
                    className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-5"
                  >
                    <legend className="px-1 text-xs text-muted-foreground">
                      {label("Line", "السطر")} {index + 1}
                    </legend>
                    <label className="grid gap-1 text-sm">
                      <span>{label("Item", "الصنف")}</span>
                      <select
                        aria-label={`${label("Item", "الصنف")} ${index + 1}`}
                        dir="auto"
                        value={line.item_id}
                        onChange={(event) => updateLine(index, "item_id", event.target.value)}
                        className="rounded-md border bg-background p-2"
                      >
                        <option value="">
                          {label("Service or description only", "خدمة أو وصف فقط")}
                        </option>
                        {data.items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.sku} — {item.name}
                            {item.tracked ? ` (${label("tracked", "مخزني")})` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>{label("Description", "الوصف")}</span>
                      <Input
                        aria-label={`${label("Description", "الوصف")} ${index + 1}`}
                        value={line.description}
                        onChange={(event) => updateLine(index, "description", event.target.value)}
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>{label("Quantity", "الكمية")}</span>
                      <Input
                        aria-label={`${label("Quantity", "الكمية")} ${index + 1}`}
                        inputMode="decimal"
                        value={line.quantity}
                        onChange={(event) => updateLine(index, "quantity", event.target.value)}
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>{label("Unit price", "سعر الوحدة")}</span>
                      <Input
                        aria-label={`${label("Unit price", "سعر الوحدة")} ${index + 1}`}
                        inputMode="decimal"
                        value={line.unit_price}
                        onChange={(event) => updateLine(index, "unit_price", event.target.value)}
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      <span>{label("Expense account (services)", "حساب المصروف (للخدمات)")}</span>
                      <select
                        aria-label={`${label("Expense account (services)", "حساب المصروف (للخدمات)")} ${index + 1}`}
                        dir="auto"
                        value={line.expense_account_id}
                        onChange={(event) =>
                          updateLine(index, "expense_account_id", event.target.value)
                        }
                        className="rounded-md border bg-background p-2"
                      >
                        <option value="">{label("Select if needed", "اختر عند الحاجة")}</option>
                        {data.accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.code} — {account.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {draftLines.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="sm:col-span-2 lg:col-span-5 lg:justify-self-end"
                        onClick={() => setDraftLines((all) => all.filter((_, i) => i !== index))}
                      >
                        {label("Remove line", "حذف السطر")}
                      </Button>
                    )}
                  </fieldset>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDraftLines((all) => [...all, emptyLine()])}
                >
                  {label("Add line", "إضافة سطر")}
                </Button>
                <Button type="submit" disabled={busy || !data.suppliers.length}>
                  {busy ? label("Saving…", "جارٍ الحفظ…") : label("Save draft", "حفظ المسودة")}
                </Button>
              </div>
            </form>
          </section>

          <section
            className="grid gap-3 rounded-xl border bg-card p-4"
            aria-labelledby="po-list-title"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id="po-list-title" className="font-semibold">
                {label("Purchase orders", "أوامر الشراء")}
              </h3>
              <span className="text-xs text-muted-foreground">{data.purchase_orders.length}</span>
            </div>
            {data.purchase_orders.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {label("No purchase orders yet.", "لا توجد أوامر شراء بعد.")}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      {[
                        label("PO", "الأمر"),
                        label("Supplier", "المورد"),
                        label("Date", "التاريخ"),
                        label("Status", "الحالة"),
                        label("Total", "الإجمالي"),
                      ].map((title) => (
                        <th key={title} className="px-3 py-2 text-start font-medium">
                          {title}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.purchase_orders.map((row) => (
                      <tr
                        key={row.id}
                        className={`border-t ${row.id === selectedId ? "bg-muted/30" : ""}`}
                      >
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            className="font-medium underline-offset-4 hover:underline"
                            aria-pressed={row.id === selectedId}
                            onClick={() => setSelectedId(row.id)}
                          >
                            <bdi dir="ltr">{row.display_code || row.po_number}</bdi>
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          {data.suppliers.find((supplier) => supplier.id === row.supplier_id)
                            ?.name ?? "—"}
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          {row.order_date}
                        </td>
                        <td className="px-3 py-2">
                          <bdi dir="ltr">{row.status}</bdi>
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          {displayDecimal(row.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {plan.blockedActions.length > 0 && (
            <p role="note" className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
              {label(
                "Approval, receipt and invoicing are disabled until deployment confirms migration 0054 is applied.",
                "الاعتماد والاستلام والفوترة معطلة حتى يؤكد النشر تطبيق الترحيل 0054.",
              )}
            </p>
          )}

          {order && (
            <section
              className="grid gap-4 rounded-xl border bg-card p-4"
              aria-labelledby="po-detail-title"
            >
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 id="po-detail-title" className="font-semibold">
                    <bdi dir="ltr">{order.display_code || order.po_number}</bdi>
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {data.suppliers.find((supplier) => supplier.id === order.supplier_id)?.name ??
                      "—"}{" "}
                    · <bdi dir="ltr">{order.status}</bdi>
                  </p>
                </div>
                <p className="font-semibold" dir="ltr">
                  {displayDecimal(order.total)}
                </p>
              </header>
              <div className="grid gap-2">
                {order.lines.map((line) => {
                  const item = data.items.find((candidate) => candidate.id === line.item_id);
                  return (
                    <div
                      key={line.id}
                      className="grid gap-1 rounded-md border p-3 text-sm sm:grid-cols-5"
                    >
                      <span>
                        {line.description ||
                          item?.name ||
                          item?.sku ||
                          label("Order line", "سطر الأمر")}
                      </span>
                      <span>
                        {label("Ordered", "المطلوب")}: <bdi dir="ltr">{line.quantity}</bdi>
                      </span>
                      <span>
                        {label("Received", "المستلم")}: <bdi dir="ltr">{line.received_qty}</bdi>
                      </span>
                      <span>
                        {label("Invoiced", "المفوتر")}: <bdi dir="ltr">{line.invoiced_qty}</bdi>
                      </span>
                      <span dir="ltr">{displayDecimal(line.unit_price)}</span>
                    </div>
                  );
                })}
              </div>
              {plan.actions.includes("bmk_approve_po") && order.status === "DRAFT" && (
                <Button type="button" disabled={busy} onClick={approve}>
                  {label("Approve purchase order", "اعتماد أمر الشراء")}
                </Button>
              )}

              {plan.actions.includes("bmk_receive_po") &&
                ["APPROVED", "RECEIVED"].includes(order.status) && (
                  <form onSubmit={receive} className="grid gap-3 rounded-lg border p-3">
                    <h4 className="font-medium">
                      {label("Receive against this order", "استلام على هذا الأمر")}
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="grid gap-1 text-sm">
                        <span>{label("Receipt date", "تاريخ الاستلام")}</span>
                        <Input
                          type="date"
                          name="receipt-date"
                          required
                          defaultValue={dateToday()}
                        />
                      </label>
                      {accountOptions(
                        "receipt-grni",
                        label("GRNI account", "حساب البضاعة المستلمة غير المفوترة"),
                      )}
                    </div>
                    {order.lines.map((line) => {
                      const item = data.items.find((candidate) => candidate.id === line.item_id);
                      let remaining = line.quantity;
                      try {
                        remaining = decimalTextSubtract(line.quantity, line.received_qty);
                      } catch {
                        /* Keep the server value visible; the server remains authoritative. */
                      }
                      return (
                        <div
                          key={line.id}
                          className="grid gap-2 rounded-md border p-3 sm:grid-cols-3"
                        >
                          <p className="text-sm">
                            {line.description ||
                              item?.name ||
                              item?.sku ||
                              label("Order line", "سطر الأمر")}
                            <span className="block text-xs text-muted-foreground">
                              {label("Remaining", "المتبقي")}: <bdi dir="ltr">{remaining}</bdi>
                            </span>
                          </p>
                          <label className="grid gap-1 text-sm">
                            <span>{label("Receive quantity", "كمية الاستلام")}</span>
                            <Input name={`receipt-quantity-${line.id}`} inputMode="decimal" />
                          </label>
                          {item?.tracked ? (
                            <label className="grid gap-1 text-sm">
                              <span>{label("Warehouse", "المستودع")}</span>
                              <select
                                name={`receipt-warehouse-${line.id}`}
                                dir="auto"
                                className="rounded-md border bg-background p-2"
                              >
                                <option value="">
                                  {label("Select warehouse", "اختر المستودع")}
                                </option>
                                {data.warehouses.map((warehouse) => (
                                  <option key={warehouse.id} value={warehouse.id}>
                                    {warehouse.code} — {warehouse.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : (
                            <input type="hidden" name={`receipt-warehouse-${line.id}`} value="" />
                          )}
                        </div>
                      );
                    })}
                    <Button type="submit" disabled={busy}>
                      {label("Save receipt", "حفظ الاستلام")}
                    </Button>
                  </form>
                )}

              {plan.actions.includes("bmk_invoice_po") &&
                ["APPROVED", "RECEIVED", "INVOICED"].includes(order.status) && (
                  <form onSubmit={invoice} className="grid gap-3 rounded-lg border p-3">
                    <h4 className="font-medium">
                      {label("Record supplier invoice", "تسجيل فاتورة المورد")}
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="grid gap-1 text-sm">
                        <span>{label("Invoice number", "رقم الفاتورة")}</span>
                        <Input name="invoice-number" dir="ltr" required />
                      </label>
                      <label className="grid gap-1 text-sm">
                        <span>{label("Invoice date", "تاريخ الفاتورة")}</span>
                        <Input
                          name="invoice-date"
                          type="date"
                          required
                          defaultValue={dateToday()}
                        />
                      </label>
                      {accountOptions("invoice-tax-account", label("Tax account", "حساب الضريبة"))}
                      <label className="grid gap-1 text-sm">
                        <span>{label("Tax amount", "مبلغ الضريبة")}</span>
                        <Input name="invoice-tax-amount" inputMode="decimal" defaultValue="0" />
                      </label>
                      {accountOptions(
                        "invoice-grni",
                        label("GRNI account", "حساب البضاعة المستلمة غير المفوترة"),
                      )}
                    </div>
                    {order.lines.map((line) => {
                      const item = data.items.find((candidate) => candidate.id === line.item_id);
                      let remaining = line.quantity;
                      try {
                        remaining = decimalTextSubtract(line.quantity, line.invoiced_qty);
                      } catch {
                        /* Keep the server value visible; the server remains authoritative. */
                      }
                      return (
                        <div
                          key={line.id}
                          className="grid gap-2 rounded-md border p-3 sm:grid-cols-4"
                        >
                          <p className="text-sm sm:col-span-2">
                            {line.description ||
                              item?.name ||
                              item?.sku ||
                              label("Order line", "سطر الأمر")}
                            <span className="block text-xs text-muted-foreground">
                              {label("Uninvoiced", "غير المفوتر")}: <bdi dir="ltr">{remaining}</bdi>
                            </span>
                          </p>
                          <label className="grid gap-1 text-sm">
                            <span>{label("Invoice quantity", "كمية الفاتورة")}</span>
                            <Input name={`invoice-quantity-${line.id}`} inputMode="decimal" />
                          </label>
                          <label className="grid gap-1 text-sm">
                            <span>{label("Invoice amount", "مبلغ الفاتورة")}</span>
                            <Input name={`invoice-amount-${line.id}`} inputMode="decimal" />
                          </label>
                        </div>
                      );
                    })}
                    <p className="text-xs text-muted-foreground">
                      {label(
                        "Amounts stay as decimal text; the server enforces remaining quantities, account rules and posting controls.",
                        "تظل المبالغ نصوصًا عشرية؛ ويفرض الخادم الكميات المتبقية والحسابات وضوابط الترحيل.",
                      )}
                    </p>
                    <Button type="submit" disabled={busy}>
                      {label("Post supplier invoice", "ترحيل فاتورة المورد")}
                    </Button>
                  </form>
                )}
            </section>
          )}
        </>
      )}
    </section>
  );
}
