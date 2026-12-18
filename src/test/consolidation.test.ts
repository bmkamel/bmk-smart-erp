import { describe, expect, it } from "vitest";
import {
  acquisitionAccounting,
  advanceConsolidation,
  consolidationWorksheet,
  dividendElimination,
  equityMethod,
  intercompanyBalanceElimination,
  intercompanyInterestElimination,
  intercompanyMatching,
  intercompanySaleElimination,
  intraGroupAssetTransfer,
  investmentElimination,
  lossOfControlDisposal,
  nciRollForward,
  ownershipChangeWithoutLossOfControl,
  translateForeignOperation,
  type ConsolidationAccounts,
} from "@/lib/bmk/consolidation";

const ACCOUNTS: ConsolidationAccounts = {
  subsidiaryEquity: "3100",
  goodwill: "1710",
  investment: "1720",
  nci: "3200",
  bargainPurchaseGain: "4900",
  intercompanyReceivable: "1410",
  intercompanyPayable: "2410",
  sales: "4100",
  costOfSales: "5100",
  inventory: "1310",
  interestIncome: "4600",
  interestExpense: "5600",
  dividendIncome: "4610",
  dividendsPaid: "3300",
  fixedAssets: "1510",
  depreciationExpense: "6200",
  accumulatedDepreciation: "1520",
  gainOnDisposal: "4620",
};
const DIM = { companyId: "group-1" };
const balanced = (journal: { debitMinor: number; creditMinor: number }[]) =>
  journal.reduce((s, l) => s + l.debitMinor, 0) === journal.reduce((s, l) => s + l.creditMinor, 0);

describe("acquisition accounting (IFRS 3)", () => {
  it("proportionate NCI: 80% for 960,000 over net assets 1,000,000", () => {
    const r = acquisitionAccounting({
      ownershipBps: 8_000,
      considerationMinor: 96_000_000,
      identifiableNetAssetsMinor: 100_000_000,
      nciBasis: "proportionate",
    });
    expect(r.nciMinor).toBe(20_000_000);
    expect(r.goodwillMinor).toBe(16_000_000);
    expect(r.bargainPurchaseGainMinor).toBe(0);
  });

  it("fair-value NCI gives full goodwill", () => {
    const r = acquisitionAccounting({
      ownershipBps: 8_000,
      considerationMinor: 96_000_000,
      identifiableNetAssetsMinor: 100_000_000,
      nciBasis: "fair_value",
      nciFairValueMinor: 25_000_000,
    });
    expect(r.goodwillMinor).toBe(21_000_000);
  });

  it("bargain purchase is a gain, never negative goodwill", () => {
    const r = acquisitionAccounting({
      ownershipBps: 10_000,
      considerationMinor: 80_000_000,
      identifiableNetAssetsMinor: 100_000_000,
      nciBasis: "proportionate",
    });
    expect(r.goodwillMinor).toBe(0);
    expect(r.bargainPurchaseGainMinor).toBe(20_000_000);
    expect(r.nciMinor).toBe(0);
  });

  it("fails closed: control at/below 50% needs a documented basis", () => {
    expect(() =>
      acquisitionAccounting({
        ownershipBps: 4_500,
        considerationMinor: 1,
        identifiableNetAssetsMinor: 1,
        nciBasis: "proportionate",
      }),
    ).toThrow(/control basis/);
    expect(() =>
      acquisitionAccounting({
        ownershipBps: 8_000,
        considerationMinor: 1,
        identifiableNetAssetsMinor: 1,
        nciBasis: "fair_value",
      }),
    ).toThrow(/requires the NCI fair value/);
  });
});

describe("NCI roll-forward (IFRS 10)", () => {
  it("acceptance: 200,000 + 30,000 + 2,000 - 10,000 = 222,000", () => {
    const r = nciRollForward({
      openingMinor: 20_000_000,
      nciBps: 2_000,
      subsidiaryProfitMinor: 15_000_000,
      subsidiaryOciMinor: 1_000_000,
      subsidiaryDividendsMinor: 5_000_000,
    });
    expect(r.shareOfProfitMinor).toBe(3_000_000);
    expect(r.closingMinor).toBe(22_200_000);
  });

  it("losses are attributed even into a debit NCI balance", () => {
    const r = nciRollForward({
      openingMinor: 1_000_000,
      nciBps: 2_000,
      subsidiaryProfitMinor: -10_000_000,
    });
    expect(r.closingMinor).toBe(-1_000_000);
  });
});

