/**
 * Executable Prepaid / Accrual / Revenue engines (owner-approved design
 * 2026-12-18, docs/blueprint/FINANCIAL_ENGINES_PREPAID_ACCRUAL_REVENUE_AR_EN.md).
 *
 * Pure calculation core shared by the three engines: integer minor units
 * only, schedules that always sum exactly to their source amount, balanced
 * journal-line proposals, closed-period and duplicate-period guards, and
 * fail-closed validation. This module never posts: proposals go through the
 * governed posting path (per-company policy, Maker/Checker/Poster or direct),
 * and the server (RPC/RLS/audit) remains the authority. No migration and no
 * live-DB change accompany this code; RTM stays 0/106, Blueprint stays
 * review_candidate, and no live capability is claimed from these functions.
 */

export type JournalLineProposal = {
  accountCode: string;
  debitMinor: number;
  creditMinor: number;
  companyId: string;
  branchId?: string;
  costCenterId?: string;
  projectId?: string;
  counterpartyId?: string;
  contractId?: string;
};

export type Dimensions = {
  companyId: string;
  branchId?: string;
  costCenterId?: string;
  projectId?: string;
  counterpartyId?: string;
  contractId?: string;
};

function assertMinor(value: number, name: string, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer minor`);
  }
}

function assertPeriod(period: string): void {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    throw new Error(`period must be yyyy-mm, got: ${period}`);
  }
}

function assertOpen(period: string, closedPeriods: readonly string[]): void {
  assertPeriod(period);
  if (closedPeriods.includes(period)) throw new Error(`period is closed: ${period}`);
}

function line(
  accountCode: string,
  debitMinor: number,
  creditMinor: number,
  d: Dimensions,
): JournalLineProposal {
  if (!accountCode) throw new Error("accountCode is required");
  return { accountCode, debitMinor, creditMinor, ...d };
}

/** Balanced two-line proposal; throws unless debit equals credit exactly. */
export function balancedPair(
  debitAccount: string,
  creditAccount: string,
  amountMinor: number,
  d: Dimensions,
): JournalLineProposal[] {
  assertMinor(amountMinor, "amountMinor");
  if (debitAccount === creditAccount) throw new Error("debit and credit accounts must differ");
  return [line(debitAccount, amountMinor, 0, d), line(creditAccount, 0, amountMinor, d)];
}

export function assertBalanced(lines: readonly JournalLineProposal[]): void {
  const debit = lines.reduce((s, l) => s + l.debitMinor, 0);
  const credit = lines.reduce((s, l) => s + l.creditMinor, 0);
  if (debit !== credit || debit === 0) {
    throw new Error(`journal proposal is not balanced: debit ${debit}, credit ${credit}`);
  }
}

/**
 * Split an integer amount by weights (largest remainder). The parts always
 * sum exactly to the total; ties break by earliest index (deterministic).
 */
export function allocateByWeights(totalMinor: number, weights: readonly number[]): number[] {
  assertMinor(totalMinor, "totalMinor", true);
  if (weights.length === 0) throw new Error("weights must not be empty");
  for (const w of weights) {
    if (!Number.isSafeInteger(w) || w < 0) throw new Error("weights must be non-negative integers");
  }
  const weightSum = weights.reduce((s, w) => s + w, 0);
  if (weightSum === 0) throw new Error("weights must sum to more than zero");
  const parts = weights.map((w) => Math.floor((totalMinor * w) / weightSum));
  let remainder = totalMinor - parts.reduce((s, p) => s + p, 0);
  const order = weights
    .map((w, i) => ({ i, frac: (totalMinor * w) % weightSum }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (remainder === 0) break;
    parts[i] = (parts[i] ?? 0) + 1;
    remainder -= 1;
  }
  return parts;
}

export function nextPeriod(period: string): string {
  assertPeriod(period);
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(5, 7));
  return month === 12
    ? `${year + 1}-01`
    : `${year}-${String(month + 1).padStart(2, "0")}`;
}

export function periodRange(startPeriod: string, count: number): string[] {
  assertPeriod(startPeriod);
  if (!Number.isSafeInteger(count) || count <= 0) throw new Error("count must be positive");
  const periods: string[] = [];
  let current = startPeriod;
  for (let i = 0; i < count; i += 1) {
    periods.push(current);
    current = nextPeriod(current);
  }
  return periods;
}

/* ------------------------------------------------------------------ */
/* 1) Prepaid engine — إطفاء المصاريف / الإيرادات المقدمة             */
/* ------------------------------------------------------------------ */

export type PrepaidKind = "prepaid_expense" | "deferred_revenue";

export type PrepaidContract = {
  id: string;
  kind: PrepaidKind;
  totalMinor: number;
  startPeriod: string;
  months: number;
  /** Balance-sheet control account (prepaid asset / deferred revenue). */
  controlAccount: string;
  /** P&L account recognised each period (expense / revenue). */
  recognitionAccount: string;
  dimensions: Dimensions;
};

export type ScheduleEntry = {
  period: string;
  amountMinor: number;
  cumulativeMinor: number;
  remainingMinor: number;
  /** Stable duplicate guard: one run per contract per period. */
  idempotencyKey: string;
};

/**
 * Straight-line monthly schedule. Acceptance example from the design:
 * 120,000 over 12 months = 10,000 per month; the schedule sums exactly to
 * the contract total, with any rounding remainder in the final period.
 */
export function prepaidSchedule(contract: PrepaidContract): ScheduleEntry[] {
  assertMinor(contract.totalMinor, "totalMinor");
  const periods = periodRange(contract.startPeriod, contract.months);
  const amounts = allocateByWeights(
    contract.totalMinor,
    periods.map(() => 1),
  );
  let cumulative = 0;
  return periods.map((period, i) => {
    const amountMinor = amounts[i] ?? 0;
    cumulative += amountMinor;
    return {
      period,
      amountMinor,
      cumulativeMinor: cumulative,
      remainingMinor: contract.totalMinor - cumulative,
      idempotencyKey: `prepaid:${contract.id}:${period}`,
    };
  });
}

/**
 * Amortisation proposal for one period. Fails closed when the period is
 * closed, outside the schedule, already run (idempotency key seen), or the
 * amount would exceed the unamortised balance. Expense: Dr expense /
 * Cr prepaid. Deferred revenue: Dr deferred revenue / Cr revenue.
 */
export function prepaidAmortizationProposal(
  contract: PrepaidContract,
  period: string,
  opts: { closedPeriods?: readonly string[]; alreadyRunKeys?: readonly string[] } = {},
): { entry: ScheduleEntry; lines: JournalLineProposal[] } {
  assertOpen(period, opts.closedPeriods ?? []);
  const entry = prepaidSchedule(contract).find((e) => e.period === period);
  if (!entry) throw new Error(`period ${period} is outside the prepaid schedule`);
  if ((opts.alreadyRunKeys ?? []).includes(entry.idempotencyKey)) {
    throw new Error(`prepaid period already amortised: ${entry.idempotencyKey}`);
  }
  if (entry.amountMinor > contract.totalMinor) {
    throw new Error("amortisation exceeds the prepaid balance");
  }
  const lines =
    contract.kind === "prepaid_expense"
      ? balancedPair(
          contract.recognitionAccount,
          contract.controlAccount,
          entry.amountMinor,
          contract.dimensions,
        )
      : balancedPair(
          contract.controlAccount,
          contract.recognitionAccount,
          entry.amountMinor,
          contract.dimensions,
        );
  assertBalanced(lines);
  return { entry, lines };
}

/* ------------------------------------------------------------------ */
/* 2) Accrual / provision engine — الاستحقاقات والمخصصات               */
/* ------------------------------------------------------------------ */

export type ProvisionMovement = {
  openingMinor: number;
  chargedMinor: number;
  usedMinor: number;
  releasedMinor: number;
  /** Unwinding of discount (IAS 37), recognised as finance cost. */
  discountUnwindMinor: number;
};

/** IAS 37 roll-forward: opening + charged - used - released + unwind. */
export function provisionClosing(m: ProvisionMovement): number {
  for (const [name, value] of Object.entries(m)) assertMinor(value, name, true);
  const closing =
    m.openingMinor + m.chargedMinor - m.usedMinor - m.releasedMinor + m.discountUnwindMinor;
  if (closing < 0) throw new Error("provision closing balance cannot be negative");
  return closing;
}

export type AccrualSettlement = {
  /** Dr accrued liability (the estimate originally recognised). */
  derecogniseMinor: number;
  /** Cr cash / payable (what was actually paid or invoiced). */
  paidMinor: number;
  /** Estimate difference to P&L: positive = extra expense, negative = income. */
  differenceMinor: number;
};

/** Settlement of an accrual against the actual invoice/payment. */
export function settleAccrual(accruedMinor: number, actualMinor: number): AccrualSettlement {
  assertMinor(accruedMinor, "accruedMinor");
  assertMinor(actualMinor, "actualMinor", true);
  return {
    derecogniseMinor: accruedMinor,
    paidMinor: actualMinor,
    differenceMinor: actualMinor - accruedMinor,
  };
}

/**
 * IFRS 9 expected credit loss for one exposure:
 * ECL = exposure x PD x LGD, with PD/LGD in basis points (0..10000).
 * A model with documented assumptions is required by the design; this
 * function only executes it, it never invents a number without inputs.
 */
export function expectedCreditLoss(
  exposureMinor: number,
  pdBasisPoints: number,
  lgdBasisPoints: number,
): number {
  assertMinor(exposureMinor, "exposureMinor", true);
  for (const [name, bps] of [
    ["pdBasisPoints", pdBasisPoints],
    ["lgdBasisPoints", lgdBasisPoints],
  ] as const) {
    if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10000) {
      throw new Error(`${name} must be an integer between 0 and 10000`);
    }
  }
  return Math.round((exposureMinor * pdBasisPoints * lgdBasisPoints) / 100_000_000);
}

/**
 * Auto-reversal guard: an accrual may reverse once, in an open period after
 * its recognition period. Reversals are reversing entries, never deletions.
 */
export function accrualReversalPeriod(
  recognisedPeriod: string,
  alreadyReversed: boolean,
  closedPeriods: readonly string[] = [],
): string {
  if (alreadyReversed) throw new Error("accrual already reversed; reversal must not repeat");
  const reversal = nextPeriod(recognisedPeriod);
  assertOpen(reversal, closedPeriods);
  return reversal;
}

/* ------------------------------------------------------------------ */
/* 3) Revenue engine — الاعتراف بالإيراد (IFRS 15)                     */
/* ------------------------------------------------------------------ */

export type PerformanceObligation = {
  id: string;
  /** Standalone selling price, integer minor units. */
  standalonePriceMinor: number;
  satisfied: "point_in_time" | "over_time";
};

export type AllocatedObligation = PerformanceObligation & { allocatedMinor: number };

/**
 * IFRS 15 step 4: allocate the transaction price by relative standalone
 * selling price. The allocation always sums exactly to the price.
 */
export function allocateTransactionPrice(
  transactionPriceMinor: number,
  obligations: readonly PerformanceObligation[],
): AllocatedObligation[] {
  assertMinor(transactionPriceMinor, "transactionPriceMinor", true);
  if (obligations.length === 0) throw new Error("a contract needs performance obligations");
  const ids = new Set(obligations.map((o) => o.id));
  if (ids.size !== obligations.length) throw new Error("performance obligation ids must be unique");
  const parts = allocateByWeights(
    transactionPriceMinor,
    obligations.map((o) => o.standalonePriceMinor),
  );
  return obligations.map((o, i) => ({ ...o, allocatedMinor: parts[i] ?? 0 }));
}

/**
 * IFRS 15 step 5 (over time): cumulative revenue from progress, capped at
 * the allocated amount so recognition can never exceed the obligation.
 * Progress is basis points of completion (input or output method).
 */
export function cumulativeRevenue(allocatedMinor: number, progressBasisPoints: number): number {
  assertMinor(allocatedMinor, "allocatedMinor", true);
  if (
    !Number.isSafeInteger(progressBasisPoints) ||
    progressBasisPoints < 0 ||
    progressBasisPoints > 10000
  ) {
    throw new Error("progressBasisPoints must be an integer between 0 and 10000");
  }
  return Math.min(allocatedMinor, Math.round((allocatedMinor * progressBasisPoints) / 10000));
}

/** Period revenue is the movement in cumulative revenue; never negative here. */
export function periodRevenue(
  allocatedMinor: number,
  previousProgressBps: number,
  currentProgressBps: number,
): number {
  if (currentProgressBps < previousProgressBps) {
    throw new Error("progress cannot move backwards without a contract modification");
  }
  return (
    cumulativeRevenue(allocatedMinor, currentProgressBps) -
    cumulativeRevenue(allocatedMinor, previousProgressBps)
  );
}

export type ContractBalance = {
  /** Recognised ahead of billing: Dr contract asset. */
  contractAssetMinor: number;
  /** Billed ahead of recognition: Cr contract liability. */
  contractLiabilityMinor: number;
};

/** Contract asset / liability from cumulative recognised vs billed amounts. */
export function contractBalance(recognisedMinor: number, billedMinor: number): ContractBalance {
  assertMinor(recognisedMinor, "recognisedMinor", true);
  assertMinor(billedMinor, "billedMinor", true);
  return {
    contractAssetMinor: Math.max(0, recognisedMinor - billedMinor),
    contractLiabilityMinor: Math.max(0, billedMinor - recognisedMinor),
  };
}

/**
 * Variable consideration constraint (IFRS 15): include only the amount that
 * is highly probable not to reverse. The constrained amount can never exceed
 * the unconstrained estimate, and a rationale is mandatory.
 */
export function constrainedVariableConsideration(
  estimateMinor: number,
  constrainedMinor: number,
  rationale: string,
): number {
  assertMinor(estimateMinor, "estimateMinor", true);
  assertMinor(constrainedMinor, "constrainedMinor", true);
  if (constrainedMinor > estimateMinor) {
    throw new Error("constrained amount cannot exceed the variable consideration estimate");
  }
  if (!rationale.trim()) throw new Error("variable consideration constraint needs a rationale");
  return constrainedMinor;
}
