import { decimalText, decimalTextCompare } from "./decimalText";
import { decimalTextSubtract } from "./financialWorkspace";

export type SalesOrderInputLine = {
  item_id: string | null;
  description: string | null;
  quantity: string;
  unit_price: string;
  revenue_account_id?: string | null;
};
export type SalesOrderLineRef = {
  id: string;
  item_id: string | null;
  quantity: string;
  delivered_qty: string;
  invoiced_qty: string;
};
export type SalesDeliveryInput = { quantity: string; warehouse_id: string };
export type SalesInvoiceInput = { quantity: string; amount: string };

export function salesOrderInputLines(lines: readonly SalesOrderInputLine[]) {
  const selected = lines.filter(
    (line) =>
      line.item_id ||
      line.description?.trim() ||
      line.quantity.trim() ||
      line.unit_price.trim() ||
      line.revenue_account_id,
  );
  if (!selected.length) throw new Error("At least one sales order line is required");
  return selected.map((line) => {
    const description = line.description?.trim() || null;
    if (!line.item_id && !description) throw new Error("Choose an item or describe the service");
    if (!line.item_id && !line.revenue_account_id)
      throw new Error("Choose a revenue account for a service line");
    return {
      item_id: line.item_id || null,
      description,
      quantity: decimalText(line.quantity, "positive"),
      unit_price: decimalText(line.unit_price, "nonnegative"),
      revenue_account_id: line.revenue_account_id || null,
    };
  });
}

export function salesDeliveryInputLines(
  lines: readonly SalesOrderLineRef[],
  values: Readonly<Record<string, SalesDeliveryInput>>,
  trackedItems: ReadonlySet<string>,
) {
  const result = lines.flatMap((line) => {
    const input = values[line.id];
    if (!input?.quantity.trim()) return [];
    const quantity = decimalText(input.quantity, "positive");
    if (decimalTextCompare(quantity, decimalTextSubtract(line.quantity, line.delivered_qty)) > 0)
      throw new Error("Delivery exceeds the remaining order quantity");
    const warehouse_id = input.warehouse_id.trim() || null;
    if (line.item_id && trackedItems.has(line.item_id) && !warehouse_id)
      throw new Error("Tracked items require a warehouse");
    return [{ so_line_id: line.id, quantity, warehouse_id }];
  });
  if (!result.length) throw new Error("Enter a positive delivery quantity");
  return result;
}

export function salesInvoiceInputLines(
  lines: readonly SalesOrderLineRef[],
  values: Readonly<Record<string, SalesInvoiceInput>>,
  trackedItems: ReadonlySet<string> = new Set(),
) {
  const result = lines.flatMap((line) => {
    const input = values[line.id];
    if (!input?.quantity.trim() && !input?.amount.trim()) return [];
    if (!input?.quantity.trim() || !input.amount.trim())
      throw new Error("Enter both invoice quantity and amount");
    const quantity = decimalText(input.quantity, "positive");
    if (decimalTextCompare(quantity, remainingInvoiceQuantity(line, trackedItems)) > 0)
      throw new Error("Invoice exceeds the remaining billable quantity");
    return [{ so_line_id: line.id, quantity, amount: decimalText(input.amount, "positive") }];
  });
  if (!result.length) throw new Error("Enter a positive invoice line");
  return result;
}

export function remainingInvoiceQuantity(
  line: SalesOrderLineRef,
  trackedItems: ReadonlySet<string>,
): string {
  const orderRemaining = decimalTextSubtract(line.quantity, line.invoiced_qty);
  if (!line.item_id || !trackedItems.has(line.item_id)) return orderRemaining;
  const deliveredRemaining = decimalTextSubtract(line.delivered_qty, line.invoiced_qty);
  return decimalTextCompare(orderRemaining, deliveredRemaining) <= 0
    ? orderRemaining
    : deliveredRemaining;
}
export function salesActionSuccessMessage(action: string, arabic: boolean): string {
  const messages: Record<string, [string, string]> = {
    bmk_save_so: [
      "Sales order draft saved and data refreshed.",
      "تم حفظ مسودة أمر البيع وتحديث البيانات.",
    ],
    bmk_confirm_so: [
      "Sales order confirmed and data refreshed.",
      "تم تأكيد أمر البيع وتحديث البيانات.",
    ],
    bmk_deliver_so: [
      "Delivery recorded and data refreshed.",
      "تم تسجيل التسليم وتحديث البيانات.",
    ],
    bmk_invoice_so: [
      "AR invoice posted and data refreshed.",
      "تم ترحيل فاتورة العميل وتحديث البيانات.",
    ],
  };
  const [english, arabicText] = messages[action] ?? [
    "Sales action completed.",
    "تم تنفيذ إجراء المبيعات.",
  ];
  return arabic ? arabicText : english;
}
