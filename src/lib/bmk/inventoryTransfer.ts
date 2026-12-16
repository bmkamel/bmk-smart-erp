import { decimalText } from "./decimalText";

export type TransferCatalog = {
  items: readonly { id: string; tracked: boolean }[];
  warehouses: readonly { id: string }[];
};

export type InventoryTransferDraft = {
  item_id: string;
  from_warehouse_id: string;
  to_warehouse_id: string;
  date: string;
  quantity: string;
  number: string;
  reference: string;
};

export function inventoryTransferArgs(
  draft: InventoryTransferDraft,
  catalog: TransferCatalog,
  requestKey: string,
) {
  const number = draft.number.trim();
  if (!number || number.length > 70) throw new Error("Transfer number must be 1–70 characters");
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)
  )
    throw new Error("A valid request key is required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) throw new Error("Transfer date is required");
  const date = new Date(`${draft.date}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== draft.date)
    throw new Error("Transfer date is invalid");
  const item = catalog.items.find((row) => row.id === draft.item_id && row.tracked);
  if (!item) throw new Error("Choose a company stock-tracked item");
  if (draft.from_warehouse_id === draft.to_warehouse_id)
    throw new Error("Choose two different warehouses");
  if (!catalog.warehouses.some((row) => row.id === draft.from_warehouse_id))
    throw new Error("Choose a company source warehouse");
  if (!catalog.warehouses.some((row) => row.id === draft.to_warehouse_id))
    throw new Error("Choose a company destination warehouse");
  const quantity = decimalText(draft.quantity, "positive");
  const decimalPlaces = quantity.replace(/^[+]/, "").split(".")[1]?.length ?? 0;
  if (decimalPlaces > 4) throw new Error("Transfer quantity supports at most four decimal places");

  return {
    p_item_id: item.id,
    p_from_warehouse_id: draft.from_warehouse_id,
    p_to_warehouse_id: draft.to_warehouse_id,
    p_date: draft.date,
    p_quantity: quantity,
    p_number: number,
    p_reference: draft.reference.trim() || null,
    p_request_key: requestKey,
  };
}
