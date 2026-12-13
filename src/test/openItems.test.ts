import { describe, expect, it } from "vitest";
import {
  openItemTotals,
  openItemsCsv,
  openItemsTable,
  openItemsWorkspaceSchema,
} from "@/lib/bmk/openItems";

const accountId = "00000000-0000-4000-8000-000000000010";
const customerId = "00000000-0000-4000-8000-000000000020";
const item = {
  id: "00000000-0000-4000-8000-000000000030",
  account_id: accountId,
  partner_type: "customer",
  partner_id: customerId,
  entry_date: "2026-12-01",
  document_no: "INV-1",
  amount: "9007199254740993.125",
  currency: "KWD",
  open: true,
};

describe("open item workspace", () => {
  it("accepts exact decimal text and rejects lossy numeric RPC amounts", () => {
    expect(
      openItemsWorkspaceSchema.parse({
        oi_accounts: [{ id: accountId, code: "1200", name: "Receivables" }],
        items: [item],
      }).items[0]?.amount,
    ).toBe(item.amount);
    expect(() =>
      openItemsWorkspaceSchema.parse({
        oi_accounts: [],
        items: [{ ...item, amount: Number(item.amount) }],
      }),
    ).toThrow();
  });

  it("summarizes signed values exactly and never mixes currencies", () => {
    expect(
      openItemTotals([
        item,
        { ...item, id: "00000000-0000-4000-8000-000000000031", amount: "0.875" },
        { ...item, id: "00000000-0000-4000-8000-000000000032", currency: "JPY", amount: "-4" },
      ]),
    ).toEqual([
      { currency: "KWD", amount: "9007199254740994" },
      { currency: "JPY", amount: "-4" },
    ]);
  });

  it("exports exact values and protects document text from spreadsheet formulas", () => {
    const csv = openItemsCsv(
      [{ ...item, document_no: '=HYPERLINK("https://bad.invalid")' }],
      [{ id: accountId, code: "1200", name: "Receivables" }],
      "en",
    );
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('"9007199254740993.125"');
    expect(csv).toContain('"KWD"');
  });

  it("shares localized table rows with XLSX exports without losing exact amounts", () => {
    expect(
      openItemsTable([item], [{ id: accountId, code: "1200", name: "Receivables" }], "ar"),
    ).toEqual({
      headers: ["تاريخ القيد", "المستند", "الحساب", "نوع الطرف", "العملة", "المبلغ", "الحالة"],
      rows: [["2026-12-01", "INV-1", "1200 · Receivables", "عميل", "KWD", item.amount, "مفتوح"]],
      numericColumns: [5],
    });
  });
});
