/**
 * Deferred tax engine — IAS 12 (2026-12-18).
 *
 * Pure calculation core: integer minor units only, exact rational tax
 * measurement rounded once per item (half up), fail-closed validation, and a
 * balanced journal proposal for the period movement. This module never saves
 * or posts: proposals go through the governed posting path (per-company
 * policy, Maker/Checker/Poster or direct), and the server (RPC/RLS/audit)
 * remains the authority once persistence tables/RPCs are applied through an
 * owner-approved Lovable managed migration. No migration and no live-DB
 * change accompany this code; RTM stays 0/106, Blueprint stays
 * review_candidate, and no live capability is claimed from these functions.
 *
 * IAS 12 rules implemented (reference only, not tax advice — the enacted
 * rate, tax bases and recoverability assessment are the caller's inputs):
 * - Temporary difference = carrying amount - tax base (IAS 12.5). For an
 *   asset, carrying above tax base is taxable (deferred tax liability, DTL)
 *   and carrying below tax base is deductible (deferred tax asset, DTA).
 *   For a liability the signs reverse: carrying above tax base is
 *   deductible (the tax base of a liability is its carrying amount less any
 *   amount deductible in future periods), carrying below is taxable.
 * - Measurement uses the enacted or substantively enacted rate expected to
 *   apply on reversal (IAS 12.47), supplied per item in basis points so
 *   different reversal periods/authorities can carry different rates.
 * - Initial-recognition exemption (IAS 12.15/12.24): an item flagged
 *   `exemptInitialRecognition` (e.g. goodwill, or an asset/liability in a
 *   transaction that is not a business combination and affects neither
 *   accounting nor taxable profit) is excluded from recognition and reported
 *   separately, never silently dropped.
 * - DTA recognition cap (IAS 12.24/12.34): deductible temporary differences
 *   and unused tax losses/credits are recognised only to the extent of
 *   probable future taxable profit supplied by the caller. The cap is
 *   applied deterministically: deductible temporary differences first (in
 *   input order), then unused losses, then unused credits; the unrecognised
 *   remainder is reported, not hidden. Taxable differences (DTL) are always
 *   recognised in full (IAS 12.15).
 * - Offsetting (IAS 12.74): DTA and DTL are presented net only when the
 *   caller asserts a legally enforceable right to set off current tax, the
 *   same taxation authority and the same taxable entity; otherwise gross.
 * - Movement by origin (IAS 12.58/12.61A): the period movement is split
 *   between profit or loss, other comprehensive income and equity following
 *   the origin of each item. The journal proposal posts the profit-or-loss
 *   movement against the tax expense account and requires explicit OCI /
 *   equity accounts for those movements — it refuses to route them through
 *   profit or loss.
 */
import { assertBalanced, type Dimensions, type JournalLineProposal } from "./financialEngines";

export type TemporaryDifferenceOrigin = "profit_or_loss" | "oci" | "equity";

export type TemporaryDifference = {
  id: string;
  kind: "asset" | "liability";
  carryingMinor: number;
  taxBaseMinor: number;
  /** Enacted rate expected on reversal, basis points (900 = 9%). */
  rateBasisPoints: number;
  origin: TemporaryDifferenceOrigin;
  exemptInitialRecognition?: boolean;
};

export type DeferredTaxInput = {
  items: readonly TemporaryDifference[];
  /** Unused tax losses carried forward, in minor units of loss amount. */
  unusedLossesMinor?: number;
  /** Unused tax credits carried forward, in minor units of tax amount. */
  unusedCreditsMinor?: number;
  /** Rate applied to unused losses, basis points. Required if losses > 0. */
  lossRateBasisPoints?: number;
  /**
   * Probable future taxable profit available to absorb deductible amounts,
   * in minor units of taxable profit (IAS 12.24/12.34 recognition cap).
   * Omit only when recoverability is asserted without a cap.
   */
  probableFutureTaxableProfitMinor?: number;
  offset: {
    legallyEnforceableRight: boolean;
    sameTaxAuthority: boolean;
    sameTaxableEntity: boolean;
  };
  /**
   * Opening recognised position: gross DTA/DTL (so the movement journal can
   * split the balance-sheet side correctly — a DTL decrease is not a DTA
   * increase) and net by origin, positive = net DTA. The origin nets must
   * sum to gross DTA - gross DTL.
   */
  opening?: {
    grossDeferredTaxAssetMinor: number;
    grossDeferredTaxLiabilityMinor: number;
    netByOriginMinor: Record<TemporaryDifferenceOrigin, number>;
  };
  accounts: {
    deferredTaxAsset: string;
    deferredTaxLiability: string;
    taxExpense: string;
    oci?: string;
    equity?: string;
  };
  dimensions: Dimensions;
};

