import { decimalText } from "./decimalText";

export type PurchaseOrderInputLine = {
  item_id: string | null;
  description: string | null;
  quantity: string;
  unit_price: string;
  expense_account_id: string | null;
};

export type OrderLineReference = { id: string; item_id: string | null };
export type ReceiptInput = { quantity: string; warehouse_id: string };
export type InvoiceInput = { quantity: string; amount: string };

export function purchaseOrderInputLines(
  lines: readonly PurchaseOrderInputLine[],
): PurchaseOrderInputLine[] {
  const selected = lines.filter(
    (line) =>
      line.item_id || line.description?.trim() || line.quantity.trim() || line.unit_price.trim(),
  );
  if (!selected.length) throw new Error("At least one purchase order line is required");
  return selected.map((line) => {
    const description = line.description?.trim() || null;
    if (!line.item_id && !description) throw new Error("Choose an item or enter a description");
    return {
      item_id: line.item_id || null,
      description,
      quantity: decimalText(line.quantity, "positive"),
      unit_price: decimalText(line.unit_price, "nonnegative"),
      expense_account_id: line.expense_account_id || null,
    };
  });
}

export function receiptInputLines(
  lines: readonly OrderLineReference[],
  values: Readonly<Record<string, ReceiptInput>>,
  trackedItems: ReadonlySet<string>,
): { po_line_id: string; quantity: string; warehouse_id: string | null }[] {
  const result = lines.flatMap((line) => {
    const value = values[line.id];
    if (!value?.quantity.trim()) return [];
    const quantity = decimalText(value.quantity, "positive");
    const warehouseId = value.warehouse_id.trim() || null;
    if (line.item_id && trackedItems.has(line.item_id) && !warehouseId)
      throw new Error("Tracked items require a warehouse");
    return [{ po_line_id: line.id, quantity, warehouse_id: warehouseId }];
  });
  if (!result.length) throw new Error("Enter a positive receipt quantity");
  return result;
}

export function vendorInvoiceInputLines(
  lines: readonly OrderLineReference[],
  values: Readonly<Record<string, InvoiceInput>>,
): { po_line_id: string; quantity: string; amount: string }[] {
  const result = lines.flatMap((line) => {
    const value = values[line.id];
    if (!value?.quantity.trim() && !value?.amount.trim()) return [];
    if (!value?.quantity.trim() || !value.amount.trim())
      throw new Error("Enter both invoice quantity and amount");
    return [
      {
        po_line_id: line.id,
        quantity: decimalText(value.quantity, "positive"),
        amount: decimalText(value.amount, "positive"),
      },
    ];
  });
  if (!result.length) throw new Error("Enter a positive invoice line");
  return result;
}
