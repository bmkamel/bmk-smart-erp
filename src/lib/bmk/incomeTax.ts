/**
 * Income-tax engine — IAS 12 current tax, tax-expense reconciliation and
 * total tax expense (2026-12-18).
 *
 * Pure calculation core: integer minor units only, exact rational rate
 * measurement rounded once (half up), fail-closed validation, and balanced
 * journal proposals. This module never saves or posts: proposals go through
 * the governed posting path (per-company policy, Maker/Checker/Poster or
 * direct), and the server (RPC/RLS/audit) remains the authority once
 * persistence tables/RPCs are applied through an owner-approved Lovable
 * managed migration. No migration and no live-DB change accompany this code;
 * RTM stays 0/106, Blueprint stays review_candidate, and no live capability
 * is claimed from these functions. Deferred tax itself lives in
 * `deferredTax.ts`; this module covers the current-tax side and joins the
 * two in the IAS 12.81 reconciliation / total-expense view.
 *
 * Rules implemented (reference only, not tax advice — the enacted rate, the
 * adjustment classification and loss-relief eligibility are the caller's
 * inputs, per the jurisdiction's law):
 * - Taxable profit = accounting profit, adjusted for permanent differences
 *   (never reverse) and temporary differences originating/reversing in the
 *   period, less brought-forward losses utilised (IAS 12.5 current tax is
 *   the amount expected to be paid/recovered on taxable profit/loss).
 * - Loss utilisation is capped fail-closed: it may not exceed losses
 *   carried forward, nor the taxable profit before loss relief (a loss
 *   period creates a carry-forward, it does not consume one here; group
 *   relief, carry-back and expiry rules are jurisdiction inputs outside
 *   this core and are disclosed, not assumed).
 * - Current tax is measured at the enacted/substantively enacted rate
 *   (IAS 12.46) supplied in basis points. Credits against the amount
 *   payable and payments on account are settlement items: they reduce the
 *   net amount payable (or create a receivable when they exceed it, IAS
 *   12.12) but do not reduce tax expense. A prior-period under/(over)
 *   provision adjusts current tax expense in the period identified.
 * - The journal proposal recognises tax expense against tax payable (or
 *   reverses it when the net expense is a credit); settlement of credits /
 *   payments on account is already recognised against cash/prepayments and
 *   is shown in the net position, never double-booked here.
 * - Reconciliation (IAS 12.81(c)): tax at the statutory rate on accounting
 *   profit, plus each reconciling item's tax effect, must explain the
 *   actual tax expense; any unexplained remainder is reported, never
 *   plugged. The effective tax rate is actual expense / accounting profit
 *   and is null (not zero, not invented) when profit is zero.
 */
import { assertBalanced, type Dimensions, type JournalLineProposal } from "./financialEngines";

export type TaxAdjustmentKind =
  | "permanent_add"
  | "permanent_deduct"
  | "temporary_add"
  | "temporary_deduct";

export type TaxAdjustment = {
  id: string;
  kind: TaxAdjustmentKind;
  /** Non-negative magnitude; the kind carries the sign. */
  amountMinor: number;
};

export type CurrentTaxInput = {
  /** Signed: negative is an accounting loss. */
  accountingProfitMinor: number;
  adjustments: readonly TaxAdjustment[];
  lossesCarriedForwardMinor?: number;
  lossesUtilisedMinor?: number;
  /** Enacted rate, basis points (900 = 9%). */
  rateBasisPoints: number;
  /** Settlement credits against the amount payable (e.g. withholding). */
  creditsAgainstPayableMinor?: number;
  paymentsOnAccountMinor?: number;
  /** Signed: positive = prior-period under-provision (extra expense). */
  priorPeriodAdjustmentMinor?: number;
  accounts: { taxExpense: string; taxPayable: string };
  dimensions: Dimensions;
};

export type CurrentTaxResult = {
  permanentNetMinor: number;
  temporaryNetMinor: number;
  taxableBeforeLossReliefMinor: number;
  lossesUtilisedMinor: number;
  lossesRemainingMinor: number;
  /** Signed: negative is a tax loss for the period. */
  taxableProfitMinor: number;
  /** Tax on positive taxable profit before settlement items. */
  grossCurrentTaxMinor: number;
  priorPeriodAdjustmentMinor: number;
  /** Gross current tax + prior-period adjustment; signed. */
  currentTaxExpenseMinor: number;
  creditsAgainstPayableMinor: number;
  paymentsOnAccountMinor: number;
  /** Positive = net payable; negative = net receivable (IAS 12.12). */
  netPayableMinor: number;
  /** Balanced proposal; empty when expense is zero. Never posted here. */
  journalProposal: JournalLineProposal[];
};