describe("eliminations", () => {
  it("investment against equity recognises goodwill and NCI, balanced", () => {
    const acquisition = acquisitionAccounting({
      ownershipBps: 8_000,
      considerationMinor: 96_000_000,
      identifiableNetAssetsMinor: 100_000_000,
      nciBasis: "proportionate",
    });
    const journal = investmentElimination({
      subsidiaryEquityAtAcquisitionMinor: 100_000_000,
      acquisition,
      accounts: ACCOUNTS,
      dimensions: DIM,
    });
    expect(balanced(journal)).toBe(true);
    expect(journal.find((l) => l.accountCode === "1710")?.debitMinor).toBe(16_000_000);
    expect(journal.find((l) => l.accountCode === "1720")?.creditMinor).toBe(96_000_000);
    expect(journal.find((l) => l.accountCode === "3200")?.creditMinor).toBe(20_000_000);
  });

  it("intercompany balance mismatch is reported, never plugged", () => {
    const r = intercompanyBalanceElimination({
      receivableMinor: 30_000_000,
      payableMinor: 29_500_000,
      accounts: ACCOUNTS,
      dimensions: DIM,
    });
    expect(r.eliminatedMinor).toBe(29_500_000);
    expect(r.differenceMinor).toBe(500_000);
    expect(balanced(r.journal)).toBe(true);
  });

  it("intercompany sale: unrealised profit 40,000; upstream NCI bears 8,000", () => {
    const down = intercompanySaleElimination({
      saleMinor: 50_000_000,
      marginBps: 2_000,
      unsoldBps: 4_000,
      direction: "downstream",
      accounts: ACCOUNTS,
      dimensions: DIM,
    });
    expect(down.unrealisedProfitMinor).toBe(4_000_000);
    expect(down.nciShareOfUnrealisedMinor).toBe(0);
    expect(balanced(down.journal)).toBe(true);
    const up = intercompanySaleElimination({
      saleMinor: 50_000_000,
      marginBps: 2_000,
      unsoldBps: 4_000,
      direction: "upstream",
      nciBps: 2_000,
      accounts: ACCOUNTS,
      dimensions: DIM,
    });
    expect(up.nciShareOfUnrealisedMinor).toBe(800_000);
    expect(() =>
      intercompanySaleElimination({
        saleMinor: 1,
        marginBps: 2_000,
        unsoldBps: 4_000,
        direction: "upstream",
        accounts: ACCOUNTS,
        dimensions: DIM,
      }),
    ).toThrow(/requires the subsidiary NCI share/);
  });

  it("interest and dividend eliminations balance; NCI dividend stays real", () => {
    expect(
      balanced(
        intercompanyInterestElimination({
          interestMinor: 1_200_000,
          accounts: ACCOUNTS,
          dimensions: DIM,
        }),
      ),
    ).toBe(true);
    const div = dividendElimination({
      subsidiaryDividendsMinor: 5_000_000,
      ownershipBps: 8_000,
      accounts: ACCOUNTS,
      dimensions: DIM,
    });
    expect(div.parentShareMinor).toBe(4_000_000);
    expect(div.nciShareMinor).toBe(1_000_000);
    expect(balanced(div.journal)).toBe(true);
  });

  it("asset transfer profit releases through excess depreciation", () => {
    const r = intraGroupAssetTransfer({
      transferPriceMinor: 16_000_000,
      carryingAmountMinor: 10_000_000,
      remainingLifeYears: 5,
      yearsElapsed: 1,
      accounts: ACCOUNTS,
      dimensions: DIM,
    });
    expect(r.unrealisedProfitMinor).toBe(6_000_000);
    expect(r.excessDepreciationPerYearMinor).toBe(1_200_000);
    expect(r.remainingUnrealisedMinor).toBe(4_800_000);
    expect(balanced(r.journal)).toBe(true);
    const done = intraGroupAssetTransfer({
      transferPriceMinor: 16_000_000,
      carryingAmountMinor: 10_000_000,
      remainingLifeYears: 5,
      yearsElapsed: 5,
      accounts: ACCOUNTS,
      dimensions: DIM,
    });
    expect(done.remainingUnrealisedMinor).toBe(0);
  });
});

