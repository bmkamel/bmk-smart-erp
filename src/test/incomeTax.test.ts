import { describe, expect, it } from "vitest";
import {
  currentTax,
  taxReconciliation,
  totalTaxExpense,
  type CurrentTaxInput,
} from "@/lib/bmk/incomeTax";

// IAS 12 current-tax / reconciliation acceptance examples. Amounts are
// integer minor units; the 9% rate (900 bps) is an example input only —
// the engine takes the enacted rate from the caller.
const base: CurrentTaxInput = {
  accountingProfitMinor: 100_000_000, // 1,000,000.00
  adjustments: [
    { id: "perm-add", kind: "permanent_add", amountMinor: 5_000_000 },
    { id: "perm-deduct", kind: "permanent_deduct", amountMinor: 2_000_000 },
    { id: "temp-add", kind: "temporary_add", amountMinor: 3_000_000 },
    { id: "temp-deduct", kind: "temporary_deduct", amountMinor: 1_000_000 },
  ],
  lossesCarriedForwardMinor: 8_000_000,
  lossesUtilisedMinor: 5_000_000,
  rateBasisPoints: 900,
  creditsAgainstPayableMinor: 500_000,
  paymentsOnAccountMinor: 6_000_000,
  priorPeriodAdjustmentMinor: 200_000,
  accounts: { taxExpense: "6700", taxPayable: "2700" },
  dimensions: { companyId: "company-1" },
};

describe("current tax engine (IAS 12)", () => {
  it("computes taxable profit, expense and net payable for the acceptance example", () => {
    const result = currentTax(base);
    // 1,000,000 + 30,000 permanent net + 20,000 temporary net = 1,050,000
    // before relief; less 50,000 losses utilised = 1,000,000 taxable.
    expect(result.permanentNetMinor).toBe(3_000_000);
    expect(result.temporaryNetMinor).toBe(2_000_000);
    expect(result.taxableBeforeLossReliefMinor).toBe(105_000_000);
    expect(result.taxableProfitMinor).toBe(100_000_000);
    expect(result.lossesRemainingMinor).toBe(3_000_000);
    expect(result.grossCurrentTaxMinor).toBe(9_000_000); // 90,000.00 at 9%
    expect(result.currentTaxExpenseMinor).toBe(9_200_000); // + prior 2,000
    // Credits/payments settle the payable, never the expense:
    // 92,000 - 5,000 - 60,000 = 27,000 net payable.
    expect(result.netPayableMinor).toBe(2_700_000);
    expect(result.journalProposal).toEqual([
      expect.objectContaining({ accountCode: "6700", debitMinor: 9_200_000 }),
      expect.objectContaining({ accountCode: "2700", creditMinor: 9_200_000 }),
    ]);
  });

  it("a tax loss pays no current tax and excess settlement is a receivable", () => {
    const result = currentTax({
      ...base,
      accountingProfitMinor: -20_000_000,
      adjustments: [],
      lossesUtilisedMinor: 0,
      priorPeriodAdjustmentMinor: 0,
    });
    expect(result.taxableProfitMinor).toBe(-20_000_000);
    expect(result.grossCurrentTaxMinor).toBe(0);
    expect(result.currentTaxExpenseMinor).toBe(0);
    expect(result.netPayableMinor).toBe(-6_500_000); // receivable
    expect(result.journalProposal).toEqual([]);
  });

  it("an over-provision release reverses expense against payable", () => {
    const result = currentTax({
      ...base,
      accountingProfitMinor: 0,
      adjustments: [],
      lossesUtilisedMinor: 0,
      creditsAgainstPayableMinor: 0,
      paymentsOnAccountMinor: 0,
      priorPeriodAdjustmentMinor: -150_000,
    });
    expect(result.currentTaxExpenseMinor).toBe(-150_000);
    expect(result.journalProposal).toEqual([
      expect.objectContaining({ accountCode: "2700", debitMinor: 150_000 }),
      expect.objectContaining({ accountCode: "6700", creditMinor: 150_000 }),
    ]);
  });

  it("caps loss utilisation fail-closed", () => {
    expect(() => currentTax({ ...base, lossesUtilisedMinor: 8_000_001 })).toThrow(
      /carried forward/,
    );
    expect(() =>
      currentTax({
        ...base,
        accountingProfitMinor: 1_000_000,
        adjustments: [],
        lossesUtilisedMinor: 2_000_000,
      }),
    ).toThrow(/before loss relief/);
  });

  it("fails closed on invalid inputs", () => {
    expect(() => currentTax({ ...base, rateBasisPoints: 10_001 })).toThrow();
    expect(() =>
      currentTax({
        ...base,
        adjustments: [
          { id: "x", kind: "permanent_add", amountMinor: -1 },
        ],
      }),
    ).toThrow();
    expect(() =>
      currentTax({
        ...base,
        adjustments: [
          { id: "x", kind: "permanent_add", amountMinor: 1 },
          { id: "x", kind: "permanent_deduct", amountMinor: 1 },
        ],
      }),
    ).toThrow(/duplicate/);
    expect(() =>
      currentTax({ ...base, accounts: { taxExpense: "6700", taxPayable: "6700" } }),
    ).toThrow(/differ/);
  });
});

describe("tax reconciliation and total expense (IAS 12.81 / 12.58)", () => {
  it("reconciles statutory to actual and derives the effective rate", () => {
    // Actual = current 92,000 less deferred benefit 3,700 = 88,300.
    const total = totalTaxExpense({
      currentTaxExpenseMinor: 9_200_000,
      deferredMovementProfitOrLossMinor: 370_000,
    });
    expect(total.deferredTaxExpenseMinor).toBe(-370_000);
    expect(total.totalTaxExpenseMinor).toBe(8_830_000);
    const result = taxReconciliation({
      accountingProfitMinor: 100_000_000,
      statutoryRateBasisPoints: 900,
      items: [
        { id: "permanent", taxEffectMinor: 270_000 },
        { id: "prior-period", taxEffectMinor: 200_000 },
        { id: "other", taxEffectMinor: -640_000 },
      ],
      actualTaxExpenseMinor: total.totalTaxExpenseMinor,
    });
    expect(result.taxAtStatutoryRateMinor).toBe(9_000_000);
    expect(result.explainedTaxExpenseMinor).toBe(8_830_000);
    expect(result.unexplainedMinor).toBe(0);
    expect(result.effectiveRateBasisPoints).toBe(883); // 8.83%
  });

  it("reports an unexplained remainder instead of plugging it", () => {
    const result = taxReconciliation({
      accountingProfitMinor: 100_000_000,
      statutoryRateBasisPoints: 900,
      items: [{ id: "permanent", taxEffectMinor: 270_000 }],
      actualTaxExpenseMinor: 9_500_000,
    });
    expect(result.unexplainedMinor).toBe(230_000);
  });

  it("effective rate is null, not invented, when profit is zero", () => {
    const result = taxReconciliation({
      accountingProfitMinor: 0,
      statutoryRateBasisPoints: 900,
      items: [],
      actualTaxExpenseMinor: 100_000,
    });
    expect(result.effectiveRateBasisPoints).toBeNull();
    expect(result.unexplainedMinor).toBe(100_000);
  });
});
