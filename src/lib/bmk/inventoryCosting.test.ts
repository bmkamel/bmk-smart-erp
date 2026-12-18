import { describe, expect, it } from "vitest";
import { assertBalanced } from "./financialEngines";
import {
  allocateLandedCost,
  assessNrv,
  cogsProposal,
  fifoValuation,
  issueFifo,
  issueWeightedAverage,
  nrvReversal,
  nrvReversalProposal,
  nrvWriteDownProposal,
  receiveFifo,
  receiveWeightedAverage,
  type InventoryLayer,
} from "./inventoryCosting";

const dims = { companyId: "co-1", branchId: "br-1" };

// Hand-computed oracle: layer A = 10 units for 100.00, layer B = 10 units
// for 120.00 (money in minor units, quantities in milli-units).
const layerA: InventoryLayer = { id: "A", qtyMilli: 10_000, totalCostMinor: 10_000 };
const layerB: InventoryLayer = { id: "B", qtyMilli: 10_000, totalCostMinor: 12_000 };

describe("FIFO costing (IAS 2)", () => {
  it("issues oldest layers first: 15 units cost 100.00 + 60.00 = 160.00", () => {
    const layers = receiveFifo(receiveFifo([], layerA), layerB);
    const issue = issueFifo(layers, 15_000);
    expect(issue.costMinor).toBe(16_000);
    expect(issue.consumed).toEqual([
      { layerId: "A", qtyMilli: 10_000, costMinor: 10_000 },
      { layerId: "B", qtyMilli: 5_000, costMinor: 6_000 },
    ]);
    expect(issue.remainingLayers).toEqual([{ id: "B", qtyMilli: 5_000, totalCostMinor: 6_000 }]);
    expect(fifoValuation(issue.remainingLayers)).toEqual({
      qtyMilli: 5_000,
      totalCostMinor: 6_000,
    });
  });

  it("conserves cost exactly through rounding: 1.00 over 3 units", () => {
    const layers = [{ id: "C", qtyMilli: 3_000, totalCostMinor: 100 }];
    const first = issueFifo(layers, 1_000);
    expect(first.costMinor).toBe(33); // floor(100 / 3), remainder stays in layer
    expect(first.remainingLayers).toEqual([{ id: "C", qtyMilli: 2_000, totalCostMinor: 67 }]);
    const rest = issueFifo(first.remainingLayers, 2_000);
    expect(rest.costMinor).toBe(67);
    expect(first.costMinor + rest.costMinor).toBe(100);
    expect(rest.remainingLayers).toEqual([]);
  });

  it("fails closed on over-issue, duplicate layers and invalid quantities", () => {
    const layers = receiveFifo([], layerA);
    expect(() => issueFifo(layers, 10_001)).toThrow(/insufficient stock/);
    expect(() => issueFifo(layers, 0)).toThrow();
    expect(() => issueFifo(layers, 1.5)).toThrow();
    expect(() => receiveFifo(layers, layerA)).toThrow(/duplicate layer id/);
    expect(() => receiveFifo([], { id: "X", qtyMilli: 0, totalCostMinor: 0 })).toThrow();
    expect(() => receiveFifo([], { id: "X", qtyMilli: 1_000, totalCostMinor: -1 })).toThrow();
  });
});

describe("moving weighted average (IAS 2)", () => {
  it("re-averages on receipt: 20 units / 220.00, issue 15 = 165.00", () => {
    let state = receiveWeightedAverage({ qtyMilli: 0, totalCostMinor: 0 }, 10_000, 10_000);
    state = receiveWeightedAverage(state, 10_000, 12_000);
    expect(state).toEqual({ qtyMilli: 20_000, totalCostMinor: 22_000 });
    const issue = issueWeightedAverage(state, 15_000);
    expect(issue.costMinor).toBe(16_500); // 15 x 11.00 average
    expect(issue.state).toEqual({ qtyMilli: 5_000, totalCostMinor: 5_500 });
    const rest = issueWeightedAverage(issue.state, 5_000);
    expect(rest.costMinor).toBe(5_500);
    expect(rest.state).toEqual({ qtyMilli: 0, totalCostMinor: 0 });
  });

  it("strands no rounding residue and fails closed on over-issue", () => {
    const state = { qtyMilli: 3_000, totalCostMinor: 100 };
    const first = issueWeightedAverage(state, 1_000);
    expect(first.costMinor).toBe(33);
    expect(first.state).toEqual({ qtyMilli: 2_000, totalCostMinor: 67 });
    expect(() => issueWeightedAverage(state, 3_001)).toThrow(/insufficient stock/);
    expect(() => issueWeightedAverage({ qtyMilli: 0, totalCostMinor: 5 }, 1_000)).toThrow(
      /residual cost/,
    );
  });
});

