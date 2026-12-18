import { describe, expect, it } from "vitest";
import {
  agingBuckets,
  allocateOldestFirst,
  formatMoney4,
  parseMoney4,
  validateAllocations,
} from "@/lib/bmk/arapSettlement";

describe("arapSettlement money parsing", () => {
  it("round-trips exact 4dp amounts without floats", () => {
    expect(formatMoney4(parseMoney4("1234.5678"))).toBe("1234.5678");
    expect(formatMoney4(parseMoney4("0.1000"))).toBe("0.1");
    expect(formatMoney4(parseMoney4("-5"))).toBe("-5");
    expect(() => parseMoney4("1.23456")).toThrow();
    expect(() => parseMoney4("abc")).toThrow();
  });
});

describe("allocateOldestFirst", () => {
  const open = [
    { id: "inv-1", outstanding: "1000" },
    { id: "inv-2", outstanding: "2500.50" },
    { id: "inv-3", outstanding: "700" },
  ];

  it("settles oldest first with a partial remainder on the last touched invoice", () => {
    const result = allocateOldestFirst("3000", open);
    expect(result.allocations).toEqual([
      { invoice_id: "inv-1", amount: "1000" },
      { invoice_id: "inv-2", amount: "2000" },
    ]);
    expect(result.allocated).toBe("3000");
    expect(result.onAccount).toBe("0");
  });

  it("keeps any excess on-account instead of over-allocating", () => {
    const result = allocateOldestFirst("5000", open);
    expect(result.allocated).toBe("4200.5");
    expect(result.onAccount).toBe("799.5");
    expect(result.allocations).toHaveLength(3);
  });

  it("is exact at 4dp where floats would drift", () => {
    const result = allocateOldestFirst("0.3000", [
      { id: "a", outstanding: "0.1000" },
      { id: "b", outstanding: "0.2000" },
    ]);
    expect(result).toEqual({
      allocations: [
        { invoice_id: "a", amount: "0.1" },
        { invoice_id: "b", amount: "0.2" },
      ],
      allocated: "0.3",
      onAccount: "0",
    });
  });

  it("fails closed on invalid input", () => {
    expect(() => allocateOldestFirst("0", open)).toThrow();
    expect(() => allocateOldestFirst("-10", open)).toThrow();
    expect(() =>
      allocateOldestFirst("10", [
        { id: "x", outstanding: "5" },
        { id: "x", outstanding: "5" },
      ]),
    ).toThrow();
    expect(() => allocateOldestFirst("10", [{ id: "x", outstanding: "0" }])).toThrow();
  });
});

describe("validateAllocations", () => {
  const open = [
    { id: "inv-1", outstanding: "1000" },
    { id: "inv-2", outstanding: "500" },
  ];

  it("accepts partial allocations and reports the on-account remainder", () => {
    const result = validateAllocations(
      "1200",
      [
        { invoice_id: "inv-1", amount: "1000" },
        { invoice_id: "inv-2", amount: "100" },
      ],
      open,
    );
    expect(result.allocated).toBe("1100");
    expect(result.onAccount).toBe("100");
  });

  it("rejects over-allocation, unknown invoices and duplicates", () => {
    expect(() =>
      validateAllocations("2000", [{ invoice_id: "inv-1", amount: "1000.0001" }], open),
    ).toThrow();
    expect(() => validateAllocations("10", [{ invoice_id: "nope", amount: "10" }], open)).toThrow();
    expect(() =>
      validateAllocations(
        "100",
        [
          { invoice_id: "inv-1", amount: "50" },
          { invoice_id: "inv-1", amount: "50" },
        ],
        open,
      ),
    ).toThrow();
    expect(() =>
      validateAllocations(
        "100",
        [
          { invoice_id: "inv-1", amount: "60" },
          { invoice_id: "inv-2", amount: "60" },
        ],
        open,
      ),
    ).toThrow();
  });
});

describe("agingBuckets", () => {
  it("buckets by whole days and totals exactly", () => {
    const result = agingBuckets(
      [
        { entryDate: "2026-12-19", amount: "100" },
        { entryDate: "2026-12-01", amount: "200" },
        { entryDate: "2026-10-25", amount: "300" },
        { entryDate: "2026-09-30", amount: "400" },
        { entryDate: "2026-08-01", amount: "500.25" },
      ],
      "2026-12-19",
    );
    expect(result).toEqual({
      current: "100",
      days1To30: "200",
      days31To60: "300",
      days61To90: "400",
      over90: "500.25",
      total: "1500.25",
    });
  });
});
