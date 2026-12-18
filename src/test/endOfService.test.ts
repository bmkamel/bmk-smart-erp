import { describe, expect, it } from "vitest";
import { endOfServiceBenefit, type EndOfServiceInput } from "@/lib/bmk/endOfService";

const base: Omit<EndOfServiceInput, "jurisdiction" | "termination" | "serviceMonths" | "monthlyWageMinor"> = {
  expenseAccount: "6250",
  provisionAccount: "2350",
  dimensions: { companyId: "company-1" },
};
const uae = (serviceMonths: number, monthlyWageMinor = 1_000_000, termination: EndOfServiceInput["termination"] = "end_of_relationship") =>
  endOfServiceBenefit({ ...base, jurisdiction: "UAE", termination, serviceMonths, monthlyWageMinor });
const sa = (serviceMonths: number, termination: EndOfServiceInput["termination"] = "end_of_relationship", monthlyWageMinor = 1_200_000) =>
  endOfServiceBenefit({ ...base, jurisdiction: "SA", termination, serviceMonths, monthlyWageMinor });

describe("UAE EOSB (Federal Decree-Law 33/2021, Article 51)", () => {
  it("8 years on basic 10,000 = 65,000 (5x21 + 3x30 days)", () => {
    const r = uae(96);
    expect(r.fullEntitlementMinor).toBe(6_500_000);
    expect(r.payableMinor).toBe(6_500_000);
    expect(r.capApplied).toBe(false);
    expect(r.lines).toEqual([
      expect.objectContaining({ accountCode: "6250", debitMinor: 6_500_000, creditMinor: 0 }),
      expect.objectContaining({ accountCode: "2350", debitMinor: 0, creditMinor: 6_500_000 }),
    ]);
  });
  it("5 years on basic 10,000 = 35,000", () => {
    expect(uae(60).payableMinor).toBe(3_500_000);
  });
  it("under one continuous year = 0, no journal proposed", () => {
    const r = uae(11);
    expect(r.payableMinor).toBe(0);
    expect(r.lines).toEqual([]);
  });
  it("exactly one year = 21 days = 7,000 on basic 10,000", () => {
    expect(uae(12).payableMinor).toBe(700_000);
  });
  it("30 years is capped at 24 x basic = 240,000", () => {
    const r = uae(360);
    expect(r.capApplied).toBe(true);
    expect(r.capMinor).toBe(24_000_000);
    expect(r.payableMinor).toBe(24_000_000);
  });
  it("resignation is not reduced under the current law", () => {
    const r = uae(96, 1_000_000, "resignation");
    expect(r.fractionNumerator).toBe(1);
    expect(r.payableMinor).toBe(6_500_000);
  });
  it("fraction after the first year pro-rates by month (18 months = 10,500)", () => {
    expect(uae(18).payableMinor).toBe(1_050_000);
  });
  it("current-year accrual at 8 years = 30 days = 10,000", () => {
    expect(uae(96).currentYearAccrualMinor).toBe(1_000_000);
  });
});

describe("Saudi EOSB (Labour Law Articles 84-85)", () => {
  it("7 years on wage 12,000, normal end = 5x6,000 + 2x12,000 = 54,000", () => {
    const r = sa(84);
    expect(r.fullEntitlementMinor).toBe(5_400_000);
    expect(r.payableMinor).toBe(5_400_000);
    expect(r.capMinor).toBeNull();
  });
  it("resignation at 7 years = two thirds = 36,000", () => {
    const r = sa(84, "resignation");
    expect([r.fractionNumerator, r.fractionDenominator]).toEqual([2, 3]);
    expect(r.payableMinor).toBe(3_600_000);
  });
  it("resignation at 4 years: full 24,000, payable one third = 8,000", () => {
    const r = sa(48, "resignation");
    expect(r.fullEntitlementMinor).toBe(2_400_000);
    expect(r.payableMinor).toBe(800_000);
  });
  it("resignation at 1 year = 0; normal end at 1 year = 6,000 (no minimum)", () => {
    expect(sa(12, "resignation").payableMinor).toBe(0);
    expect(sa(12).payableMinor).toBe(600_000);
  });
  it("resignation boundaries: 2y and 5y = one third, 10y = full", () => {
    expect(sa(24, "resignation").fractionNumerator).toBe(1);
    expect(sa(60, "resignation").fractionDenominator).toBe(3);
    expect(sa(61, "resignation").fractionNumerator).toBe(2);
    expect(sa(120, "resignation").payableMinor).toBe(sa(120).fullEntitlementMinor);
  });
});

describe("EOSB fail-closed validation", () => {
  it("rejects invalid wage, months and accounts", () => {
    expect(() => uae(96, 0)).toThrow();
    expect(() => uae(-1)).toThrow();
    expect(() => uae(12.5)).toThrow();
    expect(() =>
      endOfServiceBenefit({
        ...base, jurisdiction: "UAE", termination: "end_of_relationship",
        serviceMonths: 96, monthlyWageMinor: 1_000_000,
        expenseAccount: "2350", provisionAccount: "2350",
      }),
    ).toThrow();
  });
});
