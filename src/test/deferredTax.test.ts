import { describe, expect, it } from "vitest";
import { deferredTax, type DeferredTaxInput } from "@/lib/bmk/deferredTax";

// IAS 12 acceptance examples. Amounts are integer minor units; the 9% rate
// (900 bps) mirrors the UAE federal corporate tax headline rate as an
// example input only — the engine takes the enacted rate from the caller.
const base: DeferredTaxInput = {
  items: [],
  offset: {
    legallyEnforceableRight: true,
    sameTaxAuthority: true,
    sameTaxableEntity: true,
  },
  accounts: {
    deferredTaxAsset: "1750",
    deferredTaxLiability: "2750",
    taxExpense: "6700",
    oci: "3900",
    equity: "3200",
  },
  dimensions: { companyId: "company-1" },
};

describe("deferred tax engine (IAS 12)", () => {
  it("taxable asset difference creates a DTL; deductible liability creates a DTA", () => {
    const result = deferredTax({
      ...base,
      items: [
        // PPE carrying 1,000,000.00, tax base 600,000.00 -> DTL 36,000.00.
        {
          id: "ppe",
          kind: "asset",
          carryingMinor: 100_000_000,
          taxBaseMinor: 60_000_000,
          rateBasisPoints: 900,
          origin: "profit_or_loss",
        },
        // Provision carrying 500,000.00, tax base nil -> DTA 45,000.00.
        {
          id: "provision",
          kind: "liability",
          carryingMinor: 50_000_000,
          taxBaseMinor: 0,
          rateBasisPoints: 900,
          origin: "profit_or_loss",
        },
      ],
    });
    expect(result.grossDeferredTaxLiabilityMinor).toBe(3_600_000);
    expect(result.grossDeferredTaxAssetMinor).toBe(4_500_000);
    expect(result.offsetApplied).toBe(true);
    expect(result.presentedDeferredTaxAssetMinor).toBe(900_000);
    expect(result.presentedDeferredTaxLiabilityMinor).toBe(0);
    const debit = result.journalProposal.reduce((s, l) => s + l.debitMinor, 0);
    const credit = result.journalProposal.reduce((s, l) => s + l.creditMinor, 0);
    expect(debit).toBe(credit);
    expect(debit).toBeGreaterThan(0);
  });

  it("presents gross when any IAS 12.74 offset condition fails", () => {
    const result = deferredTax({
      ...base,
      offset: {
        legallyEnforceableRight: true,
        sameTaxAuthority: false,
        sameTaxableEntity: true,
      },
      items: [
        {
          id: "ppe",
          kind: "asset",
          carryingMinor: 100_000_000,
          taxBaseMinor: 60_000_000,
          rateBasisPoints: 900,
          origin: "profit_or_loss",
        },
        {
          id: "provision",
          kind: "liability",
          carryingMinor: 50_000_000,
          taxBaseMinor: 0,
          rateBasisPoints: 900,
          origin: "profit_or_loss",
        },
      ],
    });
    expect(result.offsetApplied).toBe(false);
    expect(result.presentedDeferredTaxAssetMinor).toBe(4_500_000);
    expect(result.presentedDeferredTaxLiabilityMinor).toBe(3_600_000);
  });

  it("caps DTA recognition at probable future taxable profit and reports the rest", () => {
    const result = deferredTax({
      ...base,
      probableFutureTaxableProfitMinor: 20_000_000,
      unusedLossesMinor: 30_000_000,
      lossRateBasisPoints: 900,
      items: [
        {
          id: "provision",
          kind: "liability",
          carryingMinor: 50_000_000,
          taxBaseMinor: 0,
          rateBasisPoints: 900,
          origin: "profit_or_loss",
        },
      ],
    });
    // Cap 200,000.00 of profit absorbs part of the 500,000.00 deductible
    // difference first: DTA 18,000.00; losses get nothing.
    expect(result.grossDeferredTaxAssetMinor).toBe(1_800_000);
    expect(result.unrecognisedDeferredTaxAssetMinor).toBe(4_500_000 - 1_800_000 + 2_700_000);
    const losses = result.items.find((i) => i.id === "unused-tax-losses");
    expect(losses?.recognisedMinor).toBe(0);
    expect(losses?.unrecognisedMinor).toBe(2_700_000);
  });

  it("excludes initial-recognition-exempt differences but discloses them", () => {
    const result = deferredTax({
      ...base,
      items: [
        {
          id: "goodwill",
          kind: "asset",
          carryingMinor: 80_000_000,
          taxBaseMinor: 0,
          rateBasisPoints: 900,
          origin: "profit_or_loss",
          exemptInitialRecognition: true,
        },
      ],
    });
    expect(result.grossDeferredTaxLiabilityMinor).toBe(0);
    expect(result.exemptDifferenceMinor).toBe(80_000_000);
    expect(result.items[0]?.classification).toBe("exempt");
    expect(result.journalProposal).toEqual([]);
  });

  it("splits movement by origin and refuses OCI movement without an OCI account", () => {
    const input: DeferredTaxInput = {
      ...base,
      items: [
        {
          id: "revaluation",
          kind: "asset",
          carryingMinor: 200_000_000,
          taxBaseMinor: 120_000_000,
          rateBasisPoints: 900,
          origin: "oci",
        },
      ],
    };
    const result = deferredTax(input);
    expect(result.movementByOriginMinor.oci).toBe(-7_200_000);
    expect(result.movementByOriginMinor.profit_or_loss).toBe(0);
    expect(result.journalProposal).toContainEqual(
      expect.objectContaining({ accountCode: "3900", debitMinor: 7_200_000 }),
    );
    const accountsWithoutOci = { ...base.accounts };
    delete accountsWithoutOci.oci;
    expect(() => deferredTax({ ...input, accounts: accountsWithoutOci })).toThrow(/oci/);
  });

  it("a DTL decrease debits the DTL account, not the DTA account", () => {
    const result = deferredTax({
      ...base,
      opening: {
        grossDeferredTaxAssetMinor: 0,
        grossDeferredTaxLiabilityMinor: 3_600_000,
        netByOriginMinor: { profit_or_loss: -3_600_000, oci: 0, equity: 0 },
      },
      items: [
        {
          id: "ppe",
          kind: "asset",
          carryingMinor: 80_000_000,
          taxBaseMinor: 60_000_000,
          rateBasisPoints: 900,
          origin: "profit_or_loss",
        },
      ],
    });
    // Closing DTL 18,000.00; movement +18,000.00 benefit.
    expect(result.journalProposal).toContainEqual(
      expect.objectContaining({ accountCode: "2750", debitMinor: 1_800_000 }),
    );
    expect(result.journalProposal).toContainEqual(
      expect.objectContaining({ accountCode: "6700", creditMinor: 1_800_000 }),
    );
    expect(result.journalProposal.some((l) => l.accountCode === "1750")).toBe(false);
  });

  it("fails closed on invalid inputs", () => {
    expect(() =>
      deferredTax({
        ...base,
        items: [
          {
            id: "x",
            kind: "asset",
            carryingMinor: -1,
            taxBaseMinor: 0,
            rateBasisPoints: 900,
            origin: "profit_or_loss",
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      deferredTax({
        ...base,
        items: [
          {
            id: "x",
            kind: "asset",
            carryingMinor: 100,
            taxBaseMinor: 0,
            rateBasisPoints: 10_001,
            origin: "profit_or_loss",
          },
        ],
      }),
    ).toThrow();
    expect(() => deferredTax({ ...base, unusedLossesMinor: 100 })).toThrow(/lossRate/);
    expect(() =>
      deferredTax({
        ...base,
        opening: {
          grossDeferredTaxAssetMinor: 100,
          grossDeferredTaxLiabilityMinor: 0,
          netByOriginMinor: { profit_or_loss: 0, oci: 0, equity: 0 },
        },
      }),
    ).toThrow(/opening/);
  });
});