const KINDS: TaxAdjustmentKind[] = [
  "permanent_add",
  "permanent_deduct",
  "temporary_add",
  "temporary_deduct",
];

function assertSignedMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${name} must be an integer minor`);
  }
}

function assertNonNegativeMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer minor`);
  }
}

function assertRate(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > 10_000) {
    throw new Error(`${name} must be an integer between 0 and 10000 basis points`);
  }
}

/** Exact signed tax effect: amount x rate, rounded once, half up on magnitude. */
function taxEffect(amountMinor: number, rateBasisPoints: number): number {
  const sign = amountMinor < 0 ? -1n : 1n;
  const numerator = BigInt(Math.abs(amountMinor)) * BigInt(rateBasisPoints);
  const rounded = (numerator + 5_000n) / 10_000n;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("tax amount exceeds safe integer range");
  }
  return Number(sign * rounded);
}

export function currentTax(input: CurrentTaxInput): CurrentTaxResult {
  assertSignedMinor(input.accountingProfitMinor, "accountingProfitMinor");
  assertRate(input.rateBasisPoints, "rateBasisPoints");
  const carried = input.lossesCarriedForwardMinor ?? 0;
  const utilised = input.lossesUtilisedMinor ?? 0;
  const credits = input.creditsAgainstPayableMinor ?? 0;
  const payments = input.paymentsOnAccountMinor ?? 0;
  const prior = input.priorPeriodAdjustmentMinor ?? 0;
  assertNonNegativeMinor(carried, "lossesCarriedForwardMinor");
  assertNonNegativeMinor(utilised, "lossesUtilisedMinor");
  assertNonNegativeMinor(credits, "creditsAgainstPayableMinor");
  assertNonNegativeMinor(payments, "paymentsOnAccountMinor");
  assertSignedMinor(prior, "priorPeriodAdjustmentMinor");
  if (!input.accounts.taxExpense || !input.accounts.taxPayable) {
    throw new Error("tax expense and tax payable accounts are required");
  }
  if (input.accounts.taxExpense === input.accounts.taxPayable) {
    throw new Error("tax expense and tax payable accounts must differ");
  }
  if (!input.dimensions.companyId) throw new Error("dimensions.companyId is required");

  const seen = new Set<string>();
  let permanentNet = 0;
  let temporaryNet = 0;
  for (const adjustment of input.adjustments) {
    if (!adjustment.id) throw new Error("tax adjustment id is required");
    if (seen.has(adjustment.id)) {
      throw new Error(`duplicate tax adjustment id: ${adjustment.id}`);
    }
    seen.add(adjustment.id);
    if (!KINDS.includes(adjustment.kind)) {
      throw new Error(`${adjustment.id}.kind is invalid`);
    }
    assertNonNegativeMinor(adjustment.amountMinor, `${adjustment.id}.amountMinor`);
    const signed =
      adjustment.kind.endsWith("_add") ? adjustment.amountMinor : -adjustment.amountMinor;
    if (adjustment.kind.startsWith("permanent")) permanentNet += signed;
    else temporaryNet += signed;
  }

  const taxableBeforeLoss =
    input.accountingProfitMinor + permanentNet + temporaryNet;
  if (utilised > carried) {
    throw new Error("losses utilised may not exceed losses carried forward");
  }
  if (utilised > Math.max(taxableBeforeLoss, 0)) {
    throw new Error(
      "losses utilised may not exceed taxable profit before loss relief",
    );
  }
  const taxableProfit = taxableBeforeLoss - utilised;
  const grossCurrentTax =
    taxableProfit > 0 ? taxEffect(taxableProfit, input.rateBasisPoints) : 0;
  const currentTaxExpense = grossCurrentTax + prior;
  const netPayable = currentTaxExpense - credits - payments;

  const journalProposal: JournalLineProposal[] = [];
  if (currentTaxExpense > 0) {
    journalProposal.push(
      {
        accountCode: input.accounts.taxExpense,
        debitMinor: currentTaxExpense,
        creditMinor: 0,
        ...input.dimensions,
      },
      {
        accountCode: input.accounts.taxPayable,
        debitMinor: 0,
        creditMinor: currentTaxExpense,
        ...input.dimensions,
      },
    );
  } else if (currentTaxExpense < 0) {
    journalProposal.push(
      {
        accountCode: input.accounts.taxPayable,
        debitMinor: -currentTaxExpense,
        creditMinor: 0,
        ...input.dimensions,
      },
      {
        accountCode: input.accounts.taxExpense,
        debitMinor: 0,
        creditMinor: -currentTaxExpense,
        ...input.dimensions,
      },
    );
  }
  if (journalProposal.length > 0) assertBalanced(journalProposal);

  return {
    permanentNetMinor: permanentNet,
    temporaryNetMinor: temporaryNet,
    taxableBeforeLossReliefMinor: taxableBeforeLoss,
    lossesUtilisedMinor: utilised,
    lossesRemainingMinor: carried - utilised,
    taxableProfitMinor: taxableProfit,
    grossCurrentTaxMinor: grossCurrentTax,
    priorPeriodAdjustmentMinor: prior,
    currentTaxExpenseMinor: currentTaxExpense,
    creditsAgainstPayableMinor: credits,
    paymentsOnAccountMinor: payments,
    netPayableMinor: netPayable,
    journalProposal,
  };
}

