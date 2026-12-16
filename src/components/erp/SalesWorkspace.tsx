import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { callRpc, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import type { RpcName } from "@/lib/bmk/contract";
import { genericActionPlan } from "@/lib/bmk/genericFinanceControl";
import { displayDecimal } from "@/lib/bmk/decimalText";
import { decimalTextSubtract } from "@/lib/bmk/financialWorkspace";
import {
  salesOrderInputLines,
  salesDeliveryInputLines,
  salesInvoiceInputLines,
  remainingInvoiceQuantity,
} from "@/lib/bmk/salesWorkspace";

const enabled = import.meta.env["VITE_BMK_COMMERCIAL_QUANTITY_GUARDS_0054_APPLIED"] === "true";
const chartAccountsSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      category: z.string().nullable(),
      postable: z.boolean(),
    }),
  ),
});
const salesSchema = z.object({
  sales_orders: z.array(
    z.object({
      id: z.string(),
      so_number: z.string(),
      display_code: z.string().nullable().optional(),
      customer_id: z.string(),
      order_date: z.string(),
      status: z.enum(["DRAFT", "CONFIRMED", "DELIVERED", "INVOICED", "CANCELLED"]),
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
          delivered_qty: z.string(),
          invoiced_qty: z.string(),
        }),
      ),
    }),
  ),
  customers: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
  items: z.array(
    z.object({ id: z.string(), sku: z.string(), name: z.string(), tracked: z.boolean() }),
  ),
  warehouses: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
  accounts: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
});
type Data = z.infer<typeof salesSchema>;
type DraftLine = {
  item_id: string;
  description: string;
  quantity: string;
  unit_price: string;
  revenue_account_id: string;
};
type Props = { scope: Scope; token: string; arabic: boolean };
const emptyLine = (): DraftLine => ({
  item_id: "",
  description: "",
  quantity: "",
  unit_price: "",
  revenue_account_id: "",
});
const today = () => new Date().toISOString().slice(0, 10);

