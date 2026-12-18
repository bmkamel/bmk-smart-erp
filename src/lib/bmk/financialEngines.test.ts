import { describe, expect, it } from "vitest";
import {
  accrualReversalPeriod,
  allocateByWeights,
  allocateTransactionPrice,
  assertBalanced,
  balancedPair,
  constrainedVariableConsideration,
  contractBalance,
  cumulativeRevenue,
  expectedCreditLoss,
  periodRevenue,
  prepaidAmortizationProposal,
  prepaidSchedule,
  provisionClosing,
  settleAccrual,
  type PrepaidContract,
} from "./financialEngines";

const dims = { companyId: "co-1", branchId: "br-1" };

const prepaid: PrepaidContract = {
  id: "pp-1",
  kind: "prepaid_expense",
  totalMinor: 12_000_000, // 120,000.00 in minor units
  startPeriod: "2027-01",
  months: 12,
  controlAccount: "1400",
  recognitionAccount: "6100",
  dimensions: dims,
};

describe("allocation core", () => {
  it("splits exactly with largest remainder and deterministic ties", () => {
    expect(allocateByWeights(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateByWeights(10, [2, 3, 5])).toEqual([2, 3, 5]);
    expect(allocateByWeights(0, [1, 2])).toEqual([0, 0]);
  });

  it("fails closed on invalid weights", () => {
    expect(() => allocateByWeights(100, [])).toThrow();
    expect(() => allocateByWeights(100, [0, 0])).toThrow();
    expect(() => allocateByWeights(-1, [1])).toThrow();
    expect(() => allocateByWeights(100, [1.5])).toThrow();
  });

  it("balanced pair requires distinct accounts and balances", () => {
    const lines = balancedPair("6100", "1400", 500, dims);
    expect(() => assertBalanced(lines)).not.toThrow();
    expect(() => balancedPair("6100", "6100", 500, dims)).toThrow();
    expect(() => balancedPair("6100", "1400", 0, dims)).toThrow();
  });
});

describe("prepaid engine", () => {
  it("acceptance: 120,000 over 12 months = 10,000 monthly, sum = total", () => {
    const schedule = prepaidSchedule(prepaid);
    expect(schedule).toHaveLength(12);
    expect(schedule.every((e) => e.amountMinor === 1_000_000)).toBe(true);
    expect(schedule.reduce((s, e) => s + e.amountMinor, 0)).toBe(prepaid.totalMinor);
    expect(schedule[11]?.remainingMinor).toBe(0);
    expect(schedule[0]?.period).toBe("2027-01");
    expect(schedule[11]?.period).toBe("2027-12");
  });

  it("rounding remainder lands in the schedule and still sums to total", () => {
    const odd = { ...prepaid, totalMinor: 100, months: 3 };
    const amounts = prepaidSchedule(odd).map((e) => e.amountMinor);
    expect(amounts.reduce((s, a) => s + a, 0)).toBe(100);
    expect(amounts).toEqual([34, 33, 33]);
  });

  it("expense proposal is Dr expense / Cr prepaid and balanced", () => {
    const { entry, lines } = prepaidAmortizationProposal(prepaid, "2027-03");
    expect(entry.idempotencyKey).toBe("prepaid:pp-1:2027-03");
    expect(lines[0]).toMatchObject({ accountCode: "6100", debitMinor: 1_000_000 });
    expect(lines[1]).toMatchObject({ accountCode: "1400", creditMinor: 1_000_000 });
    expect(lines[0]?.companyId).toBe("co-1");
  });

  it("deferred revenue proposal reverses the direction", () => {
    const deferred: PrepaidContract = {
      ...prepaid,
      kind: "deferred_revenue",
      controlAccount: "2400",
      recognitionAccount: "4100",
    };
    const { lines } = prepaidAmortizationProposal(deferred, "2027-01");
    expect(lines[0]).toMatchObject({ accountCode: "2400", debitMinor: 1_000_000 });
    expect(lines[1]).toMatchObject({ accountCode: "4100", creditMinor: 1_000_000 });
  });

  it("fails closed: closed period, outside schedule, duplicate run", () => {
    expect(() =>
      prepaidAmortizationProposal(prepaid, "2027-01", { closedPeriods: ["2027-01"] }),
    ).toThrow(/closed/);
    expect(() => prepaidAmortizationProposal(prepaid, "2028-01")).toThrow(/outside/);
    expect(() =>
      prepaidAmortizationProposal(prepaid, "2027-01", {
        alreadyRunKeys: ["prepaid:pp-1:2027-01"],
      }),
    ).toThrow(/already/);
    expect(() => prepaidAmortizationProposal(prepaid, "2027-13")).toThrow();
  });
});

describe("accrual / provision engine", () => {
  it("IAS 37 roll-forward: opening + charged - used - released + unwind", () => {
    expect(
      provisionClosing({
        openingMinor: 1000,
        chargedMinor: 500,
        usedMinor: 200,
        releasedMinor: 100,
        discountUnwindMinor: 30,
      }),
    ).toBe(1230);
    expect(() =>
      provisionClosing({
        openingMinor: 100,
        chargedMinor: 0,
        usedMinor: 200,
        releasedMinor: 0,
        discountUnwindMinor: 0,
      }),
    ).toThrow(/negative/);
  });

  it("settlement exposes the estimate difference to P&L", () => {
    expect(settleAccrual(1000, 1150)).toEqual({
      derecogniseMinor: 1000,
      paidMinor: 1150,
      differenceMinor: 150,
    });
    expect(settleAccrual(1000, 900).differenceMinor).toBe(-100);
    expect(settleAccrual(1000, 1000).differenceMinor).toBe(0);
  });

  it("ECL = exposure x PD x LGD, inputs mandatory and bounded", () => {
    // 1,000,000 exposure, PD 2%, LGD 45% -> 9,000
    expect(expectedCreditLoss(1_000_000, 200, 4500)).toBe(9000);
    expect(expectedCreditLoss(1_000_000, 0, 4500)).toBe(0);
    expect(() => expectedCreditLoss(1_000_000, 10001, 4500)).toThrow();
    expect(() => expectedCreditLoss(-1, 200, 4500)).toThrow();
  });

  it("auto-reversal happens once, next open period only", () => {
    expect(accrualReversalPeriod("2027-12", false)).toBe("2028-01");
    expect(() => accrualReversalPeriod("2027-12", true)).toThrow(/already/);
    expect(() => accrualReversalPeriod("2027-12", false, ["2028-01"])).toThrow(/closed/);
  });
});

describe("revenue engine (IFRS 15)", () => {
  const obligations = [
    { id: "equipment", standalonePriceMinor: 800_000, satisfied: "point_in_time" as const },
    { id: "service", standalonePriceMinor: 400_000, satisfied: "over_time" as const },
  ];

  it("allocates by relative standalone price and sums to the price", () => {
    const allocated = allocateTransactionPrice(1_000_000, obligations);
    expect(allocated.reduce((s, o) => s + o.allocatedMinor, 0)).toBe(1_000_000);
    expect(allocated[0]?.allocatedMinor).toBe(666_667);
    expect(allocated[1]?.allocatedMinor).toBe(333_333);
    expect(() => allocateTransactionPrice(100, [])).toThrow();
    expect(() => allocateTransactionPrice(100, [obligations[0]!, obligations[0]!])).toThrow(
      /unique/,
    );
  });

  it("recognition is capped at the allocated amount", () => {
    expect(cumulativeRevenue(333_333, 5000)).toBe(166_667);
    expect(cumulativeRevenue(333_333, 10000)).toBe(333_333);
    expect(() => cumulativeRevenue(100, 10001)).toThrow();
    expect(periodRevenue(120_000, 2500, 5000)).toBe(30_000);
    expect(() => periodRevenue(120_000, 5000, 2500)).toThrow(/backwards/);
  });

  it("contract asset / liability from recognised vs billed", () => {
    expect(contractBalance(500, 300)).toEqual({
      contractAssetMinor: 200,
      contractLiabilityMinor: 0,
    });
    expect(contractBalance(300, 500)).toEqual({
      contractAssetMinor: 0,
      contractLiabilityMinor: 200,
    });
    expect(contractBalance(500, 500)).toEqual({
      contractAssetMinor: 0,
      contractLiabilityMinor: 0,
    });
  });

  it("variable consideration is constrained with a mandatory rationale", () => {
    expect(constrainedVariableConsideration(1000, 700, "history of concessions")).toBe(700);
    expect(() => constrainedVariableConsideration(1000, 1100, "x")).toThrow(/exceed/);
    expect(() => constrainedVariableConsideration(1000, 700, "  ")).toThrow(/rationale/);
  });
});
