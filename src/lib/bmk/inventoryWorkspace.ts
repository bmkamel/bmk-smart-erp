import { decimalText } from "./decimalText";

export type StockMovementKind = "RECEIPT" | "ISSUE";

export type InventoryMovementDraft = {
  item_id: string;
  warehouse_id: string;
  date: string;
  kind: StockMovementKind;
  quantity: string;
  unit_cost: string;
  offset_account_id: string;
  number: string;
  reference: string;
};

export type InventoryMovementCatalog = {
  items: readonly { id: string; tracked: boolean }[];
  warehouses: readonly { id: string }[];
  accounts: readonly { id: string }[];
};

export function inventoryMovementArgs(
  draft: InventoryMovementDraft,
  catalog: InventoryMovementCatalog,
) {
  const number = draft.number.trim();
  if (!number || number.length > 80) throw new Error("Movement number is required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) throw new Error("Movement date is required");
  const date = new Date(`${draft.date}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== draft.date)
    throw new Error("Movement date is invalid");

  const item = catalog.items.find((row) => row.id === draft.item_id);
  if (!item?.tracked) throw new Error("Choose a stock-tracked item");
  if (!catalog.warehouses.some((row) => row.id === draft.warehouse_id))
    throw new Error("Choose a company warehouse");
  if (!catalog.accounts.some((row) => row.id === draft.offset_account_id))
    throw new Error("Choose a company offset account");

  const quantity = decimalText(draft.quantity, "positive");
  const unitCost = draft.kind === "RECEIPT" ? decimalText(draft.unit_cost, "nonnegative") : "0";

  return {
    p_item_id: item.id,
    p_warehouse_id: draft.warehouse_id,
    p_date: draft.date,
    p_type: draft.kind,
    p_quantity: quantity,
    p_unit_cost: unitCost,
    p_offset_account_id: draft.offset_account_id,
    p_number: number,
    p_reference: draft.reference.trim() || null,
  };
}

export type InventoryMovementReportRow = {
  number: string;
  date: string;
  item_id: string;
  type: string;
  status: string;
  quantity: string;
  journal_id: string | null;
};

/**
 * Export table for the movement register exactly as displayed on screen
 * (number, date, item, type, status, quantity, journal reference).
 * Known type/status codes are localised; unknown codes pass through raw.
 */
export function inventoryMovementsTable(
  movements: readonly InventoryMovementReportRow[],
  items: readonly { id: string; name: string }[],
  lang: "en" | "ar",
) {
  const itemName = new Map(items.map((item) => [item.id, item.name]));
  const code = (value: string) => {
    const known: Record<string, [string, string]> = {
      RECEIPT: ["Receipt", "وارد"],
      ISSUE: ["Issue", "صادر"],
      DRAFT: ["Draft", "مسودة"],
      POSTED: ["Posted", "مُرحّلة"],
    };
    const pair = known[value.toLocaleUpperCase()];
    return pair ? pair[lang === "ar" ? 1 : 0] : value;
  };
  const headers =
    lang === "ar"
      ? ["رقم الحركة", "التاريخ", "الصنف", "النوع", "الحالة", "الكمية", "القيد"]
      : ["Movement number", "Date", "Item", "Type", "Status", "Quantity", "Journal"];
  return {
    headers,
    rows: movements.map((movement) => [
      movement.number,
      movement.date,
      itemName.get(movement.item_id) ?? "—",
      code(movement.type),
      code(movement.status),
      decimalText(movement.quantity),
      movement.journal_id ? movement.journal_id.slice(0, 8) : "—",
    ]),
    numericColumns: [5],
  };
}