export type DeferredTaxItemResult = {
  id: string;
  classification: "taxable" | "deductible" | "exempt" | "none";
  differenceMinor: number;
  /** Recognised DTA (deductible) or DTL (taxable) for this item. */
  recognisedMinor: number;
  /** Deductible tax effect not recognised under the recoverability cap. */
  unrecognisedMinor: number;
};

export type DeferredTaxResult = {
  items: DeferredTaxItemResult[];
  grossDeferredTaxAssetMinor: number;
  grossDeferredTaxLiabilityMinor: number;
  unrecognisedDeferredTaxAssetMinor: number;
  exemptDifferenceMinor: number;
  offsetApplied: boolean;
  presentedDeferredTaxAssetMinor: number;
  presentedDeferredTaxLiabilityMinor: number;
  /** Signed closing net by origin; positive = net DTA. */
  closingNetByOriginMinor: Record<TemporaryDifferenceOrigin, number>;
  /** Signed movement by origin (closing - opening); positive = net DTA up. */
  movementByOriginMinor: Record<TemporaryDifferenceOrigin, number>;
  /** Balanced proposal; empty when there is no movement. Never posted here. */
  journalProposal: JournalLineProposal[];
};

const ORIGINS: TemporaryDifferenceOrigin[] = ["profit_or_loss", "oci", "equity"];

function assertMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer minor`);
  }
}

function assertRate(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > 10_000) {
    throw new Error(`${name} must be an integer between 0 and 10000 basis points`);
  }
}

/** Exact tax effect: difference x rate, rounded once, half up. */
function taxEffect(differenceMinor: number, rateBasisPoints: number): number {
  const numerator = BigInt(differenceMinor) * BigInt(rateBasisPoints);
  const rounded = (numerator + 5_000n) / 10_000n;
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("deferred tax amount exceeds safe integer range");
  }
  return Number(rounded);
}

function classify(item: TemporaryDifference): "taxable" | "deductible" | "none" {
  const diff = item.carryingMinor - item.taxBaseMinor;
  if (diff === 0) return "none";
  if (item.kind === "asset") return diff > 0 ? "taxable" : "deductible";
  return diff > 0 ? "deductible" : "taxable";
}

export function deferredTax(input: DeferredTaxInput): DeferredTaxResult {
  const seen = new Set<string>();
  for (const item of input.items) {
    if (!item.id) throw new Error("temporary difference id is required");
    if (seen.has(item.id)) throw new Error(`duplicate temporary difference id: ${item.id}`);
    seen.add(item.id);
    assertMinor(item.carryingMinor, `${item.id}.carryingMinor`);
    assertMinor(item.taxBaseMinor, `${item.id}.taxBaseMinor`);
    assertRate(item.rateBasisPoints, `${item.id}.rateBasisPoints`);
    if (!ORIGINS.includes(item.origin)) throw new Error(`${item.id}.origin is invalid`);
  }
  const unusedLosses = input.unusedLossesMinor ?? 0;
  const unusedCredits = input.unusedCreditsMinor ?? 0;
  assertMinor(unusedLosses, "unusedLossesMinor");
  assertMinor(unusedCredits, "unusedCreditsMinor");
  if (unusedLosses > 0 && input.lossRateBasisPoints === undefined) {
    throw new Error("lossRateBasisPoints is required when unused losses are present");
  }
  if (input.lossRateBasisPoints !== undefined) {
    assertRate(input.lossRateBasisPoints, "lossRateBasisPoints");
  }
  const cap = input.probableFutureTaxableProfitMinor;
  if (cap !== undefined) assertMinor(cap, "probableFutureTaxableProfitMinor");

  const accountCodes = [
    input.accounts.deferredTaxAsset,
    input.accounts.deferredTaxLiability,
    input.accounts.taxExpense,
  ];
  if (accountCodes.some((code) => !code)) throw new Error("deferred tax accounts are required");
  if (new Set(accountCodes).size !== accountCodes.length) {
    throw new Error("deferred tax asset, liability and expense accounts must differ");
  }
  if (!input.dimensions.companyId) throw new Error("dimensions.companyId is required");

  // Remaining deductible base the recoverability cap still allows, in minor
  // units of taxable profit. Credits consume cap at their grossed-up base
  // only through the tax amount check below; see note at the credit step.
  let capRemaining = cap;
  const takeCap = (baseMinor: number): number => {
    if (capRemaining === undefined) return baseMinor;
    const allowed = Math.min(baseMinor, capRemaining);
    capRemaining -= allowed;
    return allowed;
  };

  const items: DeferredTaxItemResult[] = [];
  let grossDta = 0;
  let grossDtl = 0;
  let unrecognisedDta = 0;
  let exemptDifference = 0;
  const closingNet: Record<TemporaryDifferenceOrigin, number> = {
    profit_or_loss: 0,
    oci: 0,
    equity: 0,
  };

  for (const item of input.items) {
    const difference = Math.abs(item.carryingMinor - item.taxBaseMinor);
    if (item.exemptInitialRecognition) {
      exemptDifference += difference;
      items.push({
        id: item.id,
        classification: "exempt",
        differenceMinor: difference,
        recognisedMinor: 0,
        unrecognisedMinor: 0,
      });
      continue;
    }
    const classification = classify(item);
    if (classification === "none") {
      items.push({
        id: item.id,
        classification,
        differenceMinor: 0,
        recognisedMinor: 0,
        unrecognisedMinor: 0,
      });
      continue;
    }
    if (classification === "taxable") {
      const recognised = taxEffect(difference, item.rateBasisPoints);
      grossDtl += recognised;
      closingNet[item.origin] -= recognised;
      items.push({
        id: item.id,
        classification,
        differenceMinor: difference,
        recognisedMinor: recognised,
        unrecognisedMinor: 0,
      });
    } else {
      const allowedBase = takeCap(difference);
      const recognised = taxEffect(allowedBase, item.rateBasisPoints);
      const unrecognised = taxEffect(difference, item.rateBasisPoints) - recognised;
      grossDta += recognised;
      unrecognisedDta += unrecognised;
      closingNet[item.origin] += recognised;
      items.push({
        id: item.id,
        classification,
        differenceMinor: difference,
        recognisedMinor: recognised,
        unrecognisedMinor: unrecognised,
      });
    }
  }

  if (unusedLosses > 0) {
    const rate = input.lossRateBasisPoints as number;
    const allowedBase = takeCap(unusedLosses);
    const recognised = taxEffect(allowedBase, rate);
    const unrecognised = taxEffect(unusedLosses, rate) - recognised;
    grossDta += recognised;
    unrecognisedDta += unrecognised;
    closingNet.profit_or_loss += recognised;
    items.push({
      id: "unused-tax-losses",
      classification: "deductible",
      differenceMinor: unusedLosses,
      recognisedMinor: recognised,
      unrecognisedMinor: unrecognised,
    });
  }

  if (unusedCredits > 0) {
    // A credit is already a tax amount: it is recognised only while cap
    // remains, pro-rated by the share of cap left against the credit's
    // implied base at the loss rate when one is supplied; without a rate
    // the caller asserts recoverability and the credit is taken in full
    // only when no cap binds at all.
    let recognised = unusedCredits;
    if (capRemaining !== undefined) {
      if (input.lossRateBasisPoints === undefined || input.lossRateBasisPoints === 0) {
        throw new Error(
          "lossRateBasisPoints is required to cap unused credits by probable profit",
        );
      }
      const impliedBase = Math.floor((unusedCredits * 10_000) / input.lossRateBasisPoints);
      const allowedBase = takeCap(impliedBase);
      recognised =
        impliedBase === 0 ? unusedCredits : Math.floor((unusedCredits * allowedBase) / impliedBase);
    }
    grossDta += recognised;
    unrecognisedDta += unusedCredits - recognised;
    closingNet.profit_or_loss += recognised;
    items.push({
      id: "unused-tax-credits",
      classification: "deductible",
      differenceMinor: unusedCredits,
      recognisedMinor: recognised,
      unrecognisedMinor: unusedCredits - recognised,
    });
  }

  const offsetApplied =
    input.offset.legallyEnforceableRight &&
    input.offset.sameTaxAuthority &&
    input.offset.sameTaxableEntity;
  const offsetAmount = offsetApplied ? Math.min(grossDta, grossDtl) : 0;

  const openingNet = input.opening?.netByOriginMinor ?? {
    profit_or_loss: 0,
    oci: 0,
    equity: 0,
  };
  const openingDta = input.opening?.grossDeferredTaxAssetMinor ?? 0;
  const openingDtl = input.opening?.grossDeferredTaxLiabilityMinor ?? 0;
  assertMinor(openingDta, "opening.grossDeferredTaxAssetMinor");
  assertMinor(openingDtl, "opening.grossDeferredTaxLiabilityMinor");
  const openingNetTotal = ORIGINS.reduce((sum, origin) => sum + openingNet[origin], 0);
  if (openingNetTotal !== openingDta - openingDtl) {
    throw new Error("opening net by origin must sum to opening gross DTA - gross DTL");
  }
  const movement: Record<TemporaryDifferenceOrigin, number> = {
    profit_or_loss: closingNet.profit_or_loss - openingNet.profit_or_loss,
    oci: closingNet.oci - openingNet.oci,
    equity: closingNet.equity - openingNet.equity,
  };

  const journalProposal: JournalLineProposal[] = [];
  const pushLine = (accountCode: string, debitMinor: number, creditMinor: number) => {
    if (debitMinor === 0 && creditMinor === 0) return;
    journalProposal.push({ accountCode, debitMinor, creditMinor, ...input.dimensions });
  };
  // Balance-sheet side from the gross movements; counterpart side split by
  // origin (IAS 12.58/12.61A). Both sides sum to the same net movement.
  const dtaDelta = grossDta - openingDta;
  const dtlDelta = grossDtl - openingDtl;
  if (dtaDelta > 0) pushLine(input.accounts.deferredTaxAsset, dtaDelta, 0);
  if (dtaDelta < 0) pushLine(input.accounts.deferredTaxAsset, 0, -dtaDelta);
  if (dtlDelta > 0) pushLine(input.accounts.deferredTaxLiability, 0, dtlDelta);
  if (dtlDelta < 0) pushLine(input.accounts.deferredTaxLiability, -dtlDelta, 0);
  for (const origin of ORIGINS) {
    const delta = movement[origin];
    if (delta === 0) continue;
    const counterpart =
      origin === "profit_or_loss"
        ? input.accounts.taxExpense
        : origin === "oci"
          ? input.accounts.oci
          : input.accounts.equity;
    if (!counterpart) {
      throw new Error(
        `accounts.${origin === "oci" ? "oci" : "equity"} is required for ${origin} movement`,
      );
    }
    if (delta > 0) pushLine(counterpart, 0, delta);
    else pushLine(counterpart, -delta, 0);
  }
  if (journalProposal.length > 0) assertBalanced(journalProposal);

  return {
    items,
    grossDeferredTaxAssetMinor: grossDta,
    grossDeferredTaxLiabilityMinor: grossDtl,
    unrecognisedDeferredTaxAssetMinor: unrecognisedDta,
    exemptDifferenceMinor: exemptDifference,
    offsetApplied,
    presentedDeferredTaxAssetMinor: grossDta - offsetAmount,
    presentedDeferredTaxLiabilityMinor: grossDtl - offsetAmount,
    closingNetByOriginMinor: closingNet,
    movementByOriginMinor: movement,
    journalProposal,
  };
}
