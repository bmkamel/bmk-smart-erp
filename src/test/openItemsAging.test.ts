import { describe, expect, it } from "vitest";
import {
  openItemsAging,
  openItemsAgingCsv,
  openItemsAgingTable,
  type OpenItemsWorkspaceData,
} from "@/lib/bmk/openItems";
import { inventoryMovementsTable } from "@/lib/bmk/inventoryWorkspace";

const accountId = "00000000-0000-4000-8000-000000000010";
let seq = 0;
const item = (
  overrides: Partial<OpenItemsWorkspaceData["items"][number]>,
): OpenItemsWorkspaceData["items"][number] => ({
  id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
  account_id: accountId,
  partner_type: "customer",
  partner_id: null,
  entry_date: "2026-12-19",
  document_no: "DOC",
  amount: "0",
  currency: "AED",
  open: true,
  ...overrides,
});

describe("AR/AP aging (open items only, exact decimal)", () => {
  it("buckets by age boundaries from entry_date to the as-of date", () => {
    const rows = openItemsAging(
      [
        item({ entry_date: "2026-11-19", amount: "10.10" }), // 30 days: current
        item({ entry_date: "2026-11-18", amount: "20.20" }), // 31 days
        item({ entry_date: "2026-10-20", amount: "30.30" }), // 60 days
        item({ entry_date: "2026-10-19", amount: "40.40" }), // 61 days
        item({ entry_date: "2026-09-20", amount: "50.50" }), // 90 days
        item({ entry_date: "2026-09-19", amount: "60.60" }), // 91 days
      ],
      "2026-12-19",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.buckets).toEqual({
      current: "10.1",
      days31To60: "50.5",
      days61To90: "90.9",
      over90: "60.6",
    });
    expect(rows[0]!.total).toBe("212.1");
    expect(rows[0]!.itemCount).toBe(6);
  });

  it("groups by partner type and currency, excludes cleared, keeps signs exact", () => {
    const rows = openItemsAging(
      [
        item({ amount: "0.1" }),
        item({ amount: "0.2" }),
        item({ amount: "999", open: false }),
        item({ partner_type: "supplier", amount: "-80.125" }),
        item({ partner_type: "supplier", currency: "KWD", amount: "-1" }),
        item({ partner_type: null, currency: null, amount: "5" }),
      ],
      "2026-12-19",
    );
    expect(rows.map((r) => [r.partnerType, r.currency, r.total])).toEqual([
      ["customer", "AED", "0.3"],
      ["supplier", "AED", "-80.125"],
      ["supplier", "KWD", "-1"],
      ["other", "—", "5"],
    ]);
  });

  it("puts future-dated open items in current and counts them as a warning", () => {
    const rows = openItemsAging([item({ entry_date: "2027-01-15", amount: "7" })], "2026-12-19");
    expect(rows[0]!.buckets.current).toBe("7");
    expect(rows[0]!.futureDatedCount).toBe(1);
  });

  it("rejects invalid dates instead of silently ageing", () => {
    expect(() => openItemsAging([], "19-12-2026")).toThrow();
    expect(() => openItemsAging([item({ entry_date: "2026-02-30" })], "2026-12-19")).toThrow();
  });

  it("renders a bilingual export table and CSV with the as-of date", () => {
    const rows = openItemsAging([item({ amount: "12.5" })], "2026-12-19");
    const ar = openItemsAgingTable(rows, "2026-12-19", "ar");
    expect(ar.headers).toContain("جارٍ (حتى 30 يوماً)");
    expect(ar.rows[0]).toContain("عميل");
    expect(openItemsAgingCsv(rows, "2026-12-19", "en")).toContain("2026-12-19");
  });
});

describe("inventory movement report table", () => {
  it("exports exactly the displayed register fields, localised", () => {
    const table = inventoryMovementsTable(
      [
        {
          number: "MV-1",
          date: "2026-12-19",
          item_id: "item-1",
          type: "RECEIPT",
          status: "POSTED",
          quantity: "3.500",
          journal_id: "12345678-aaaa-bbbb-cccc-dddddddddddd",
        },
        {
          number: "MV-2",
          date: "2026-12-18",
          item_id: "missing",
          type: "ISSUE",
          status: "DRAFT",
          quantity: "1",
          journal_id: null,
        },
      ],
      [{ id: "item-1", name: "Widget" }],
      "ar",
    );
    expect(table.headers).toEqual([
      "رقم الحركة",
      "التاريخ",
      "الصنف",
      "النوع",
      "الحالة",
      "الكمية",
      "القيد",
    ]);
    expect(table.rows[0]).toEqual([
      "MV-1",
      "2026-12-19",
      "Widget",
      "وارد",
      "مُرحّلة",
      "3.500",
      "12345678",
    ]);
    expect(table.rows[1]).toEqual(["MV-2", "2026-12-18", "—", "صادر", "مسودة", "1", "—"]);
    expect(table.numericColumns).toEqual([5]);
  });
});