describe("foreign operation translation (IAS 21)", () => {
  it("acceptance: CTA 48,250 split parent/NCI", () => {
    const r = translateForeignOperation({
      assetsFcMinor: 200_000_000,
      liabilitiesFcMinor: 80_000_000,
      openingEquityFcMinor: 90_000_000,
      profitFcMinor: 35_000_000,
      dividendsFcMinor: 5_000_000,
      closingRateMicro: 250_000,
      averageRateMicro: 240_000,
      historicalRateMicro: 200_000,
      dividendRateMicro: 245_000,
      nciBps: 2_000,
    });
    expect(r.netAssetsMinor).toBe(30_000_000);
    expect(r.openingEquityMinor).toBe(18_000_000);
    expect(r.profitMinor).toBe(8_400_000);
    expect(r.dividendsMinor).toBe(1_225_000);
    expect(r.ctaMinor).toBe(4_825_000);
    expect(r.ctaNciMinor).toBe(965_000);
    expect(r.ctaParentMinor).toBe(3_860_000);
  });

  it("fails closed when the FC balance sheet does not balance", () => {
    expect(() =>
      translateForeignOperation({
        assetsFcMinor: 100,
        liabilitiesFcMinor: 0,
        openingEquityFcMinor: 90,
        profitFcMinor: 0,
        closingRateMicro: 250_000,
        averageRateMicro: 240_000,
        historicalRateMicro: 200_000,
      }),
    ).toThrow(/does not balance in FC/);
  });
});

describe("equity method (IAS 28)", () => {
  it("acceptance: 400,000 + 60,000 - 15,000 - 20,000 = 425,000", () => {
    const r = equityMethod({
      openingCarryingMinor: 40_000_000,
      ownershipBps: 3_000,
      associateProfitMinor: 20_000_000,
      dividendsReceivedMinor: 1_500_000,
      impairmentMinor: 2_000_000,
    });
    expect(r.shareOfProfitMinor).toBe(6_000_000);
    expect(r.closingCarryingMinor).toBe(42_500_000);
  });

  it("losses stop at zero; unrecognised losses absorb later profits", () => {
    const loss = equityMethod({
      openingCarryingMinor: 3_000_000,
      ownershipBps: 3_000,
      associateProfitMinor: -16_666_667,
    });
    expect(loss.closingCarryingMinor).toBe(0);
    expect(loss.unrecognisedLossesCarriedForwardMinor).toBe(2_000_000);
    const recovery = equityMethod({
      openingCarryingMinor: 0,
      ownershipBps: 3_000,
      associateProfitMinor: 8_333_333,
      unrecognisedLossesBroughtForwardMinor: loss.unrecognisedLossesCarriedForwardMinor,
    });
    expect(recovery.recognisedProfitMinor).toBe(500_000);
    expect(recovery.closingCarryingMinor).toBe(500_000);
    expect(recovery.unrecognisedLossesCarriedForwardMinor).toBe(0);
  });

  it("impairment beyond carrying amount fails closed", () => {
    expect(() =>
      equityMethod({
        openingCarryingMinor: 100,
        ownershipBps: 3_000,
        associateProfitMinor: 0,
        impairmentMinor: 200,
      }),
    ).toThrow(/cannot exceed the carrying amount/);
  });
});

describe("ownership changes and disposal (IFRS 10)", () => {
  it("buying more without losing control is an equity transaction", () => {
    const r = ownershipChangeWithoutLossOfControl({
      considerationMinor: 18_000_000,
      nciCarryingAcquiredMinor: 11_000_000,
    });
    expect(r.nciAdjustmentMinor).toBe(-11_000_000);
    expect(r.parentEquityDifferenceMinor).toBe(7_000_000);
  });

  it("loss of control: gain 182,000 with retained interest at fair value", () => {
    const r = lossOfControlDisposal({
      proceedsMinor: 110_000_000,
      retainedInterestFairValueMinor: 26_000_000,
      netAssetsDerecognisedMinor: 140_000_000,
      nciDerecognisedMinor: 22_200_000,
    });
    expect(r.gainMinor).toBe(18_200_000);
    expect(r.retainedInterestMinor).toBe(26_000_000);
  });
});

