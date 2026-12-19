import { describe, expect, it } from "vitest";
import { purchaseReturn, salesReturn } from "@/lib/bmk/returns";

// OPS-003 acceptance examples. Amounts are integer minor units; prices, tax
// and cost always come from the original document lines.
const dims = { companyId: "company-1" };
const original = [
  { id: "L1", quantity: 10, unitPriceMinor: 10_000, taxBasisPoints: 1_500, unitCostMinor: 6_000 },
  { id: "L2", quantity: 5, unitPriceMinor: 2_000, taxBasisPoints: 0, unitCostMinor: 1_200 },
];
const salesAccounts = {
  salesReturns: "4100",
  taxPayable: "2700",
  receivable: "1200",
  inventory: "1300",
  costOfSales: "5100",
  scrapLoss: "5900",
};

describe("sales return / credit note (OPS-003)", () => {
  it("reverses revenue and output tax at original prices; restock and scrap split cost", () => {
    const r = salesReturn({
      noteId: "CN-1",
      originalDocumentId: "INV-1",
      originalLines: original,
      returnLines: [
        { originalLineId: "L1", quantity: 3, condition: "restock" },
        { originalLineId: "L2", quantity: 5, condition: "scrap" },
      ],
      accounts: salesAccounts,
      dimensions: dims,
    });
    // Net 3x100 + 5x20 = 400; tax 15% of 300 = 45; gross 445.
    expect(r.netMinor).toBe(40_000);
    expect(r.taxMinor).toBe(4_500);
    expect(r.grossMinor).toBe(44_500);
    // Restock cost 3x60 = 180; scrap cost 5x12 = 60.
    expect(r.restockCostMinor).toBe(18_000);
    expect(r.scrapCostMinor).toBe(6_000);
    const debit = r.journalProposal.reduce((s, l) => s + l.debitMinor, 0);
    const credit = r.journalProposal.reduce((s, l) => s + l.creditMinor, 0);
    expect(debit).toBe(credit);
    expect(r.journalProposal).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountCode: "4100", debitMinor: 40_000 }),
        expect.objectContaining({ accountCode: "2700", debitMinor: 4_500 }),
        expect.objectContaining({ accountCode: "1200", creditMinor: 44_500 }),
        expect.objectContaining({ accountCode: "1300", debitMinor: 18_000 }),
        expect.objectContaining({ accountCode: "5900", debitMinor: 6_000 }),
        expect.objectContaining({ accountCode: "5100", creditMinor: 24_000 }),
      ]),
    );
  });

  it("refuses cumulative over-return, unknown lines, duplicates and id reuse", () => {
    const base = {
      noteId: "CN-2",
      originalDocumentId: "INV-1",
      originalLines: original,
      accounts: salesAccounts,
      dimensions: dims,
    };
    expect(() =>
      salesReturn({
        ...base,
        returnLines: [{ originalLineId: "L1", quantity: 4, priorReturnedQuantity: 7 }],
      }),
    ).toThrow(/exceeds original quantity/);
    expect(() =>
      salesReturn({ ...base, returnLines: [{ originalLineId: "XX", quantity: 1 }] }),
    ).toThrow(/not on original document/);
    expect(() =>
      salesReturn({
        ...base,
        returnLines: [
          { originalLineId: "L1", quantity: 1 },
          { originalLineId: "L1", quantity: 1 },
        ],
      }),
    ).toThrow(/duplicate return line/);
    expect(() =>
      salesReturn({
        ...base,
        noteId: "INV-1",
        returnLines: [{ originalLineId: "L1", quantity: 1 }],
      }),
    ).toThrow(/must not reuse/);
    expect(() =>
      salesReturn({ ...base, returnLines: [{ originalLineId: "L1", quantity: 0 }] }),
    ).toThrow(/positive integer/);
  });
});

describe("purchase return / debit note (OPS-003)", () => {
  it("reduces payable, reverses input tax and removes inventory at original cost", () => {
    const r = purchaseReturn({
      noteId: "DN-1",
      originalDocumentId: "PINV-1",
      originalLines: original,
      returnLines: [{ originalLineId: "L1", quantity: 2, priorReturnedQuantity: 8 }],
      accounts: {
        payable: "2100",
        purchaseReturns: "5200",
        taxReceivable: "1400",
        inventoryAdjustment: "5300",
        inventory: "1300",
      },
      dimensions: dims,
    });
    // Net 2x100 = 200; tax 30; gross 230; inventory out 2x60 = 120.
    expect(r.netMinor).toBe(20_000);
    expect(r.taxMinor).toBe(3_000);
    expect(r.grossMinor).toBe(23_000);
    expect(r.journalProposal).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountCode: "2100", debitMinor: 23_000 }),
        expect.objectContaining({ accountCode: "5200", creditMinor: 20_000 }),
        expect.objectContaining({ accountCode: "1400", creditMinor: 3_000 }),
        expect.objectContaining({ accountCode: "1300", creditMinor: 12_000 }),
      ]),
    );
  });

  it("refuses scrap on a purchase return", () => {
    expect(() =>
      purchaseReturn({
        noteId: "DN-2",
        originalDocumentId: "PINV-1",
        originalLines: original,
        returnLines: [{ originalLineId: "L1", quantity: 1, condition: "scrap" }],
        accounts: {
          payable: "2100",
          purchaseReturns: "5200",
          taxReceivable: "1400",
          inventoryAdjustment: "5300",
          inventory: "1300",
        },
        dimensions: dims,
      }),
    ).toThrow(/scrap is not applicable/);
  });
});
