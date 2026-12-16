import { describe, expect, it } from "vitest";
import { inventoryTransferArgs } from "@/lib/bmk/inventoryTransfer";

const catalog = {
  items: [
    { id: "item-a", tracked: true },
    { id: "service", tracked: false },
  ],
  warehouses: [{ id: "warehouse-a" }, { id: "warehouse-b" }],
};
const draft = {
  item_id: "item-a",
  from_warehouse_id: "warehouse-a",
  to_warehouse_id: "warehouse-b",
  date: "2026-12-15",
  quantity: "0.0001",
  number: "TR-1",
  reference: " count sheet ",
};
const key = "e50f2dc1-900f-4b52-902e-f056655c5842";

describe("inventory transfer input contract", () => {
  it("preserves exact quantity strings and normalizes the reference", () => {
    expect(inventoryTransferArgs(draft, catalog, key)).toEqual({
      p_item_id: "item-a",
      p_from_warehouse_id: "warehouse-a",
      p_to_warehouse_id: "warehouse-b",
      p_date: "2026-12-15",
      p_quantity: "0.0001",
      p_number: "TR-1",
      p_reference: "count sheet",
      p_request_key: key,
    });
  });

  it("rejects identical locations, untracked items, foreign catalog IDs, bad dates and excess precision", () => {
    expect(() =>
      inventoryTransferArgs({ ...draft, to_warehouse_id: "warehouse-a" }, catalog, key),
    ).toThrow(/different/);
    expect(() => inventoryTransferArgs({ ...draft, item_id: "service" }, catalog, key)).toThrow(
      /tracked/,
    );
    expect(() =>
      inventoryTransferArgs({ ...draft, from_warehouse_id: "foreign" }, catalog, key),
    ).toThrow(/source/);
    expect(() => inventoryTransferArgs({ ...draft, date: "2026-02-30" }, catalog, key)).toThrow(
      /date/i,
    );
    expect(() => inventoryTransferArgs({ ...draft, quantity: "0.00001" }, catalog, key)).toThrow(
      /four decimal/,
    );
    expect(() => inventoryTransferArgs(draft, catalog, "bad-key")).toThrow(/request key/);
  });
});