export function SalesWorkspace({ scope, token, arabic }: Props) {
  const label = (en: string, ar: string) => (arabic ? ar : en);
  const { tenant_id, company_id, branch_id } = scope;
  const [dataState, setDataState] = useState<{ scopeKey: string; data: Data } | null>(null);
  const scopeKey = JSON.stringify([tenant_id, company_id, branch_id, token]);
  const data = dataState?.scopeKey === scopeKey ? dataState.data : null;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [header, setHeader] = useState({
    customer: "",
    so_number: "",
    order_date: today(),
    notes: "",
  });
  const [draftLines, setDraftLines] = useState<DraftLine[]>([emptyLine()]);
  const plan = genericActionPlan(["bmk_confirm_so", "bmk_deliver_so", "bmk_invoice_so"], "sales", {
    commercialQuantityMigrationVerified: enabled,
  });

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(false);
    Promise.all([
      callRpc<unknown>(
        "bmk_sales_workspace",
        scopedArgs("bmk_sales_workspace", { tenant_id, company_id, branch_id }),
        token,
        controller.signal,
      ),
      callRpc<unknown>(
        "bmk_chart_workspace",
        scopedArgs("bmk_chart_workspace", { tenant_id, company_id }),
        token,
        controller.signal,
      ),
    ])
      .then(([rawSales, rawChart]) => {
        const sales = salesSchema.parse(rawSales);
        const chart = chartAccountsSchema.parse(rawChart);
        const parsed = {
          ...sales,
          accounts: chart.accounts
            .filter((account) => account.category?.toUpperCase() === "REVENUE" && account.postable)
            .map(({ id, code, name }) => ({ id, code, name })),
        };
        if (!controller.signal.aborted) {
          setDataState({
            scopeKey: JSON.stringify([tenant_id, company_id, branch_id, token]),
            data: parsed,
          });
          setSelectedId((current) => current || parsed.sales_orders[0]?.id || "");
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
    setHeader({ customer: "", so_number: "", order_date: today(), notes: "" });
    setDraftLines([emptyLine()]);
    setNotice(null);
  }, [tenant_id, company_id, branch_id, token]);

  const order = data?.sales_orders.find((row) => row.id === selectedId);
  const trackedItems = useMemo(
    () => new Set((data?.items ?? []).filter((x) => x.tracked).map((x) => x.id)),
    [data?.items],
  );
  const run = async (name: RpcName, args: Record<string, unknown>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const result = await callRpc<unknown>(name, scopedArgs(name, scope, args), token);
      if (name === "bmk_save_so" && typeof result === "string") setSelectedId(result);
      setNotice({
        ok: true,
        text: label("Saved. The sales workspace is refreshed.", "تم الحفظ وتحديث مساحة المبيعات."),
      });
      setRevision((value) => value + 1);
    } catch (error) {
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
      lock.current = false;
      setBusy(false);
    }
  };

  function saveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      if (!header.customer || !header.so_number.trim() || !header.order_date)
        throw new Error("Customer, SO number and date are required");
      const lines = salesOrderInputLines(
        draftLines.map((x) => ({
          item_id: x.item_id,
          description: x.description,
          quantity: x.quantity,
          unit_price: x.unit_price,
          revenue_account_id: x.revenue_account_id || null,
        })),
      );
      void run("bmk_save_so", {
        p_id: null,
        p_customer: header.customer,
        p_so_number: header.so_number.trim(),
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
          "بيانات أمر البيع غير مكتملة أو غير صالحة.",
        ),
      });
    }
  }

  function deliver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order || !data) return;
    const form = new FormData(event.currentTarget);
    try {
      const values = Object.fromEntries(
        order.lines.map((line) => [
          line.id,
          {
            quantity: String(form.get(`delivery-quantity-${line.id}`) ?? ""),
            warehouse_id: String(form.get(`delivery-warehouse-${line.id}`) ?? ""),
          },
        ]),
      );
      const lines = salesDeliveryInputLines(order.lines, values, trackedItems);
      const date = String(form.get("delivery-date") ?? "");
      if (!date) throw new Error("Delivery date is required");
      void run("bmk_deliver_so", {
        p_so: order.id,
        p_delivery_date: date,
        p_cogs_account: null,
        p_lines: lines,
      });
    } catch (error) {
      setNotice({
        ok: false,
        text: label(
          error instanceof Error ? error.message : "Invalid delivery",
          "بيانات التسليم غير مكتملة أو غير صالحة.",
        ),
      });
    }
  }

  function invoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order) return;
    const form = new FormData(event.currentTarget);
    try {
      const values = Object.fromEntries(
        order.lines.map((line) => [
          line.id,
          {
            quantity: String(form.get(`invoice-quantity-${line.id}`) ?? ""),
            amount: String(form.get(`invoice-amount-${line.id}`) ?? ""),
          },
        ]),
      );
      const lines = salesInvoiceInputLines(order.lines, values, trackedItems);
      const invoiceNumber = String(form.get("invoice-number") ?? "").trim();
      const invoiceDate = String(form.get("invoice-date") ?? "");
      if (!invoiceNumber || !invoiceDate) throw new Error("Invoice number and date are required");
      void run("bmk_invoice_so", {
        p_so: order.id,
        p_invoice_number: invoiceNumber,
        p_invoice_date: invoiceDate,
        p_tax_account: null,
        p_tax_amount: "0",
        p_lines: lines,
      });
    } catch (error) {
      setNotice({
        ok: false,
        text: label(
          error instanceof Error ? error.message : "Invalid invoice",
          "بيانات فاتورة العميل غير مكتملة أو غير صالحة.",
        ),
      });
    }
  }

  return (
    <section className="grid gap-4" aria-labelledby="sales-title">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
        <div>
          <h2 id="sales-title" className="text-xl font-semibold">
            {label("Sales", "المبيعات")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {label("Sales order → delivery → AR invoice", "أمر بيع ← تسليم ← فاتورة عميل")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={busy || loading}
          onClick={() => setRevision((v) => v + 1)}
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
            "Sales data could not be loaded. Check company access and retry.",
            "تعذر تحميل بيانات المبيعات. تحقق من صلاحية الشركة وأعد المحاولة.",
          )}
          <Button
            type="button"
            variant="outline"
            className="ms-3"
            onClick={() => setRevision((v) => v + 1)}
          >
            {label("Retry", "إعادة المحاولة")}
          </Button>
        </div>
      ) : loading || !data ? (
        <p role="status" className="rounded-xl border p-4 text-sm">
          {label("Loading sales data…", "جارٍ تحميل بيانات المبيعات…")}
        </p>
      ) : (
        <>
          <section className="grid gap-3 rounded-xl border bg-card p-4">
            <h3 className="font-semibold">
              {label("Create a sales order draft", "إنشاء مسودة أمر بيع")}
            </h3>
            <form onSubmit={saveDraft} className="grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 text-sm">
                  {label("Customer", "العميل")}
                  <select
                    aria-label={label("Customer", "العميل")}
                    dir="auto"
                    className="rounded-md border bg-background p-2"
                    value={header.customer}
                    onChange={(e) => setHeader((v) => ({ ...v, customer: e.target.value }))}
                  >
                    <option value="">{label("Select customer", "اختر العميل")}</option>
                    {data.customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  {label("SO number", "رقم أمر البيع")}
                  <Input
                    dir="ltr"
                    value={header.so_number}
                    onChange={(e) => setHeader((v) => ({ ...v, so_number: e.target.value }))}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  {label("Order date", "تاريخ الأمر")}
                  <Input
                    type="date"
                    value={header.order_date}
                    onChange={(e) => setHeader((v) => ({ ...v, order_date: e.target.value }))}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  {label("Notes", "ملاحظات")}
                  <Input
                    value={header.notes}
                    onChange={(e) => setHeader((v) => ({ ...v, notes: e.target.value }))}
                  />
                </label>
              </div>
              {draftLines.map((line, i) => (
                <fieldset
                  key={i}
                  className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-5"
                >
                  <legend className="px-1 text-xs text-muted-foreground">
                    {label("Line", "السطر")} {i + 1}
                  </legend>
                  <label className="grid gap-1 text-sm">
                    {label("Item", "الصنف")}
                    <select
                      aria-label={`${label("Item", "الصنف")} ${i + 1}`}
                      dir="auto"
                      className="rounded-md border bg-background p-2"
                      value={line.item_id}
                      onChange={(e) =>
                        setDraftLines((xs) =>
                          xs.map((x, j) => (j === i ? { ...x, item_id: e.target.value } : x)),
                        )
                      }
                    >
                      <option value="">{label("Select item", "اختر الصنف")}</option>
                      {data.items.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.sku} — {x.name}
                          {x.tracked ? ` (${label("tracked", "مخزني")})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Description", "الوصف")}
                    <Input
                      aria-label={`${label("Description", "الوصف")} ${i + 1}`}
                      value={line.description}
                      onChange={(e) =>
                        setDraftLines((xs) =>
                          xs.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)),
                        )
                      }
                    />
                  </label>
                  {!line.item_id && (
                    <label className="grid gap-1 text-sm">
                      {label("Revenue account (service)", "حساب إيراد الخدمة")}
                      <select
                        aria-label={`${label("Revenue account (service)", "حساب إيراد الخدمة")} ${i + 1}`}
                        className="rounded-md border bg-background p-2"
                        value={line.revenue_account_id}
                        onChange={(e) =>
                          setDraftLines((xs) =>
                            xs.map((x, j) =>
                              j === i ? { ...x, revenue_account_id: e.target.value } : x,
                            ),
                          )
                        }
                      >
                        <option value="">{label("Select account", "اختر الحساب")}</option>
                        {data.accounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.code} — {account.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="grid gap-1 text-sm">
                    {label("Quantity", "الكمية")}
                    <Input
                      inputMode="decimal"
                      aria-label={`${label("Quantity", "الكمية")} ${i + 1}`}
                      value={line.quantity}
                      onChange={(e) =>
                        setDraftLines((xs) =>
                          xs.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)),
                        )
                      }
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    {label("Unit price", "سعر الوحدة")}
                    <Input
                      inputMode="decimal"
                      aria-label={`${label("Unit price", "سعر الوحدة")} ${i + 1}`}
                      value={line.unit_price}
                      onChange={(e) =>
                        setDraftLines((xs) =>
                          xs.map((x, j) => (j === i ? { ...x, unit_price: e.target.value } : x)),
                        )
                      }
                    />
                  </label>
                  {draftLines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="sm:col-span-2 lg:col-span-5 lg:justify-self-end"
                      onClick={() => setDraftLines((xs) => xs.filter((_, j) => j !== i))}
                    >
                      {label("Remove line", "حذف السطر")}
                    </Button>
                  )}
                </fieldset>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDraftLines((xs) => [...xs, emptyLine()])}
                >
                  {label("Add line", "إضافة سطر")}
                </Button>
                <Button type="submit" disabled={busy || !data.customers.length}>
                  {busy ? label("Saving…", "جارٍ الحفظ…") : label("Save draft", "حفظ المسودة")}
                </Button>
              </div>
            </form>
          </section>
          <section className="grid gap-3 rounded-xl border bg-card p-4">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">{label("Sales orders", "أوامر البيع")}</h3>
              <span className="text-xs text-muted-foreground">{data.sales_orders.length}</span>
            </div>
            {data.sales_orders.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {label("No sales orders yet.", "لا توجد أوامر بيع بعد.")}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr>
                      {[
                        label("SO", "الأمر"),
                        label("Customer", "العميل"),
                        label("Date", "التاريخ"),
                        label("Status", "الحالة"),
                        label("Total", "الإجمالي"),
                      ].map((x) => (
                        <th key={x} className="px-3 py-2 text-start font-medium">
                          {x}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.sales_orders.map((x) => (
                      <tr
                        key={x.id}
                        className={`border-t ${x.id === selectedId ? "bg-muted/30" : ""}`}
                      >
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            className="font-medium hover:underline"
                            aria-pressed={x.id === selectedId}
                            onClick={() => setSelectedId(x.id)}
                          >
                            <bdi dir="ltr">{x.display_code || x.so_number}</bdi>
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          {data.customers.find((c) => c.id === x.customer_id)?.name ?? "—"}
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          {x.order_date}
                        </td>
                        <td className="px-3 py-2">
                          <bdi dir="ltr">{x.status}</bdi>
                        </td>
                        <td className="px-3 py-2" dir="ltr">
                          {displayDecimal(x.total)}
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
                "Confirmation, delivery and invoicing remain disabled until deployment confirms migration 0054.",
                "تأكيد أمر البيع والتسليم والفوترة معطلة حتى يؤكد النشر تطبيق الترحيل 0054.",
              )}
            </p>
          )}
          {order && (
            <section className="grid gap-4 rounded-xl border bg-card p-4">
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">
                    <bdi dir="ltr">{order.display_code || order.so_number}</bdi>
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {data.customers.find((c) => c.id === order.customer_id)?.name ?? "—"} ·{" "}
                    <bdi dir="ltr">{order.status}</bdi>
                  </p>
                </div>
                <p className="font-semibold" dir="ltr">
                  {displayDecimal(order.total)}
                </p>
              </header>
              <div className="grid gap-2">
                {order.lines.map((line) => {
                  const item = data.items.find((x) => x.id === line.item_id);
                  return (
                    <div
                      key={line.id}
                      className="grid gap-1 rounded-md border p-3 text-sm sm:grid-cols-5"
                    >
                      <span>
                        {line.description || item?.name || item?.sku || label("Service", "خدمة")}
                      </span>
                      <span>
                        {label("Ordered", "الكمية المطلوبة")}:{" "}
                        <bdi dir="ltr">{displayDecimal(line.quantity)}</bdi>
                      </span>
                      <span>
                        {label("Delivered", "تم تسليمه")}:{" "}
                        <bdi dir="ltr">{displayDecimal(line.delivered_qty)}</bdi>
                      </span>
                      <span>
                        {label("Invoiced", "تمت فوترته")}:{" "}
                        <bdi dir="ltr">{displayDecimal(line.invoiced_qty)}</bdi>
                      </span>
                      <span dir="ltr">{displayDecimal(line.unit_price)}</span>
                    </div>
                  );
                })}
              </div>
              {order.status === "DRAFT" && plan.actions.includes("bmk_confirm_so") && (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void run("bmk_confirm_so", { p_so: order.id })}
                >
                  {label("Confirm sales order", "تأكيد أمر البيع")}
                </Button>
              )}
              {order.status != "DRAFT" &&
                order.status != "CANCELLED" &&
                plan.actions.includes("bmk_deliver_so") && (
                  <form onSubmit={deliver} className="grid gap-3 rounded-md border p-3">
                    <h4 className="font-medium">{label("Record delivery", "تسجيل التسليم")}</h4>
                    <label className="grid gap-1 text-sm">
                      {label("Delivery date", "تاريخ التسليم")}
                      <Input name="delivery-date" type="date" defaultValue={today()} />
                    </label>
                    {order.lines.map((line) => {
                      const item = data.items.find((x) => x.id === line.item_id);
                      const remaining = decimalTextSubtract(line.quantity, line.delivered_qty);
                      return (
                        <fieldset key={line.id} className="grid gap-2 sm:grid-cols-3">
                          <legend className="text-xs">
                            {line.description ||
                              item?.name ||
                              item?.sku ||
                              label("Service", "خدمة")}{" "}
                            · {label("Remaining", "المتبقي")}{" "}
                            <bdi dir="ltr">{displayDecimal(remaining)}</bdi>
                          </legend>
                          <label className="grid gap-1 text-sm">
                            {label("Delivery quantity", "كمية التسليم")}
                            <Input
                              name={`delivery-quantity-${line.id}`}
                              inputMode="decimal"
                              max={remaining}
                            />
                          </label>
                          <label className="grid gap-1 text-sm">
                            {label("Warehouse", "المستودع")}
                            <select
                              name={`delivery-warehouse-${line.id}`}
                              dir="auto"
                              className="rounded-md border bg-background p-2"
                            >
                              <option value="">
                                {label("Select if required", "اختر عند الحاجة")}
                              </option>
                              {data.warehouses.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.code} — {w.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        </fieldset>
                      );
                    })}
                    <Button type="submit" disabled={busy}>
                      {label("Post delivery", "ترحيل التسليم")}
                    </Button>
                  </form>
                )}
              {order.status != "DRAFT" &&
                order.status != "CANCELLED" &&
                plan.actions.includes("bmk_invoice_so") && (
                  <form onSubmit={invoice} className="grid gap-3 rounded-md border p-3">
                    <h4 className="font-medium">
                      {label("Create and post AR invoice", "إنشاء وترحيل فاتورة عميل")}
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="grid gap-1 text-sm">
                        {label("Invoice number", "رقم الفاتورة")}
                        <Input name="invoice-number" dir="ltr" />
                      </label>
                      <label className="grid gap-1 text-sm">
                        {label("Invoice date", "تاريخ الفاتورة")}
                        <Input name="invoice-date" type="date" defaultValue={today()} />
                      </label>
                    </div>
                    {order.lines.map((line) => {
                      const item = data.items.find((x) => x.id === line.item_id);
                      const remaining = remainingInvoiceQuantity(line, trackedItems);
                      return (
                        <fieldset key={line.id} className="grid gap-2 sm:grid-cols-3">
                          <legend className="text-xs">
                            {line.description ||
                              item?.name ||
                              item?.sku ||
                              label("Service", "خدمة")}{" "}
                            · {label("Remaining", "المتبقي")}{" "}
                            <bdi dir="ltr">{displayDecimal(remaining)}</bdi>
                          </legend>
                          <label className="grid gap-1 text-sm">
                            {label("Invoice quantity", "كمية الفاتورة")}
                            <Input
                              name={`invoice-quantity-${line.id}`}
                              inputMode="decimal"
                              max={remaining}
                            />
                          </label>
                          <label className="grid gap-1 text-sm">
                            {label("Line amount", "قيمة السطر")}
                            <Input name={`invoice-amount-${line.id}`} inputMode="decimal" />
                          </label>
                        </fieldset>
                      );
                    })}
                    <Button type="submit" disabled={busy}>
                      {label("Post AR invoice", "ترحيل فاتورة العميل")}
                    </Button>
                  </form>
                )}
              <p className="text-xs text-muted-foreground">
                {label(
                  "Sales entry uses the company functional currency and item account mappings. This workspace does not calculate or post sales tax yet; use it only for tax-free orders. AR and inventory/COGS posting remain server controlled.",
                  "إدخال المبيعات بعملة الشركة الوظيفية وحسابات الصنف المحددة. مساحة العمل لا تحتسب أو ترحل ضريبة المبيعات بعد؛ استخدمها للأوامر المعفاة فقط. ترحيل الذمم والمخزون والتكلفة يخضع لضوابط الخادم.",
                )}
              </p>
            </section>
          )}
        </>
      )}
    </section>
  );
}
