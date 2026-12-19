/**
 * Sales/purchase returns and credit/debit notes — executable calculation
 * core for RTM OPS-003 (2026-12-19 scheduled batch).
 *
 * Pure logic in integer minor units, fail-closed validation, balanced
 * journal proposals. A return is tied to its original document: prices,
 * tax rates and unit costs come from the original lines only (never from
 * the caller), cumulative returned quantity (prior + current) can never
 * exceed the original quantity, and unknown or duplicated lines are
 * refused. Nothing here saves, posts or moves stock: persistence, screens,
 * RPCs and the governed posting path remain the server authority, and a
 * managed migration would still need explicit owner approval. RTM OPS-003
 * stays unlinked and not accepted (0/106); Blueprint stays review_candidate.
 */
import {
  assertBalanced,
  type Dimensions,
  type JournalLineProposal,
} from "./financialEngines";

export type OriginalLine = {
  id: string;
  quantity: number;
  unitPriceMinor: number;
  taxBasisPoints: number;
  unitCostMinor: number;
};

export type ReturnLine = {
  originalLineId: string;
  quantity: number;
  /** Quantity already returned against this line by earlier notes. */
  priorReturnedQuantity?: number;
  /** Sales returns only: restock into inventory, or scrap as a loss. */
  condition?: "restock" | "scrap";
};

export type ReturnResultLine = {
  originalLineId: string;
  quantity: number;
  netMinor: number;
  taxMinor: number;
  grossMinor: number;
  costMinor: number;
  condition: "restock" | "scrap";
};

export type ReturnResult = {
  noteId: string;
  originalDocumentId: string;
  lines: ReturnResultLine[];
  netMinor: number;
  taxMinor: number;
  grossMinor: number;
  restockCostMinor: number;
  scrapCostMinor: number;
  journalProposal: JournalLineProposal[];
};

function assertPositiveInt(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
}
function assertNonNegativeInt(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
}
/** Exact amount * bps / 10000, rounded half up once. */
function taxOn(netMinor: number, bps: number): number {
  const n = BigInt(netMinor) * BigInt(bps);
  return Number((2n * n + 10_000n) / 20_000n);
}

function computeReturn(input: {
  noteId: string;
  originalDocumentId: string;
  originalLines: readonly OriginalLine[];
  returnLines: readonly ReturnLine[];
}): Omit<ReturnResult, "journalProposal"> {
  if (!input.noteId) throw new Error("noteId is required");
  if (!input.originalDocumentId) throw new Error("originalDocumentId is required");
  if (input.noteId === input.originalDocumentId) {
    throw new Error("a credit/debit note must not reuse the original document id");
  }
  if (input.originalLines.length === 0) throw new Error("original document has no lines");
  if (input.returnLines.length === 0) throw new Error("return has no lines");

  const original = new Map<string, OriginalLine>();
  for (const line of input.originalLines) {
    if (!line.id) throw new Error("original line id is required");
    if (original.has(line.id)) throw new Error(`duplicate original line: ${line.id}`);
    assertPositiveInt(line.quantity, `quantity of ${line.id}`);
    assertNonNegativeInt(line.unitPriceMinor, `unitPriceMinor of ${line.id}`);
    assertNonNegativeInt(line.unitCostMinor, `unitCostMinor of ${line.id}`);
    if (
      !Number.isSafeInteger(line.taxBasisPoints) ||
      line.taxBasisPoints < 0 ||
      line.taxBasisPoints > 10_000
    ) {
      throw new Error(`taxBasisPoints of ${line.id} must be between 0 and 10000`);
    }
    original.set(line.id, line);
  }

  const seen = new Set<string>();
  const lines: ReturnResultLine[] = [];
  for (const ret of input.returnLines) {
    if (seen.has(ret.originalLineId)) {
      throw new Error(`duplicate return line: ${ret.originalLineId}`);
    }
    seen.add(ret.originalLineId);
    const orig = original.get(ret.originalLineId);
    if (!orig) throw new Error(`return line not on original document: ${ret.originalLineId}`);
    assertPositiveInt(ret.quantity, `return quantity of ${ret.originalLineId}`);
    const prior = ret.priorReturnedQuantity ?? 0;
    assertNonNegativeInt(prior, `priorReturnedQuantity of ${ret.originalLineId}`);
    if (prior + ret.quantity > orig.quantity) {
      throw new Error(
        `cumulative return exceeds original quantity for ${ret.originalLineId}: ` +
          `${prior} + ${ret.quantity} > ${orig.quantity}`,
      );
    }
    const condition = ret.condition ?? "restock";
    if (condition !== "restock" && condition !== "scrap") {
      throw new Error(`unknown return condition: ${String(condition)}`);
    }
    const netMinor = ret.quantity * orig.unitPriceMinor;
    const taxMinor = taxOn(netMinor, orig.taxBasisPoints);
    lines.push({
      originalLineId: ret.originalLineId,
      quantity: ret.quantity,
      netMinor,
      taxMinor,
      grossMinor: netMinor + taxMinor,
      costMinor: ret.quantity * orig.unitCostMinor,
      condition,
    });
  }

  const sum = (pick: (l: ReturnResultLine) => number) =>
    lines.reduce((s, l) => s + pick(l), 0);
  return {
    noteId: input.noteId,
    originalDocumentId: input.originalDocumentId,
    lines,
    netMinor: sum((l) => l.netMinor),
    taxMinor: sum((l) => l.taxMinor),
    grossMinor: sum((l) => l.grossMinor),
    restockCostMinor: sum((l) => (l.condition === "restock" ? l.costMinor : 0)),
    scrapCostMinor: sum((l) => (l.condition === "scrap" ? l.costMinor : 0)),
  };
}

