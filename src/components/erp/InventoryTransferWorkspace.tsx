import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { callRpc, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import { inventoryTransferArgs } from "@/lib/bmk/inventoryTransfer";

const payloadSchema = z.object({
  can_manage: z.boolean(),
  can_approve: z.boolean(),
  can_post: z.boolean(),
  actor_id: z.string(),
  transfers: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      date: z.string(),
      item_id: z.string(),
      item_name: z.string(),
      sku: z.string(),
      from_warehouse_id: z.string(),
      from_warehouse: z.string(),
      to_warehouse_id: z.string(),
      to_warehouse: z.string(),
      quantity: z.string(),
      reference: z.string().nullable(),
      created_by: z.string(),
      approved_by: z.string().nullable(),
      status: z.enum(["DRAFT", "APPROVED", "POSTED"]),
      value: z.string(),
      journal_id: z.string().nullable(),
    }),
  ),
  items: z.array(
    z.object({ id: z.string(), sku: z.string(), name: z.string(), tracked: z.boolean() }),
  ),
  warehouses: z.array(z.object({ id: z.string(), code: z.string(), name: z.string() })),
});

type Payload = z.infer<typeof payloadSchema>;
type Props = { scope: Scope; token: string; arabic: boolean };
const dateToday = () => new Date().toISOString().slice(0, 10);
const t = (arabic: boolean, en: string, ar: string) => (arabic ? ar : en);

function validationMessage(reason: unknown, arabic: boolean) {
  if (!(reason instanceof Error))
    return t(arabic, "Transfer could not be created.", "تعذر إنشاء حركة النقل.");
  const message = reason.message.toLowerCase();
  if (message.includes("number"))
    return t(
      arabic,
      "Transfer number is required (up to 70 characters).",
      "رقم النقل مطلوب (حتى 70 حرفاً).",
    );
  if (message.includes("request key"))
    return t(arabic, "The request key is invalid.", "مفتاح الطلب غير صالح.");
  if (message.includes("date"))
    return t(arabic, "Enter a valid transfer date.", "أدخل تاريخ نقل صالحاً.");
  if (message.includes("tracked"))
    return t(
      arabic,
      "Choose a stock-tracked item in this company.",
      "اختر صنفاً مخزونياً تابعاً لهذه الشركة.",
    );
  if (message.includes("warehouse"))
    return t(
      arabic,
      "Choose two different warehouses in this company.",
      "اختر مستودعين مختلفين تابعين لهذه الشركة.",
    );
  if (message.includes("quantity"))
    return t(
      arabic,
      "Quantity must be positive with at most four decimal places.",
      "يجب أن تكون الكمية موجبة وبحد أقصى أربع منازل عشرية.",
    );
  return t(arabic, "The server rejected this transfer.", "رفض الخادم حركة النقل.");
}

