/**
 * Executable inventory costing engine (IAS 2), completing the executable
 * accounting seeds (#337) and financial engines (#338) with the inventory
 * cost formulas the Blueprint requires: FIFO layers, moving weighted
 * average, landed-cost capitalisation, and measurement at the lower of
 * cost and net realisable value (NRV) with capped write-down reversal.
 *
 * Pure calculation core: quantities are integer milli-units (1000 = 1 unit)
 * and money is integer minor units, so no float ever enters a valuation.
 * Proportional layer consumption uses exact integer arithmetic and always
 * conserves total cost (issued + remaining = received). This module never
 * posts: journal proposals go through the governed posting path
 * (per-company policy, Maker/Checker/Poster or direct) and the server
 * (RPC/RLS/audit) remains the authority. No migration, no live-DB change
 * and no screen accompany this code; RTM stays 0/106, Blueprint stays
 * review_candidate, and no live capability is claimed from these functions.
 */
import { balancedPair, type Dimensions, type JournalLineProposal } from "./financialEngines";

export type InventoryLayer = {
  id: string;
  /** Remaining quantity in milli-units (1000 = 1 unit). */
  qtyMilli: number;
  /** Remaining total cost of the layer in integer minor units. */
  totalCostMinor: number;
};

export type LayerConsumption = {
  layerId: string;
  qtyMilli: number;
  costMinor: number;
};

export type IssueResult = {
  costMinor: number;
  consumed: LayerConsumption[];
  remainingLayers: InventoryLayer[];
};

export type WeightedAverageState = {
  qtyMilli: number;
  totalCostMinor: number;
};

function assertQty(value: number, name: string, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(
      `${name} must be a ${allowZero ? "non-negative" : "positive"} integer milli-quantity`,
    );
  }
}

