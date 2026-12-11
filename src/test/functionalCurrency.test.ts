import { describe, expect, it } from "vitest";
import {
  currencyCode,
  companyCurrency,
  isFunctionalCurrency,
  requireFunctionalCurrency,
  cashCurrency,
} from "@/lib/bmk/functionalCurrency";

describe("functional currency", () => {
  it("reads the selected company's currency", () =>
    expect(companyCurrency({ company_id: "c1", base_currency: "KWD" }, "c1")).toBe("KWD"));
  it("rejects another company's response", () =>
    expect(() => companyCurrency({ company_id: "c2", base_currency: "AED" }, "c1")).toThrow());
  it("rejects an absent currency without substituting AED", () =>
    expect(() => companyCurrency({ company_id: "c1", base_currency: null }, "c1")).toThrow());
  it("rejects malformed payload", () => expect(() => companyCurrency(null, "c1")).toThrow());
  it("normalizes code without converting money", () => expect(currencyCode(" kwd ")).toBe("KWD"));
  it("rejects invalid codes", () => {
    for (const x of ["", "US", "ABCD", "U$D", null, 123]) expect(() => currencyCode(x)).toThrow();
  });
  it("allows company currency", () => expect(requireFunctionalCurrency("JPY", "JPY")).toBe("JPY"));
  it("rejects a foreign currency on legacy posting paths", () =>
    expect(() => requireFunctionalCurrency("USD", "KWD")).toThrow());
  it("fails closed when company currency is unavailable", () =>
    expect(isFunctionalCurrency("AED", null)).toBe(false));
  it("rejects absent invoice currency", () =>
    expect(isFunctionalCurrency(null, "AED")).toBe(false));
  const accounts = [
    { id: "a", currency: "KWD" },
    { id: "b", currency: "USD" },
    { id: "c", currency: null },
  ];
  it("selects currency from actual cash account", () =>
    expect(cashCurrency(accounts, "a", "KWD")).toBe("KWD"));
  it("rejects cash account in another currency", () =>
    expect(() => cashCurrency(accounts, "b", "KWD")).toThrow());
  it("rejects cash account with missing currency", () =>
    expect(() => cashCurrency(accounts, "c", "KWD")).toThrow());
  it("rejects unknown cash account", () =>
    expect(() => cashCurrency(accounts, "z", "KWD")).toThrow());
});
