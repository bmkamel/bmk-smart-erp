import { describe, expect, it } from "vitest";
import { decimalText, displayDecimal, invoiceLines } from "@/lib/bmk/decimalText";
import { workspaceItems } from "@/lib/bmk/workspaceNavigation";

const blank = { account_id: "", description: "", amount: "" };
const line = { account_id: "account", description: "Test", amount: "9007199254740993.1234" };
const areas = [
  {
    id: "treasury",
    module: "treasury",
    section: "financials" as const,
    en: "Treasury",
    ar: "الخزينة",
  },
  {
    id: "inventory",
    module: "inventory",
    section: "commercial" as const,
    en: "Inventory",
    ar: "المخزون",
  },
  { id: "reports", module: "gl", section: "financials" as const, en: "Reports", ar: "التقارير" },
];

describe("decimal transport and invoice validation", () => {
  it("preserves large amounts beyond safe binary integer precision", () =>
    expect(decimalText(line.amount, "positive")).toBe(line.amount));
  it("preserves tiny nonzero amounts", () =>
    expect(decimalText("0.00000001", "positive")).toBe("0.00000001"));
  it("does not round displayed fractional digits", () =>
    expect(displayDecimal(line.amount)).toBe("9,007,199,254,740,993.1234"));
  it("pads without converting to Number", () => expect(displayDecimal("12")).toBe("12.00"));
  it("keeps a signed adjustment", () => expect(decimalText("-2.0001")).toBe("-2.0001"));
  it("permits zero tax", () => expect(decimalText("0.0000", "nonnegative")).toBe("0.0000"));
  it("rejects zero positive amount", () => expect(() => decimalText("0.00", "positive")).toThrow());
  it("rejects negative nonnegative amount", () =>
    expect(() => decimalText("-1", "nonnegative")).toThrow());
  it("rejects binary numbers", () => expect(() => decimalText(1.2)).toThrow());
  it("rejects non-decimal strings", () => {
    for (const x of ["", "NaN", "Infinity", "1e3", "1,000", "1.2.3"])
      expect(() => decimalText(x)).toThrow();
  });
  it("drops empty placeholders only", () => expect(invoiceLines([blank, line])).toEqual([line]));
  it("rejects amount without account", () =>
    expect(() => invoiceLines([line, { ...blank, amount: "10" }])).toThrow());
  it("rejects selected account without amount", () =>
    expect(() => invoiceLines([line, { ...blank, account_id: "x" }])).toThrow());
  it("rejects description-only row", () =>
    expect(() => invoiceLines([line, { ...blank, description: "Incomplete" }])).toThrow());
  it("rejects zero line rather than silently dropping it", () =>
    expect(() => invoiceLines([line, { ...line, amount: "0" }])).toThrow());
  it("rejects empty invoice", () => expect(() => invoiceLines([blank])).toThrow());
});

describe("workspace navigation", () => {
  it("fails closed during entitlement loading", () =>
    expect(workspaceItems(null, areas)).toEqual([]));
  it("offers configuration independently of GL", () =>
    expect(workspaceItems([], areas).map((x) => x.id)).toContain("configuration"));
  it("does not expose disabled module items", () =>
    expect(
      workspaceItems(["gl"], areas)
        .filter((x) => x.module)
        .map((x) => x.id),
    ).toEqual(["financial-reports", "journal", "area:reports"]));
  it("separates generic and dedicated destinations", () => {
    const ids = workspaceItems(["treasury", "inventory"], areas).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("treasury");
    expect(ids).toContain("area:treasury");
    expect(ids).toContain("inventory");
    expect(ids).toContain("area:inventory");
  });
  it("does not leak previous company's module items", () => {
    workspaceItems(["gl", "inventory"], areas);
    expect(
      workspaceItems(["treasury"], areas)
        .filter((x) => x.module)
        .map((x) => x.id),
    ).toEqual(["treasury", "area:treasury"]);
  });
});
