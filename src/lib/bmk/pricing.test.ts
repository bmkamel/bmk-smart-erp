import { describe, expect, it } from "vitest";
import { priceQuote, resolvePrice, type PriceListVersion } from "./pricing";

const general: PriceListVersion = {
  id: "PL-2026",
  version: 2,
  status: "approved",
  currency: "SAR",
  effectiveFrom: "2026-01-01",
  effectiveTo: "2027-01-01",
  breaks: [
    { itemId: "ITEM-1", minQuantity: 1, unitPriceMinor: 10_000, maxDiscountBasisPoints: 2_000 },
    { itemId: "ITEM-1", minQuantity: 10, unitPriceMinor: 9_000, maxDiscountBasisPoints: 2_500 },
    { itemId: "ITEM-2", minQuantity: 1, unitPriceMinor: 2_000, maxDiscountBasisPoints: 1_000 },
  ],
};
const group: PriceListVersion = {
  id: "PL-WHOLESALE",
  version: 1,
  status: "approved",
  currency: "SAR",
  customerGroupId: "WHOLESALE",
  effectiveFrom: "2026-06-01",
  breaks: [
    { itemId: "ITEM-1", minQuantity: 1, unitPriceMinor: 8_500, maxDiscountBasisPoints: 1_500 },
  ],
};
const policy = {
  autoApproveMaxDiscountBasisPoints: 500,
  managerMaxDiscountBasisPoints: 1_500,
};

describe("pricing core (OPS-008)", () => {
  it("prices the acceptance example with quantity break, discount and tax", () => {
    const q = priceQuote({
      versions: [general],
      date: "2026-12-19",
      currency: "SAR",
      lines: [
        { itemId: "ITEM-1", quantity: 10, discountBasisPoints: 1_000, taxBasisPoints: 1_500 },
        { itemId: "ITEM-2", quantity: 5, taxBasisPoints: 0 },
      ],
      approvalPolicy: policy,
    });
    // ITEM-1: break 90.00 x10 = 900 list, 10% discount = 90, net 810,
    // 15% tax = 121.50, gross 931.50. ITEM-2: 20 x5 = 100, no tax.
    expect(q.listMinor).toBe(100_000);
    expect(q.discountMinor).toBe(9_000);
    expect(q.netMinor).toBe(91_000);
    expect(q.taxMinor).toBe(12_150);
    expect(q.grossMinor).toBe(103_150);
    expect(q.lines[0]?.breakMinQuantity).toBe(10);
    expect(q.approval).toBe("manager");
  });

  it("customer-group list beats the general list; other items fall back", () => {
    const q = priceQuote({
      versions: [general, group],
      date: "2026-12-19",
      currency: "SAR",
      customerGroupId: "WHOLESALE",
      lines: [
        { itemId: "ITEM-1", quantity: 2, taxBasisPoints: 0 },
        { itemId: "ITEM-2", quantity: 1, taxBasisPoints: 0 },
      ],
      approvalPolicy: policy,
    });
    expect(q.lines[0]?.priceListId).toBe("PL-WHOLESALE");
    expect(q.lines[0]?.unitPriceMinor).toBe(8_500);
    expect(q.lines[1]?.priceListId).toBe("PL-2026");
    expect(q.approval).toBe("none");
  });

  it("highest approved version wins; draft and expired versions never price", () => {
    const newer: PriceListVersion = {
      ...general,
      id: "PL-2026-V3",
      version: 3,
      breaks: [
        { itemId: "ITEM-1", minQuantity: 1, unitPriceMinor: 11_000, maxDiscountBasisPoints: 0 },
      ],
    };
    const draft: PriceListVersion = { ...newer, id: "PL-DRAFT", version: 4, status: "draft" };
    const r = resolvePrice({
      versions: [general, newer, draft],
      itemId: "ITEM-1",
      quantity: 1,
      date: "2026-12-19",
      currency: "SAR",
    });
    expect(r.version.id).toBe("PL-2026-V3");
    expect(() =>
      resolvePrice({
        versions: [general],
        itemId: "ITEM-1",
        quantity: 1,
        date: "2027-01-01", // effectiveTo is exclusive
        currency: "SAR",
      }),
    ).toThrow(/no approved price/);
  });

  it("fails closed on ambiguity, currency mismatch and discount above cap", () => {
    const twin: PriceListVersion = { ...general, id: "PL-TWIN" };
    expect(() =>
      resolvePrice({
        versions: [general, twin],
        itemId: "ITEM-1",
        quantity: 1,
        date: "2026-12-19",
        currency: "SAR",
      }),
    ).toThrow(/ambiguous price/);
    expect(() =>
      resolvePrice({
        versions: [general],
        itemId: "ITEM-1",
        quantity: 1,
        date: "2026-12-19",
        currency: "AED",
      }),
    ).toThrow(/no exchange rate/);
    expect(() =>
      priceQuote({
        versions: [general],
        date: "2026-12-19",
        currency: "SAR",
        lines: [{ itemId: "ITEM-2", quantity: 1, discountBasisPoints: 1_100, taxBasisPoints: 0 }],
        approvalPolicy: policy,
      }),
    ).toThrow(/exceeds the price-list cap/);
  });

  it("escalates approval none -> manager -> director by discount", () => {
    const at = (discountBasisPoints: number) =>
      priceQuote({
        versions: [general],
        date: "2026-12-19",
        currency: "SAR",
        lines: [{ itemId: "ITEM-1", quantity: 10, discountBasisPoints, taxBasisPoints: 0 }],
        approvalPolicy: policy,
      }).approval;
    expect(at(500)).toBe("none");
    expect(at(501)).toBe("manager");
    expect(at(1_500)).toBe("manager");
    expect(at(1_501)).toBe("director");
  });

  it("rejects malformed versions and duplicate quote lines", () => {
    expect(() =>
      priceQuote({
        versions: [{ ...general, effectiveTo: "2026-01-01" }],
        date: "2026-12-19",
        currency: "SAR",
        lines: [{ itemId: "ITEM-1", quantity: 1, taxBasisPoints: 0 }],
        approvalPolicy: policy,
      }),
    ).toThrow(/must be after effectiveFrom/);
    expect(() =>
      priceQuote({
        versions: [general],
        date: "2026-12-19",
        currency: "SAR",
        lines: [
          { itemId: "ITEM-1", quantity: 1, taxBasisPoints: 0 },
          { itemId: "ITEM-1", quantity: 2, taxBasisPoints: 0 },
        ],
        approvalPolicy: policy,
      }),
    ).toThrow(/duplicate quote line/);
  });
});