function assertMinor(value: number, name: string, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer minor`);
  }
}

function assertLayer(layer: InventoryLayer): void {
  if (!layer.id) throw new Error("layer id is required");
  assertQty(layer.qtyMilli, "layer.qtyMilli");
  assertMinor(layer.totalCostMinor, "layer.totalCostMinor", true);
}

/**
 * Exact proportional share of a layer's cost for `takeMilli` of its
 * quantity. Floor division keeps the rounding remainder inside the layer,
 * so issued + remaining always equals the received cost exactly; taking
 * the whole layer takes its whole remaining cost.
 */
function proportionalCost(layer: InventoryLayer, takeMilli: number): number {
  if (takeMilli === layer.qtyMilli) return layer.totalCostMinor;
  const cost = (BigInt(layer.totalCostMinor) * BigInt(takeMilli)) / BigInt(layer.qtyMilli);
  return Number(cost);
}

/** Append a receipt as a new FIFO layer; layer ids must be unique. */
export function receiveFifo(
  layers: readonly InventoryLayer[],
  layer: InventoryLayer,
): InventoryLayer[] {
  assertLayer(layer);
  for (const existing of layers) {
    assertLayer(existing);
    if (existing.id === layer.id) throw new Error(`duplicate layer id: ${layer.id}`);
  }
  return [...layers.map((l) => ({ ...l })), { ...layer }];
}

export function fifoValuation(layers: readonly InventoryLayer[]): WeightedAverageState {
  let qtyMilli = 0;
  let totalCostMinor = 0;
  for (const layer of layers) {
    assertLayer(layer);
    qtyMilli += layer.qtyMilli;
    totalCostMinor += layer.totalCostMinor;
  }
  if (!Number.isSafeInteger(qtyMilli) || !Number.isSafeInteger(totalCostMinor)) {
    throw new Error("inventory valuation exceeds safe integer range");
  }
  return { qtyMilli, totalCostMinor };
}

/**
 * Issue quantity oldest-layer-first (IAS 2 FIFO). Fails closed when the
 * issue exceeds stock on hand: negative inventory is never produced.
 */
export function issueFifo(layers: readonly InventoryLayer[], qtyMilli: number): IssueResult {
  assertQty(qtyMilli, "qtyMilli");
  const onHand = fifoValuation(layers);
  if (qtyMilli > onHand.qtyMilli) {
    throw new Error(
      `insufficient stock: requested ${qtyMilli} milli-units, on hand ${onHand.qtyMilli}`,
    );
  }
  let remainingToIssue = qtyMilli;
  let costMinor = 0;
  const consumed: LayerConsumption[] = [];
  const remainingLayers: InventoryLayer[] = [];
  for (const layer of layers) {
    if (remainingToIssue === 0) {
      remainingLayers.push({ ...layer });
      continue;
    }
    const take = Math.min(layer.qtyMilli, remainingToIssue);
    const cost = proportionalCost(layer, take);
    consumed.push({ layerId: layer.id, qtyMilli: take, costMinor: cost });
    costMinor += cost;
    remainingToIssue -= take;
    if (take < layer.qtyMilli) {
      remainingLayers.push({
        id: layer.id,
        qtyMilli: layer.qtyMilli - take,
        totalCostMinor: layer.totalCostMinor - cost,
      });
    }
  }
  return { costMinor, consumed, remainingLayers };
}

function assertState(state: WeightedAverageState): void {
  assertQty(state.qtyMilli, "state.qtyMilli", true);
  assertMinor(state.totalCostMinor, "state.totalCostMinor", true);
  if (state.qtyMilli === 0 && state.totalCostMinor !== 0) {
    throw new Error("zero quantity cannot carry residual cost");
  }
}

/** Moving weighted average (IAS 2): a receipt re-averages the pool. */
export function receiveWeightedAverage(
  state: WeightedAverageState,
  qtyMilli: number,
  totalCostMinor: number,
): WeightedAverageState {
  assertState(state);
  assertQty(qtyMilli, "qtyMilli");
  assertMinor(totalCostMinor, "totalCostMinor", true);
  const next = {
    qtyMilli: state.qtyMilli + qtyMilli,
    totalCostMinor: state.totalCostMinor + totalCostMinor,
  };
  if (!Number.isSafeInteger(next.qtyMilli) || !Number.isSafeInteger(next.totalCostMinor)) {
    throw new Error("inventory valuation exceeds safe integer range");
  }
  return next;
}

/**
 * Issue at the current weighted average. A full issue takes the whole
 * remaining cost, so no rounding residue is stranded at zero quantity.
 */
export function issueWeightedAverage(
  state: WeightedAverageState,
  qtyMilli: number,
): { costMinor: number; state: WeightedAverageState } {
  assertState(state);
  assertQty(qtyMilli, "qtyMilli");
  if (qtyMilli > state.qtyMilli) {
    throw new Error(
      `insufficient stock: requested ${qtyMilli} milli-units, on hand ${state.qtyMilli}`,
    );
  }
  const costMinor =
    qtyMilli === state.qtyMilli
      ? state.totalCostMinor
      : Number((BigInt(state.totalCostMinor) * BigInt(qtyMilli)) / BigInt(state.qtyMilli));
  return {
    costMinor,
    state: {
      qtyMilli: state.qtyMilli - qtyMilli,
      totalCostMinor: state.totalCostMinor - costMinor,
    },
  };
}

/** IAS 2.11: costs included in the cost of inventories. */
export const CAPITALISABLE_COST_CATEGORIES = [
  "freight_in",
  "import_duty",
  "non_recoverable_tax",
  "direct_handling",
] as const;

/** IAS 2.16: costs recognised as expenses, never capitalised. */
export const EXPENSED_COST_CATEGORIES = [
  "abnormal_waste",
  "storage",
  "admin_overhead",
  "selling_cost",
] as const;

export type LandedCostLine = { id: string; valueMinor: number };
export type AdditionalCost = { category: string; amountMinor: number };
export type LandedCostAllocation = {
  id: string;
  valueMinor: number;
  allocatedAdditionalMinor: number;
  landedCostMinor: number;
};

/**
 * Allocate capitalisable additional costs (freight, duty, non-recoverable
 * tax, direct handling) over receipt lines by value, largest remainder so
 * allocations sum exactly to the additional total. IAS 2.16 expense
 * categories and unknown categories fail closed instead of being silently
 * capitalised into inventory.
 */
export function allocateLandedCost(
  lines: readonly LandedCostLine[],
  additionalCosts: readonly AdditionalCost[],
): LandedCostAllocation[] {
  if (lines.length === 0) throw new Error("lines must not be empty");
  const seen = new Set<string>();
  for (const line of lines) {
    if (!line.id) throw new Error("line id is required");
    if (seen.has(line.id)) throw new Error(`duplicate line id: ${line.id}`);
    seen.add(line.id);
    assertMinor(line.valueMinor, "line.valueMinor", true);
  }
  let additionalTotal = 0;
  for (const cost of additionalCosts) {
    assertMinor(cost.amountMinor, "additionalCost.amountMinor", true);
    if ((EXPENSED_COST_CATEGORIES as readonly string[]).includes(cost.category)) {
      throw new Error(`cost category ${cost.category} is expensed under IAS 2.16, not capitalised`);
    }
    if (!(CAPITALISABLE_COST_CATEGORIES as readonly string[]).includes(cost.category)) {
      throw new Error(`unknown additional cost category: ${cost.category}`);
    }
    additionalTotal += cost.amountMinor;
  }
  const valueTotal = lines.reduce((s, l) => s + l.valueMinor, 0);
  if (additionalTotal > 0 && valueTotal === 0) {
    throw new Error("cannot allocate additional costs over zero-value lines");
  }
  const allocations = lines.map((l) =>
    valueTotal === 0
      ? 0
      : Number((BigInt(additionalTotal) * BigInt(l.valueMinor)) / BigInt(valueTotal)),
  );
  let remainder = additionalTotal - allocations.reduce((s, a) => s + a, 0);
  const order = lines
    .map((l, i) => ({
      i,
      frac:
        valueTotal === 0
          ? 0n
          : (BigInt(additionalTotal) * BigInt(l.valueMinor)) % BigInt(valueTotal),
    }))
    .sort((a, b) => (b.frac > a.frac ? 1 : b.frac < a.frac ? -1 : a.i - b.i));
  for (const { i } of order) {
    if (remainder === 0) break;
    allocations[i] = (allocations[i] ?? 0) + 1;
    remainder -= 1;
  }
  return lines.map((l, i) => ({
    id: l.id,
    valueMinor: l.valueMinor,
    allocatedAdditionalMinor: allocations[i] ?? 0,
    landedCostMinor: l.valueMinor + (allocations[i] ?? 0),
  }));
}

export type NrvAssessment = {
  nrvPerUnitMinor: number;
  nrvTotalMinor: number;
  carryingMinor: number;
  writeDownMinor: number;
};

/**
 * IAS 2.9/2.28-2.30: measure at the lower of cost and NRV, where NRV is
 * estimated selling price less costs of completion and costs necessary to
 * make the sale. NRV per unit never goes below zero.
 */
export function assessNrv(input: {
  qtyMilli: number;
  carryingMinor: number;
  estimatedSellingPricePerUnitMinor: number;
  costsToCompletePerUnitMinor: number;
  costsToSellPerUnitMinor: number;
}): NrvAssessment {
  assertQty(input.qtyMilli, "qtyMilli", true);
  assertMinor(input.carryingMinor, "carryingMinor", true);
  assertMinor(input.estimatedSellingPricePerUnitMinor, "estimatedSellingPricePerUnitMinor", true);
  assertMinor(input.costsToCompletePerUnitMinor, "costsToCompletePerUnitMinor", true);
  assertMinor(input.costsToSellPerUnitMinor, "costsToSellPerUnitMinor", true);
  if (input.qtyMilli === 0 && input.carryingMinor !== 0) {
    throw new Error("zero quantity cannot carry residual cost");
  }
  const nrvPerUnitMinor = Math.max(
    0,
    input.estimatedSellingPricePerUnitMinor -
      input.costsToCompletePerUnitMinor -
      input.costsToSellPerUnitMinor,
  );
  const nrvTotalMinor = Number((BigInt(nrvPerUnitMinor) * BigInt(input.qtyMilli)) / 1000n);
  return {
    nrvPerUnitMinor,
    nrvTotalMinor,
    carryingMinor: Math.min(input.carryingMinor, nrvTotalMinor),
    writeDownMinor: Math.max(0, input.carryingMinor - nrvTotalMinor),
  };
}

/**
 * IAS 2.33: a write-down reversal is capped at the original write-down and
 * can never carry inventory above its original cost.
 */
export function nrvReversal(input: {
  originalCostMinor: number;
  carryingMinor: number;
  priorWriteDownMinor: number;
  nrvTotalMinor: number;
}): number {
  assertMinor(input.originalCostMinor, "originalCostMinor", true);
  assertMinor(input.carryingMinor, "carryingMinor", true);
  assertMinor(input.priorWriteDownMinor, "priorWriteDownMinor", true);
  assertMinor(input.nrvTotalMinor, "nrvTotalMinor", true);
  if (input.carryingMinor > input.originalCostMinor) {
    throw new Error("carrying amount cannot exceed original cost");
  }
  if (input.priorWriteDownMinor > input.originalCostMinor - input.carryingMinor) {
    throw new Error("prior write-down exceeds the reduction from original cost");
  }
  const target = Math.min(input.originalCostMinor, input.nrvTotalMinor);
  return Math.min(input.priorWriteDownMinor, Math.max(0, target - input.carryingMinor));
}

/** Balanced COGS proposal: Dr cost of sales / Cr inventory. */
export function cogsProposal(
  cogsAccount: string,
  inventoryAccount: string,
  costMinor: number,
  d: Dimensions,
): JournalLineProposal[] {
  return balancedPair(cogsAccount, inventoryAccount, costMinor, d);
}

/** Balanced NRV write-down proposal: Dr write-down expense / Cr inventory. */
export function nrvWriteDownProposal(
  expenseAccount: string,
  inventoryAccount: string,
  writeDownMinor: number,
  d: Dimensions,
): JournalLineProposal[] {
  return balancedPair(expenseAccount, inventoryAccount, writeDownMinor, d);
}

/** Balanced reversal proposal: Dr inventory / Cr write-down expense. */
export function nrvReversalProposal(
  inventoryAccount: string,
  expenseAccount: string,
  reversalMinor: number,
  d: Dimensions,
): JournalLineProposal[] {
  return balancedPair(inventoryAccount, expenseAccount, reversalMinor, d);
}