export type ReconcilingItem = {
  id: string;
  /** Signed tax effect: positive increases tax expense vs statutory. */
  taxEffectMinor: number;
};

export type TaxReconciliationInput = {
  accountingProfitMinor: number;
  statutoryRateBasisPoints: number;
  items: readonly ReconcilingItem[];
  /** Actual total tax expense recognised in profit or loss; signed. */
  actualTaxExpenseMinor: number;
};

export type TaxReconciliationResult = {
  taxAtStatutoryRateMinor: number;
  items: ReconcilingItem[];
  explainedTaxExpenseMinor: number;
  /** Actual - explained; reported, never plugged. Zero when reconciled. */
  unexplainedMinor: number;
  /** Actual / accounting profit in basis points; null when profit is 0. */
  effectiveRateBasisPoints: number | null;
};

export function taxReconciliation(
  input: TaxReconciliationInput,
): TaxReconciliationResult {
  assertSignedMinor(input.accountingProfitMinor, "accountingProfitMinor");
  assertSignedMinor(input.actualTaxExpenseMinor, "actualTaxExpenseMinor");
  assertRate(input.statutoryRateBasisPoints, "statutoryRateBasisPoints");
  const seen = new Set<string>();
  let itemsTotal = 0;
  for (const item of input.items) {
    if (!item.id) throw new Error("reconciling item id is required");
    if (seen.has(item.id)) throw new Error(`duplicate reconciling item id: ${item.id}`);
    seen.add(item.id);
    assertSignedMinor(item.taxEffectMinor, `${item.id}.taxEffectMinor`);
    itemsTotal += item.taxEffectMinor;
  }
  const atStatutory = taxEffect(
    input.accountingProfitMinor,
    input.statutoryRateBasisPoints,
  );
  const explained = atStatutory + itemsTotal;
  let effectiveRate: number | null = null;
  if (input.accountingProfitMinor !== 0) {
    // Basis points of actual/profit, rounded half up on magnitude.
    const numerator = BigInt(Math.abs(input.actualTaxExpenseMinor)) * 10_000n;
    const denominator = BigInt(Math.abs(input.accountingProfitMinor));
    const rounded = (numerator + denominator / 2n) / denominator;
    const sign =
      input.actualTaxExpenseMinor < 0 !== input.accountingProfitMinor < 0 ? -1 : 1;
    effectiveRate = sign * Number(rounded);
  }
  return {
    taxAtStatutoryRateMinor: atStatutory,
    items: [...input.items],
    explainedTaxExpenseMinor: explained,
    unexplainedMinor: input.actualTaxExpenseMinor - explained,
    effectiveRateBasisPoints: effectiveRate,
  };
}

/**
 * Total tax expense in profit or loss (IAS 12.58): current tax expense plus
 * the deferred movement through profit or loss. The deferred movement is
 * signed positive when net DTA rises (a benefit), so it is subtracted.
 * OCI/equity movements never enter profit or loss here.
 */
export function totalTaxExpense(input: {
  currentTaxExpenseMinor: number;
  deferredMovementProfitOrLossMinor: number;
}): { deferredTaxExpenseMinor: number; totalTaxExpenseMinor: number } {
  assertSignedMinor(input.currentTaxExpenseMinor, "currentTaxExpenseMinor");
  assertSignedMinor(
    input.deferredMovementProfitOrLossMinor,
    "deferredMovementProfitOrLossMinor",
  );
  const deferredTaxExpense = -input.deferredMovementProfitOrLossMinor;
  return {
    deferredTaxExpenseMinor: deferredTaxExpense,
    totalTaxExpenseMinor: input.currentTaxExpenseMinor + deferredTaxExpense,
  };
}
