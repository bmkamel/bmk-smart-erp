import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { callRpc, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import { displayDecimal } from "@/lib/bmk/decimalText";
import {
  inventoryMovementArgs,
  inventoryMovementsTable,
  type StockMovementKind,
} from "@/lib/bmk/inventoryWorkspace";
import { reportCsv } from "@/lib/bmk/financialWorkspace";
import { reportDocumentHtml, reportWorkbookXlsx } from "@/lib/bmk/reportExport";

const inventorySchema = z.object({
  can_manage: z.boolean(),
  can_post: z.boolean(),
  warehouses: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
  uoms: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
  accounts: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
  items: z.array(
    z.object({
      id: z.string(),
      sku: z.string(),
      name: z.string(),
      item_type: z.enum(["GOODS", "SERVICE"]),
      tracked: z.boolean(),
      uom_id: z.string().nullable(),
    }),
  ),
  stock: z.array(
    z.object({
      item_id: z.string(),
      warehouse_id: z.string(),
      on_hand: z.string(),
      avg_cost: z.string(),
      value: z.string(),
    }),
  ),
  movements: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      date: z.string(),
      item_id: z.string(),
      warehouse_id: z.string(),
      type: z.string(),
      quantity: z.string(),
      unit_cost: z.string(),
      value: z.string(),
      status: z.string(),
      journal_id: z.string().nullable(),
    }),
  ),
  periods: z.array(z.object({ id: z.string(), code: z.string(), is_open: z.boolean() })),
});

type Data = z.infer<typeof inventorySchema>;
type Props = { scope: Scope; token: string; arabic: boolean };
const labeler = (arabic: boolean) => (en: string, ar: string) => (arabic ? ar : en);
const dateToday = () => new Date().toISOString().slice(0, 10);
const emptyMovementDraft = () => ({
  item_id: "",
  warehouse_id: "",
  date: dateToday(),
  kind: "RECEIPT" as StockMovementKind,
  quantity: "",
  unit_cost: "",
  offset_account_id: "",
  number: "",
  reference: "",
});