describe("worksheet, matching and controls", () => {
  it("worksheet aggregates entities and eliminations and balances", () => {
    const r = consolidationWorksheet({
      entities: [
        {
          entityId: "parent",
          lines: [
            { accountCode: "1720", debitMinor: 96_000_000, creditMinor: 0 },
            { accountCode: "1410", debitMinor: 30_000_000, creditMinor: 0 },
            { accountCode: "4100", debitMinor: 0, creditMinor: 50_000_000 },
            { accountCode: "3000", debitMinor: 0, creditMinor: 76_000_000 },
          ],
        },
        {
          entityId: "sub",
          lines: [
            { accountCode: "1310", debitMinor: 100_000_000, creditMinor: 0 },
            { accountCode: "5100", debitMinor: 40_000_000, creditMinor: 0 },
            { accountCode: "2410", debitMinor: 0, creditMinor: 30_000_000 },
            { accountCode: "3100", debitMinor: 0, creditMinor: 100_000_000 },
            { accountCode: "4100", debitMinor: 0, creditMinor: 10_000_000 },
          ],
        },
      ],
      eliminations: [
        investmentElimination({
          subsidiaryEquityAtAcquisitionMinor: 100_000_000,
          acquisition: acquisitionAccounting({
            ownershipBps: 8_000,
            considerationMinor: 96_000_000,
            identifiableNetAssetsMinor: 100_000_000,
            nciBasis: "proportionate",
          }),
          accounts: ACCOUNTS,
          dimensions: DIM,
        }),
        intercompanyBalanceElimination({
          receivableMinor: 30_000_000,
          payableMinor: 30_000_000,
          accounts: ACCOUNTS,
          dimensions: DIM,
        }).journal,
        intercompanySaleElimination({
          saleMinor: 50_000_000,
          marginBps: 2_000,
          unsoldBps: 4_000,
          direction: "downstream",
          accounts: ACCOUNTS,
          dimensions: DIM,
        }).journal,
      ],
    });
    expect(r.consolidatedDebitMinor).toBe(r.consolidatedCreditMinor);
    const byAccount = new Map(r.consolidated.map((l) => [l.accountCode, l]));
    expect(byAccount.get("1710")?.debitMinor).toBe(16_000_000); // goodwill
    expect(byAccount.get("3200")?.creditMinor).toBe(20_000_000); // NCI
    expect(byAccount.get("1410")).toBeUndefined(); // IC receivable eliminated
    expect(byAccount.get("1310")?.debitMinor).toBe(96_000_000); // inventory net of URP
    expect(byAccount.get("1720")).toBeUndefined(); // investment eliminated
  });

  it("worksheet fails closed on duplicate or unbalanced entities", () => {
    const entity = {
      entityId: "a",
      lines: [
        { accountCode: "1000", debitMinor: 100, creditMinor: 0 },
        { accountCode: "3000", debitMinor: 0, creditMinor: 100 },
      ],
    };
    expect(() => consolidationWorksheet({ entities: [entity, entity], eliminations: [] })).toThrow(
      /duplicate entity/,
    );
    expect(() =>
      consolidationWorksheet({
        entities: [
          entity,
          { entityId: "b", lines: [{ accountCode: "1000", debitMinor: 100, creditMinor: 0 }] },
        ],
        eliminations: [],
      }),
    ).toThrow(/not balanced/);
  });

  it("matching lists differences with both sides, tolerance respected", () => {
    const r = intercompanyMatching({
      toleranceMinor: 100,
      pairs: [
        {
          pairId: "IC-1",
          entityA: "parent",
          entityB: "sub",
          receivableMinor: 30_000_000,
          payableMinor: 30_000_000,
        },
        {
          pairId: "IC-2",
          entityA: "parent",
          entityB: "sub2",
          receivableMinor: 5_000_000,
          payableMinor: 4_500_000,
        },
        {
          pairId: "IC-3",
          entityA: "sub",
          entityB: "sub2",
          receivableMinor: 1_000_050,
          payableMinor: 1_000_000,
        },
      ],
    });
    expect(r.matched.map((p) => p.pairId)).toEqual(["IC-1", "IC-3"]);
    expect(r.differences[0]?.differenceMinor).toBe(500_000);
    expect(r.totalDifferenceMinor).toBe(500_000);
  });

  it("controls enforce preparer/reviewer/approver/publisher separation", () => {
    let c = advanceConsolidation({ status: "draft" }, "group-preparer");
    expect(c.status).toBe("matched");
    expect(() => advanceConsolidation(c, "group-preparer")).toThrow(/cannot review/);
    c = advanceConsolidation(c, "group-reviewer");
    expect(() => advanceConsolidation(c, "group-preparer")).toThrow(/cannot approve/);
    c = advanceConsolidation(c, "cfo");
    expect(() => advanceConsolidation(c, "cfo")).toThrow(/cannot publish/);
    c = advanceConsolidation(c, "group-publisher");
    expect(c.status).toBe("published");
    expect(() => advanceConsolidation(c, "anyone")).toThrow(/cannot advance/);
  });
});