export function InventoryTransferWorkspace({ scope, token, arabic }: Props) {
  const [data, setData] = useState<Payload | null>(null);
  const [loadedScope, setLoadedScope] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const inFlight = useRef(false);
  const requestKey = useRef<string | null>(null);
  const [draft, setDraft] = useState({
    item_id: "",
    from_warehouse_id: "",
    to_warehouse_id: "",
    date: dateToday(),
    quantity: "",
    number: "",
    reference: "",
  });
  const { tenant_id, company_id, branch_id } = scope;
  const scopeKey = JSON.stringify([tenant_id, company_id, branch_id]);

  useEffect(() => {
    const controller = new AbortController();
    const requestScope = { tenant_id, company_id, branch_id };
    setData(null);
    setLoadedScope("");
    setError(null);
    callRpc<unknown>(
      "bmk_stock_transfers_workspace",
      scopedArgs("bmk_stock_transfers_workspace", requestScope),
      token,
      controller.signal,
    )
      .then((value) => {
        const parsed = payloadSchema.parse(value);
        if (controller.signal.aborted) return;
        setData(parsed);
        setLoadedScope(scopeKey);
        setDraft((current) => ({
          ...current,
          item_id: parsed.items.some((item) => item.id === current.item_id && item.tracked)
            ? current.item_id
            : (parsed.items.find((item) => item.tracked)?.id ?? ""),
          from_warehouse_id: parsed.warehouses.some((row) => row.id === current.from_warehouse_id)
            ? current.from_warehouse_id
            : (parsed.warehouses[0]?.id ?? ""),
          to_warehouse_id: parsed.warehouses.some(
            (row) => row.id === current.to_warehouse_id && row.id !== parsed.warehouses[0]?.id,
          )
            ? current.to_warehouse_id
            : (parsed.warehouses.find((row) => row.id !== parsed.warehouses[0]?.id)?.id ?? ""),
        }));
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          reason instanceof RpcError && reason.denied
            ? t(
                arabic,
                "Transfers are not available in this company.",
                "لا تتوفر صلاحية النقل في هذه الشركة.",
              )
            : t(arabic, "Transfer data could not be loaded.", "تعذر تحميل بيانات النقل."),
        );
      });
    return () => controller.abort();
  }, [scopeKey, token, revision, arabic, tenant_id, company_id, branch_id]);

  const visible = loadedScope === scopeKey ? data : null;

  async function runAction(action: "approve" | "post", id: string) {
    if (!visible || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setNotice(null);
    try {
      if (action === "approve") {
        await callRpc(
          "bmk_approve_stock_transfer",
          scopedArgs("bmk_approve_stock_transfer", scope, { p_transfer_id: id }),
          token,
        );
        setNotice({
          ok: true,
          text: t(
            arabic,
            "Transfer approved by a separate checker.",
            "اعتمد مراجع مستقل حركة النقل.",
          ),
        });
      } else {
        await callRpc(
          "bmk_post_stock_transfer",
          scopedArgs("bmk_post_stock_transfer", scope, { p_transfer_id: id }),
          token,
        );
        setNotice({
          ok: true,
          text: t(
            arabic,
            "Transfer posted to both warehouses and the general ledger.",
            "رُحّلت الحركة للمستودعين والأستاذ العام.",
          ),
        });
      }
      setRevision((value) => value + 1);
    } catch (reason) {
      setNotice({
        ok: false,
        text:
          reason instanceof RpcError && reason.denied
            ? t(
                arabic,
                "This action is not permitted for the selected company.",
                "لا تسمح صلاحيات الشركة المحددة بهذا الإجراء.",
              )
            : t(arabic, "The server rejected this transfer action.", "رفض الخادم إجراء النقل."),
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!visible?.can_manage || inFlight.current) return;
    try {
      requestKey.current ??= crypto.randomUUID();
      const args = inventoryTransferArgs(draft, visible, requestKey.current);
      inFlight.current = true;
      setBusy(true);
      setNotice(null);
      await callRpc(
        "bmk_create_stock_transfer",
        scopedArgs("bmk_create_stock_transfer", scope, args),
        token,
      );
      requestKey.current = null;
      setDraft((current) => ({ ...current, quantity: "", number: "", reference: "" }));
      setNotice({
        ok: true,
        text: t(arabic, "Transfer saved as a draft.", "حُفظت حركة النقل كمسودة."),
      });
      setRevision((value) => value + 1);
    } catch (reason) {
      setNotice({
        ok: false,
        text:
          reason instanceof RpcError && reason.denied
            ? t(
                arabic,
                "Transfer creation is not permitted in this company.",
                "لا تسمح صلاحيات هذه الشركة بإنشاء النقل.",
              )
            : validationMessage(reason, arabic),
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (error)
    return (
      <p role="alert" className="rounded-xl border p-4 text-sm text-destructive">
        {error}
      </p>
    );
  if (!visible)
    return (
      <p aria-busy="true" className="text-sm text-muted-foreground">
        {t(arabic, "Loading warehouse transfers…", "جارٍ تحميل حركات النقل…")}
      </p>
    );

  return (
    <section
      className="grid gap-4 rounded-xl border p-4"
      aria-labelledby="inventory-transfer-title"
    >
      <header>
        <h3 id="inventory-transfer-title" className="text-lg font-semibold">
          {t(arabic, "Warehouse transfers", "النقل بين المستودعات")}
        </h3>
        <p className="text-sm text-muted-foreground">
          {t(
            arabic,
            "Transfers move tracked quantity at the source moving-average cost. Maker, checker and poster must be different people.",
            "ينقل النظام الكمية المخزنية بتكلفة المتوسط المتحرك للمصدر. يجب أن يكون المنشئ والمراجع والمرحل أشخاصاً مختلفين.",
          )}
        </p>
      </header>
      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={
            notice.ok
              ? "rounded-lg border p-3 text-sm"
              : "rounded-lg border p-3 text-sm text-destructive"
          }
        >
          {notice.text}
        </p>
      )}
      {visible.can_manage &&
        visible.warehouses.length >= 2 &&
        visible.items.some((item) => item.tracked) && (
          <form
            onSubmit={create}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
            aria-label={t(arabic, "Create warehouse transfer", "إنشاء نقل بين المستودعات")}
          >
            <label className="grid gap-1 text-sm">
              {t(arabic, "Tracked item", "الصنف المخزني")}
              <select
                aria-label={t(arabic, "Tracked item", "الصنف المخزني")}
                className="h-10 rounded-md border bg-background px-3"
                value={draft.item_id}
                onChange={(e) => setDraft((d) => ({ ...d, item_id: e.target.value }))}
                required
              >
                {visible.items
                  .filter((item) => item.tracked)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.sku} — {item.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {t(arabic, "From warehouse", "من مستودع")}
              <select
                aria-label={t(arabic, "From warehouse", "من مستودع")}
                className="h-10 rounded-md border bg-background px-3"
                value={draft.from_warehouse_id}
                onChange={(e) => setDraft((d) => ({ ...d, from_warehouse_id: e.target.value }))}
                required
              >
                {visible.warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} — {warehouse.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {t(arabic, "To warehouse", "إلى مستودع")}
              <select
                aria-label={t(arabic, "To warehouse", "إلى مستودع")}
                className="h-10 rounded-md border bg-background px-3"
                value={draft.to_warehouse_id}
                onChange={(e) => setDraft((d) => ({ ...d, to_warehouse_id: e.target.value }))}
                required
              >
                {visible.warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} — {warehouse.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {t(arabic, "Date", "التاريخ")}
              <Input
                aria-label={t(arabic, "Date", "التاريخ")}
                type="date"
                value={draft.date}
                onChange={(e) => setDraft((d) => ({ ...d, date: e.target.value }))}
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              {t(arabic, "Quantity", "الكمية")}
              <Input
                aria-label={t(arabic, "Quantity", "الكمية")}
                inputMode="decimal"
                value={draft.quantity}
                onChange={(e) => setDraft((d) => ({ ...d, quantity: e.target.value }))}
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              {t(arabic, "Transfer number", "رقم النقل")}
              <Input
                aria-label={t(arabic, "Transfer number", "رقم النقل")}
                maxLength={70}
                value={draft.number}
                onChange={(e) => setDraft((d) => ({ ...d, number: e.target.value }))}
                required
              />
            </label>
            <label className="grid gap-1 text-sm sm:col-span-2 lg:col-span-3">
              {t(arabic, "Reference", "المرجع")}
              <Input
                aria-label={t(arabic, "Reference", "المرجع")}
                value={draft.reference}
                onChange={(e) => setDraft((d) => ({ ...d, reference: e.target.value }))}
              />
            </label>
            <div className="sm:col-span-2 lg:col-span-3">
              <Button type="submit" disabled={busy}>
                {t(arabic, "Save transfer draft", "حفظ مسودة النقل")}
              </Button>
            </div>
          </form>
        )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b text-start">
              <th className="p-2">{t(arabic, "Transfer", "النقل")}</th>
              <th className="p-2">{t(arabic, "Item", "الصنف")}</th>
              <th className="p-2">{t(arabic, "Route", "المسار")}</th>
              <th className="p-2">{t(arabic, "Quantity", "الكمية")}</th>
              <th className="p-2">{t(arabic, "Status", "الحالة")}</th>
              <th className="p-2">{t(arabic, "Actions", "الإجراءات")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.transfers.map((row) => (
              <tr key={row.id} className="border-b">
                <td className="p-2">
                  <bdi dir="ltr">{row.number}</bdi>
                  <div>{row.date}</div>
                </td>
                <td className="p-2">
                  {row.sku} — {row.item_name}
                </td>
                <td className="p-2">
                  {row.from_warehouse} → {row.to_warehouse}
                </td>
                <td className="p-2">
                  <bdi dir="ltr">{row.quantity}</bdi>
                </td>
                <td className="p-2">
                  {t(
                    arabic,
                    row.status,
                    row.status === "DRAFT"
                      ? "مسودة"
                      : row.status === "APPROVED"
                        ? "معتمد"
                        : "مُرحّل",
                  )}
                </td>
                <td className="flex gap-2 p-2">
                  {row.status === "DRAFT" &&
                    visible.can_approve &&
                    row.created_by !== visible.actor_id && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void runAction("approve", row.id)}
                      >
                        {t(arabic, "Approve", "اعتماد")}
                      </Button>
                    )}
                  {row.status === "APPROVED" &&
                    visible.can_post &&
                    visible.actor_id !== row.created_by &&
                    visible.actor_id !== row.approved_by && (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void runAction("post", row.id)}
                      >
                        {t(arabic, "Post", "ترحيل")}
                      </Button>
                    )}
                </td>
              </tr>
            ))}
            {visible.transfers.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-muted-foreground">
                  {t(arabic, "No warehouse transfers yet.", "لا توجد حركات نقل بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