describe("landed cost capitalisation (IAS 2.11 / 2.16)", () => {
  it("allocates freight + duty by value: 50.00 over 300.00/100.00", () => {
    const result = allocateLandedCost(
      [
        { id: "L1", valueMinor: 30_000 },
        { id: "L2", valueMinor: 10_000 },
      ],
      [
        { category: "freight_in", amountMinor: 4_000 },
        { category: "import_duty", amountMinor: 1_000 },
      ],
    );
    expect(result).toEqual([
      {
        id: "L1",
        valueMinor: 30_000,
        allocatedAdditionalMinor: 3_750,
        landedCostMinor: 33_750,
      },
      {
        id: "L2",
        valueMinor: 10_000,
        allocatedAdditionalMinor: 1_250,
        landedCostMinor: 11_250,
      },
    ]);
  });

  it("largest remainder sums exactly: 1.00 over three equal lines", () => {
    const result = allocateLandedCost(
      [
        { id: "L1", valueMinor: 100 },
        { id: "L2", valueMinor: 100 },
        { id: "L3", valueMinor: 100 },
      ],
      [{ category: "direct_handling", amountMinor: 100 }],
    );
    expect(result.map((r) => r.allocatedAdditionalMinor)).toEqual([34, 33, 33]);
  });

  it("refuses IAS 2.16 expense categories and unknown categories", () => {
    const lines = [{ id: "L1", valueMinor: 10_000 }];
    for (const category of ["abnormal_waste", "storage", "admin_overhead", "selling_cost"]) {
      expect(() => allocateLandedCost(lines, [{ category, amountMinor: 100 }])).toThrow(
        /IAS 2\.16/,
      );
    }
    expect(() => allocateLandedCost(lines, [{ category: "marketing", amountMinor: 100 }])).toThrow(
      /unknown/,
    );
    expect(() =>
      allocateLandedCost(
        [{ id: "L1", valueMinor: 0 }],
        [{ category: "freight_in", amountMinor: 100 }],
      ),
    ).toThrow(/zero-value/);
  });
});

describe("NRV measurement and reversal (IAS 2.9 / 2.33)", () => {
  it("writes down to NRV: cost 120.00, NRV 9.50 x 10 = 95.00", () => {
    const result = assessNrv({
      qtyMilli: 10_000,
      carryingMinor: 12_000,
      estimatedSellingPricePerUnitMinor: 1_100,
      costsToCompletePerUnitMinor: 100,
      costsToSellPerUnitMinor: 50,
    });
    expect(result).toEqual({
      nrvPerUnitMinor: 950,
      nrvTotalMinor: 9_500,
      carryingMinor: 9_500,
      writeDownMinor: 2_500,
    });
  });

  it("never writes up above cost and floors NRV at zero", () => {
    const above = assessNrv({
      qtyMilli: 10_000,
      carryingMinor: 12_000,
      estimatedSellingPricePerUnitMinor: 2_000,
      costsToCompletePerUnitMinor: 0,
      costsToSellPerUnitMinor: 0,
    });
    expect(above.writeDownMinor).toBe(0);
    expect(above.carryingMinor).toBe(12_000);
    const below = assessNrv({
      qtyMilli: 10_000,
      carryingMinor: 12_000,
      estimatedSellingPricePerUnitMinor: 100,
      costsToCompletePerUnitMinor: 500,
      costsToSellPerUnitMinor: 0,
    });
    expect(below.nrvPerUnitMinor).toBe(0);
    expect(below.writeDownMinor).toBe(12_000);
  });

  it("caps reversal at the prior write-down and at original cost", () => {
    const base = { originalCostMinor: 12_000, carryingMinor: 9_500, priorWriteDownMinor: 2_500 };
    expect(nrvReversal({ ...base, nrvTotalMinor: 13_000 })).toBe(2_500);
    expect(nrvReversal({ ...base, nrvTotalMinor: 11_000 })).toBe(1_500);
    expect(nrvReversal({ ...base, nrvTotalMinor: 9_000 })).toBe(0);
    expect(() =>
      nrvReversal({ ...base, priorWriteDownMinor: 3_000, nrvTotalMinor: 13_000 }),
    ).toThrow();
  });
});

describe("journal proposals", () => {
  it("COGS, write-down and reversal proposals are balanced pairs", () => {
    const cogs = cogsProposal("5100", "1300", 16_000, dims);
    expect(() => assertBalanced(cogs)).not.toThrow();
    expect(cogs[0]).toMatchObject({ accountCode: "5100", debitMinor: 16_000 });
    expect(cogs[1]).toMatchObject({ accountCode: "1300", creditMinor: 16_000 });
    expect(() => assertBalanced(nrvWriteDownProposal("5200", "1300", 2_500, dims))).not.toThrow();
    expect(() => assertBalanced(nrvReversalProposal("1300", "5200", 1_500, dims))).not.toThrow();
  });

  it("fails closed on zero amounts and identical accounts", () => {
    expect(() => cogsProposal("5100", "1300", 0, dims)).toThrow();
    expect(() => cogsProposal("5100", "5100", 100, dims)).toThrow();
  });
});