export function InventoryWorkspace({ scope, token, arabic }: Props) {
  const label = useMemo(() => labeler(arabic), [arabic]);
  const [data, setData] = useState<Data | null>(null);
  const [loadedScope, setLoadedScope] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const requestLock = useRef(false);
  const { tenant_id, company_id, branch_id } = scope;
  const scopeKey = JSON.stringify([tenant_id, company_id, branch_id, token]);
  const activeScopeKey = useRef(scopeKey);
  activeScopeKey.current = scopeKey;
  const [draft, setDraft] = useState(emptyMovementDraft);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setLoadedScope("");
    setError(null);
    setLoading(true);
    setDraft(emptyMovementDraft());
    setNotice(null);
    callRpc<unknown>(
      "bmk_inventory_workspace",
      scopedArgs("bmk_inventory_workspace", { tenant_id, company_id, branch_id }),
      token,
      controller.signal,
    )
      .then((value) => {
        const parsed = inventorySchema.parse(value);
        if (controller.signal.aborted) return;
        setData(parsed);
        setLoadedScope(scopeKey);
        setDraft((current) => ({
          ...current,
          item_id: parsed.items.some((item) => item.id === current.item_id && item.tracked)
            ? current.item_id
            : (parsed.items.find((item) => item.tracked)?.id ?? ""),
          warehouse_id: parsed.warehouses.some((row) => row.id === current.warehouse_id)
            ? current.warehouse_id
            : (parsed.warehouses[0]?.id ?? ""),
          offset_account_id: parsed.accounts.some((row) => row.id === current.offset_account_id)
            ? current.offset_account_id
            : (parsed.accounts[0]?.id ?? ""),
        }));
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof RpcError && reason.denied
            ? label(
                "Inventory access is not available in this company.",
                "لا تتوفر صلاحية المخزون في هذه الشركة.",
              )
            : label("Inventory data could not be loaded.", "تعذر تحميل بيانات المخزون."),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, scopeKey, token, revision, label]);

  const visibleData = loadedScope === scopeKey ? data : null;
  const trackedItems = visibleData?.items.filter((item) => item.tracked) ?? [];

  async function createMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!visibleData || !visibleData.can_manage || requestLock.current) return;
    let args: ReturnType<typeof inventoryMovementArgs>;
    try {
      args = inventoryMovementArgs(draft, visibleData);
    } catch (reason) {
      setNotice({
        ok: false,
        text: label(
          reason instanceof Error ? reason.message : "Invalid movement",
          "بيانات الحركة غير مكتملة أو غير صالحة.",
        ),
      });
      return;
    }
    requestLock.current = true;
    setBusy(true);
    setNotice(null);
    const operationScopeKey = scopeKey;
    try {
      await callRpc(
        "bmk_create_stock_movement",
        scopedArgs("bmk_create_stock_movement", scope, args),
        token,
      );
      if (activeScopeKey.current !== operationScopeKey) return;
      setNotice({
        ok: true,
        text: label("Movement saved as a draft.", "حُفظت الحركة كمسودة."),
      });
      setDraft((current) => ({
        ...current,
        number: "",
        reference: "",
        quantity: "",
        unit_cost: "",
      }));
      setRevision((value) => value + 1);
    } catch (reason) {
      if (activeScopeKey.current !== operationScopeKey) return;
      setNotice({
        ok: false,
        text:
          reason instanceof RpcError && reason.denied
            ? label("Movement creation was denied.", "رُفض إنشاء الحركة لعدم الصلاحية.")
            : label("The server rejected the movement.", "رفض الخادم حركة المخزون."),
      });
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  async function postMovement(id: string) {
    if (!visibleData?.can_post || busy || requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setNotice(null);
    const operationScopeKey = scopeKey;
    try {
      await callRpc(
        "bmk_post_stock_movement",
        scopedArgs("bmk_post_stock_movement", scope, { p_id: id }),
        token,
      );
      if (activeScopeKey.current !== operationScopeKey) return;
      setNotice({
        ok: true,
        text: label(
          "Movement posted to stock and the general ledger.",
          "رُحّلت الحركة إلى المخزون والأستاذ العام.",
        ),
      });
      setRevision((value) => value + 1);
    } catch (reason) {
      if (activeScopeKey.current !== operationScopeKey) return;
      setNotice({
        ok: false,
        text:
          reason instanceof RpcError && reason.denied
            ? label("Movement posting was denied.", "رُفض ترحيل الحركة لعدم الصلاحية.")
            : label(
                "Posting failed. Check the open period and available stock.",
                "فشل الترحيل. تحقق من الفترة المفتوحة والكمية المتاحة.",
              ),
      });
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  function movementReportTable() {
    if (!visibleData) return null;
    return inventoryMovementsTable(visibleData.movements, visibleData.items, arabic ? "ar" : "en");
  }

  function downloadMovementsCsv() {
    const table = movementReportTable();
    if (!table || table.rows.length === 0) return;
    const csv = reportCsv(table.headers, table.rows, table.numericColumns);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `inventory-movements-${scope.company_id}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function downloadMovementsWorkbook() {
    const table = movementReportTable();
    if (!table || table.rows.length === 0) return;
    const bytes = reportWorkbookXlsx(
      label("Inventory movement report", "تقرير حركة المخزون"),
      table.headers,
      table.rows,
      table.numericColumns,
      arabic ? "rtl" : "ltr",
    );
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `inventory-movements-${scope.company_id}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function printMovements() {
    const table = movementReportTable();
    if (!table || table.rows.length === 0) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.onload = () => printWindow.print();
    printWindow.document.open();
    printWindow.document.write(
      reportDocumentHtml(
        label("Inventory movement report", "تقرير حركة المخزون"),
        table.headers,
        table.rows,
        arabic ? "rtl" : "ltr",
      ),
    );
    printWindow.document.close();
  }

  if (loading && !visibleData)
    return (
      <p aria-busy="true" className="text-sm text-muted-foreground">
        {label("Loading inventory…", "جارٍ تحميل المخزون…")}
      </p>
    );
  if (error)
    return (
      <p role="alert" className="rounded-xl border p-4 text-sm text-destructive">
        {error}
      </p>
    );
  if (!visibleData) return null;

  return (
    <section className="grid gap-4" aria-labelledby="inventory-workspace-title">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="inventory-workspace-title" className="text-xl font-semibold">
            {label("Inventory movements", "حركات المخزون")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {label(
              "Receipts use moving-average valuation; issues use the server's current average cost and cannot exceed stock on hand.",
              "تستخدم الواردات متوسط التكلفة المتحرك؛ وتُقيّم الصادرات بمتوسط التكلفة على الخادم ولا تتجاوز الرصيد المتاح.",
            )}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          {label("Server-controlled posting and valuation", "الترحيل والتقييم بضوابط الخادم")}
        </p>
      </header>

      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={
            notice.ok
              ? "rounded-xl border bg-card p-3 text-sm"
              : "rounded-xl border p-3 text-sm text-destructive"
          }
        >
          {notice.text}
        </p>
      )}

      {visibleData.can_manage && (
        <form
          onSubmit={createMovement}
          className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <h3 className="text-base font-semibold sm:col-span-2 lg:col-span-3">
            {label("Create stock movement", "إنشاء حركة مخزون")}
          </h3>
          <label className="grid gap-1 text-sm">
            {label("Movement type", "نوع الحركة")}
            <select
              aria-label={label("Movement type", "نوع الحركة")}
              className="h-10 rounded-md border bg-background px-3"
              value={draft.kind}
              onChange={(e) =>
                setDraft((s) => ({ ...s, kind: e.target.value as StockMovementKind }))
              }
            >
              <option value="RECEIPT">{label("Receipt", "وارد")}</option>
              <option value="ISSUE">{label("Issue", "صادر")}</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {label("Tracked item", "الصنف المخزني")}
            <select
              aria-label={label("Tracked item", "الصنف المخزني")}
              className="h-10 rounded-md border bg-background px-3"
              value={draft.item_id}
              onChange={(e) => setDraft((s) => ({ ...s, item_id: e.target.value }))}
              required
            >
              {trackedItems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.sku} — {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {label("Warehouse", "المستودع")}
            <select
              aria-label={label("Warehouse", "المستودع")}
              className="h-10 rounded-md border bg-background px-3"
              value={draft.warehouse_id}
              onChange={(e) => setDraft((s) => ({ ...s, warehouse_id: e.target.value }))}
              required
            >
              {visibleData.warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code} — {warehouse.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {label("Date", "التاريخ")}
            <Input
              type="date"
              aria-label={label("Date", "التاريخ")}
              value={draft.date}
              onChange={(e) => setDraft((s) => ({ ...s, date: e.target.value }))}
              required
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Movement number", "رقم الحركة")}
            <Input
              aria-label={label("Movement number", "رقم الحركة")}
              value={draft.number}
              onChange={(e) => setDraft((s) => ({ ...s, number: e.target.value }))}
              maxLength={80}
              required
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Quantity", "الكمية")}
            <Input
              inputMode="decimal"
              aria-label={label("Quantity", "الكمية")}
              value={draft.quantity}
              onChange={(e) => setDraft((s) => ({ ...s, quantity: e.target.value }))}
              required
            />
          </label>
          {draft.kind === "RECEIPT" && (
            <label className="grid gap-1 text-sm">
              {label("Unit cost", "تكلفة الوحدة")}
              <Input
                inputMode="decimal"
                aria-label={label("Unit cost", "تكلفة الوحدة")}
                value={draft.unit_cost}
                onChange={(e) => setDraft((s) => ({ ...s, unit_cost: e.target.value }))}
                required
              />
            </label>
          )}
          <label className="grid gap-1 text-sm">
            {label("Offset account", "الحساب المقابل")}
            <select
              aria-label={label("Offset account", "الحساب المقابل")}
              className="h-10 rounded-md border bg-background px-3"
              value={draft.offset_account_id}
              onChange={(e) => setDraft((s) => ({ ...s, offset_account_id: e.target.value }))}
              required
            >
              {visibleData.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code} — {account.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm sm:col-span-2 lg:col-span-3">
            {label("Reference", "المرجع")}
            <Input
              aria-label={label("Reference", "المرجع")}
              value={draft.reference}
              onChange={(e) => setDraft((s) => ({ ...s, reference: e.target.value }))}
              maxLength={500}
            />
          </label>
          <div className="sm:col-span-2 lg:col-span-3">
            <Button
              disabled={
                busy ||
                trackedItems.length === 0 ||
                visibleData.warehouses.length === 0 ||
                visibleData.accounts.length === 0
              }
            >
              {busy ? label("Please wait…", "يرجى الانتظار…") : label("Save draft", "حفظ المسودة")}
            </Button>
          </div>
        </form>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <section
          className="grid gap-2 rounded-xl border bg-card p-4"
          aria-labelledby="inventory-on-hand-title"
        >
          <h3 id="inventory-on-hand-title" className="font-semibold">
            {label("On hand by warehouse", "المتاح حسب المستودع")}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm">
              <thead>
                <tr className="border-b text-start text-muted-foreground">
                  <th className="px-2 py-2">{label("Item", "الصنف")}</th>
                  <th className="px-2 py-2">{label("Warehouse", "المستودع")}</th>
                  <th className="px-2 py-2 text-end">{label("On hand", "المتاح")}</th>
                  <th className="px-2 py-2 text-end">{label("Average cost", "متوسط التكلفة")}</th>
                  <th className="px-2 py-2 text-end">{label("Value", "القيمة")}</th>
                </tr>
              </thead>
              <tbody>
                {visibleData.stock.map((row) => {
                  const item = visibleData.items.find((candidate) => candidate.id === row.item_id);
                  const warehouse = visibleData.warehouses.find(
                    (candidate) => candidate.id === row.warehouse_id,
                  );
                  return (
                    <tr
                      key={`${row.item_id}:${row.warehouse_id}`}
                      className="border-b last:border-0"
                    >
                      <td className="px-2 py-2">{item ? `${item.sku} — ${item.name}` : "—"}</td>
                      <td className="px-2 py-2">{warehouse?.name ?? "—"}</td>
                      <td className="px-2 py-2 text-end" dir="ltr">
                        {displayDecimal(row.on_hand)}
                      </td>
                      <td className="px-2 py-2 text-end" dir="ltr">
                        {displayDecimal(row.avg_cost)}
                      </td>
                      <td className="px-2 py-2 text-end" dir="ltr">
                        {displayDecimal(row.value)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visibleData.stock.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {label("No on-hand stock.", "لا توجد أرصدة مخزون.")}
            </p>
          )}
        </section>

        <section
          className="grid gap-2 rounded-xl border bg-card p-4"
          aria-labelledby="inventory-movements-title"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="inventory-movements-title" className="font-semibold">
              {label("Movement register", "سجل الحركات")}
            </h3>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={visibleData.movements.length === 0}
                onClick={downloadMovementsCsv}
              >
                {label("Export movements CSV", "تصدير الحركات CSV")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={visibleData.movements.length === 0}
                onClick={downloadMovementsWorkbook}
              >
                {label("Export movements Excel", "تصدير الحركات Excel")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={visibleData.movements.length === 0}
                onClick={printMovements}
              >
                {label("Print movement report", "طباعة تقرير الحركة")}
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b text-start text-muted-foreground">
                  <th className="px-2 py-2">{label("Number / date", "الرقم / التاريخ")}</th>
                  <th className="px-2 py-2">{label("Item", "الصنف")}</th>
                  <th className="px-2 py-2">{label("Type / status", "النوع / الحالة")}</th>
                  <th className="px-2 py-2 text-end">{label("Quantity", "الكمية")}</th>
                  <th className="px-2 py-2">{label("Journal", "القيد")}</th>
                  <th className="px-2 py-2">
                    <span className="sr-only">{label("Actions", "الإجراءات")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleData.movements.map((movement) => {
                  const item = visibleData.items.find(
                    (candidate) => candidate.id === movement.item_id,
                  );
                  return (
                    <tr key={movement.id} className="border-b last:border-0">
                      <td className="px-2 py-2">
                        <bdi dir="ltr">{movement.number}</bdi>
                        <div className="text-xs text-muted-foreground">{movement.date}</div>
                      </td>
                      <td className="px-2 py-2">{item?.name ?? "—"}</td>
                      <td className="px-2 py-2">
                        {label(movement.type, movement.type)}
                        <div className="text-xs text-muted-foreground">
                          {label(movement.status, movement.status)}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-end" dir="ltr">
                        {displayDecimal(movement.quantity)}
                      </td>
                      <td className="px-2 py-2">
                        {movement.journal_id ? (
                          <bdi dir="ltr" className="font-mono text-xs">
                            {movement.journal_id.slice(0, 8)}
                          </bdi>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-2 py-2 text-end">
                        {movement.status === "DRAFT" && visibleData.can_post && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void postMovement(movement.id)}
                          >
                            {label("Post", "ترحيل")}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visibleData.movements.length === 0 && (
            <p className="text-sm text-muted-foreground">
              {label("No movements yet.", "لا توجد حركات بعد.")}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