function line(
  accountCode: string,
  debitMinor: number,
  creditMinor: number,
  d: Dimensions,
): JournalLineProposal | null {
  if (!accountCode) throw new Error("journal account code is required");
  if (debitMinor === 0 && creditMinor === 0) return null;
  return { accountCode, debitMinor, creditMinor, ...d };
}
function journal(parts: (JournalLineProposal | null)[]): JournalLineProposal[] {
  const lines = parts.filter((p): p is JournalLineProposal => p !== null);
  assertBalanced(lines);
  return lines;
}

/**
 * Sales return -> credit note. Reverses revenue and output tax against the
 * receivable at original prices; restocked goods re-enter inventory against
 * cost of sales, scrapped goods reclassify their cost to a scrap loss so
 * cost of sales is never understated.
 */
export function salesReturn(input: {
  noteId: string;
  originalDocumentId: string;
  originalLines: readonly OriginalLine[];
  returnLines: readonly ReturnLine[];
  accounts: {
    salesReturns: string;
    taxPayable: string;
    receivable: string;
    inventory: string;
    costOfSales: string;
    scrapLoss: string;
  };
  dimensions: Dimensions;
}): ReturnResult {
  const r = computeReturn(input);
  const a = input.accounts;
  const d = input.dimensions;
  const costReversed = r.restockCostMinor + r.scrapCostMinor;
  return {
    ...r,
    journalProposal: journal([
      line(a.salesReturns, r.netMinor, 0, d),
      line(a.taxPayable, r.taxMinor, 0, d),
      line(a.receivable, 0, r.grossMinor, d),
      line(a.inventory, r.restockCostMinor, 0, d),
      line(a.scrapLoss, r.scrapCostMinor, 0, d),
      line(a.costOfSales, 0, costReversed, d),
    ]),
  };
}

/**
 * Purchase return -> debit note. Reduces the payable at original prices and
 * reverses input tax; goods leave inventory at original cost against the
 * inventory-adjustment account. Condition is meaningless here (goods go
 * back to the supplier), so a scrap line is refused rather than mis-posted.
 */
export function purchaseReturn(input: {
  noteId: string;
  originalDocumentId: string;
  originalLines: readonly OriginalLine[];
  returnLines: readonly ReturnLine[];
  accounts: {
    payable: string;
    purchaseReturns: string;
    taxReceivable: string;
    inventoryAdjustment: string;
    inventory: string;
  };
  dimensions: Dimensions;
}): ReturnResult {
  if (input.returnLines.some((l) => l.condition === "scrap")) {
    throw new Error("purchase returns go back to the supplier; scrap is not applicable");
  }
  const r = computeReturn(input);
  const a = input.accounts;
  const d = input.dimensions;
  return {
    ...r,
    journalProposal: journal([
      line(a.payable, r.grossMinor, 0, d),
      line(a.purchaseReturns, 0, r.netMinor, d),
      line(a.taxReceivable, 0, r.taxMinor, d),
      line(a.inventoryAdjustment, r.restockCostMinor, 0, d),
      line(a.inventory, 0, r.restockCostMinor, d),
    ]),
  };
}
