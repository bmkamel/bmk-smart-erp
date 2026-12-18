/**
 * Group consolidation & intercompany suite — acquisition accounting,
 * eliminations, NCI, foreign-operation translation, equity method and
 * consolidation controls (Nexus-5Batch-4/5, 2026-12-18).
 *
 * RTM FIN-026 (intercompany and Gate 4) was the largest remaining P1
 * finance scope with no area, screen or calculation core, and group-first
 * consolidation is a governing-vision capability (multi-company groups,
 * cross-company access only for authorised intercompany users). This is
 * that missing core: pure calculation/state logic in integer minor units
 * with fail-closed validation and balanced elimination-journal proposals.
 *
 * Standards implemented as calculation rules, never as legal advice:
 * - IFRS 3 acquisition: goodwill under both NCI measurement bases
 *   (proportionate share of identifiable net assets, or NCI at fair
 *   value = full goodwill); a bargain purchase is a gain, never negative
 *   goodwill. Acceptance: 80% for 960,000 over net assets of 1,000,000
 *   gives NCI 200,000 and goodwill 160,000 proportionate, or goodwill
 *   210,000 with NCI at a fair value of 250,000.
 * - IFRS 10 NCI roll-forward: opening + share of profit + share of OCI
 *   - share of dividends; losses are attributed even into a debit NCI
 *   balance. Acceptance: 200,000 + 30,000 + 2,000 - 10,000 = 222,000.
 * - Eliminations, each a balanced journal proposal: investment against
 *   subsidiary equity at acquisition (goodwill and NCI recognised),
 *   intercompany balances (a mismatch is reported, never plugged),
 *   intercompany sales with unrealised profit in closing inventory
 *   (downstream borne by the parent, upstream shared with NCI),
 *   intercompany loan interest, subsidiary dividends, and unrealised
 *   profit on an intra-group fixed-asset transfer released through
 *   excess depreciation. Acceptance: sales 500,000 at 20% margin with
 *   40% unsold leave unrealised profit 40,000; upstream, NCI bears 8,000.
 * - IAS 21 translation of a foreign operation: assets/liabilities at
 *   the closing rate, income at the average rate, opening equity at the
 *   historical rate, dividends at the payment-date rate; the difference
 *   is the cumulative translation adjustment in OCI, split between
 *   parent and NCI — computed and labelled, never hidden in profit.
 *   Acceptance: net assets FC 1,200,000 at 0.25 = 300,000 against
 *   equity 180,000 + profit 84,000 - dividends 12,250 gives CTA 48,250.
 * - IAS 28 equity method: cost + share of profit/OCI - dividends -
 *   impairment; losses stop at a zero carrying amount unless the
 *   investor has an obligation, unrecognised losses are tracked and
 *   absorbed by later profits before income resumes. Acceptance:
 *   400,000 + 60,000 - 15,000 - 20,000 = 425,000.
 * - IFRS 10 ownership changes: buying more without losing control is an
 *   equity transaction (difference to parent equity, no profit or loss,
 *   no goodwill change); losing control derecognises net assets and NCI,
 *   remeasures any retained interest at fair value, and the difference
 *   is the disposal gain/loss. Acceptance: proceeds 1,100,000 + retained
 *   260,000 + NCI 222,000 - net assets 1,400,000 = gain 182,000.
 * - Consolidation worksheet: entity trial balances plus elimination
 *   journals aggregate account by account and must balance exactly; a
 *   duplicate entity or an unbalanced entity balance fails closed.
 * - Intercompany matching: counterparty pairs are matched within a
 *   caller tolerance; differences are listed with both sides, never
 *   netted away silently.
 * - Controls: draft -> matched -> eliminations_reviewed -> approved ->
 *   published, with preparer unable to review/approve their own pack
 *   and approver unable to publish.
 *
 * Honest boundary: calculation/proposals only. Cross-company data access
 * stays restricted to users authorised in the group companies for
 * intercompany (owner rule); persistence tables/RPCs, entity packs and
 * published consolidated statements await an owner-approved Lovable
 * managed migration (0070-0076 also still code only), and posting then
 * follows the per-company policy. RTM stays 0/106 (FIN-026 not accepted),
 * Blueprint stays review_candidate; no live consolidation capability is
 * claimed.
 */
import { assertBalanced, type Dimensions, type JournalLineProposal } from "./financialEngines";

function assertMinor(value: number, name: string, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer minor`);
  }
}
function assertSignedMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${name} must be an integer minor amount`);
  }
}
function assertBps(value: number, name: string, max = 10_000): void {
  if (!Number.isSafeInteger(value) || value <= 0 || value > max) {
    throw new Error(`${name} must be an integer between 1 and ${max} basis points`);
  }
}
/** Exact rational amount * numerator / denominator, rounded half up once. */
function prorate(amountMinor: number, numerator: number, denominator: number): number {
  const sign = amountMinor < 0 ? -1 : 1;
  const n = BigInt(Math.abs(amountMinor)) * BigInt(numerator);
  const d = BigInt(denominator);
  return sign * Number((2n * n + d) / (2n * d));
}
/** Basis-points share of a signed amount, rounded half up once. */
function share(amountMinor: number, bps: number): number {
  return prorate(amountMinor, bps, 10_000);
}
function line(
  accountCode: string,
  debitMinor: number,
  creditMinor: number,
  dimensions: Dimensions,
): JournalLineProposal {
  if (!accountCode.trim()) throw new Error("account code is required");
  return { accountCode, debitMinor, creditMinor, ...dimensions };
}
function balanced(lines: JournalLineProposal[]): JournalLineProposal[] {
  const kept = lines.filter((l) => l.debitMinor > 0 || l.creditMinor > 0);
  assertBalanced(kept);
  return kept;
}

// ------------------------------------------------------------- acquisition
export type AcquisitionInput = {
  /** Parent ownership in basis points, 1..10000. Control is asserted by
   *  the caller (IFRS 10 power/returns/linkage assessment is judgement,
   *  not arithmetic); below 5001 bps a control basis note is required. */
  ownershipBps: number;
  controlBasis?: string;
  considerationMinor: number;
  /** Fair value of identifiable net assets acquired. */
  identifiableNetAssetsMinor: number;
  /** NCI measurement: proportionate share, or fair value (full goodwill). */
  nciBasis: "proportionate" | "fair_value";
  nciFairValueMinor?: number;
};
export type AcquisitionResult = {
  ownershipBps: number;
  nciBps: number;
  nciMinor: number;
  goodwillMinor: number;
  bargainPurchaseGainMinor: number;
};

export function acquisitionAccounting(input: AcquisitionInput): AcquisitionResult {
  assertBps(input.ownershipBps, "ownership");
  assertMinor(input.considerationMinor, "consideration");
  assertSignedMinor(input.identifiableNetAssetsMinor, "identifiable net assets");
  if (input.ownershipBps <= 5_000 && !input.controlBasis?.trim()) {
    throw new Error(
      "control at or below 50% requires a documented IFRS 10 control basis (power, variable returns, linkage)",
    );
  }
  const nciBps = 10_000 - input.ownershipBps;
  let nciMinor: number;
  if (input.nciBasis === "fair_value") {
    if (input.nciFairValueMinor === undefined) {
      throw new Error("fair-value NCI basis requires the NCI fair value");
    }
    assertMinor(input.nciFairValueMinor, "NCI fair value", true);
    if (nciBps === 0 && input.nciFairValueMinor !== 0) {
      throw new Error("a wholly owned subsidiary has no NCI fair value");
    }
    nciMinor = input.nciFairValueMinor;
  } else {
    nciMinor = share(input.identifiableNetAssetsMinor, nciBps);
  }
  const excess = input.considerationMinor + nciMinor - input.identifiableNetAssetsMinor;
  return {
    ownershipBps: input.ownershipBps,
    nciBps,
    nciMinor,
    goodwillMinor: Math.max(excess, 0),
    bargainPurchaseGainMinor: Math.max(-excess, 0),
  };
}

// --------------------------------------------------------------------- NCI
export type NciRollForwardInput = {
  openingMinor: number;
  nciBps: number;
  subsidiaryProfitMinor: number;
  subsidiaryOciMinor?: number;
  subsidiaryDividendsMinor?: number;
};
export type NciRollForwardResult = {
  openingMinor: number;
  shareOfProfitMinor: number;
  shareOfOciMinor: number;
  shareOfDividendsMinor: number;
  closingMinor: number;
};

export function nciRollForward(input: NciRollForwardInput): NciRollForwardResult {
  assertSignedMinor(input.openingMinor, "opening NCI");
  if (!Number.isSafeInteger(input.nciBps) || input.nciBps < 0 || input.nciBps > 10_000) {
    throw new Error("NCI share must be an integer between 0 and 10000 basis points");
  }
  assertSignedMinor(input.subsidiaryProfitMinor, "subsidiary profit");
  assertSignedMinor(input.subsidiaryOciMinor ?? 0, "subsidiary OCI");
  assertMinor(input.subsidiaryDividendsMinor ?? 0, "subsidiary dividends", true);
  const shareOfProfitMinor = share(input.subsidiaryProfitMinor, input.nciBps);
  const shareOfOciMinor = share(input.subsidiaryOciMinor ?? 0, input.nciBps);
  const shareOfDividendsMinor = share(input.subsidiaryDividendsMinor ?? 0, input.nciBps);
  return {
    openingMinor: input.openingMinor,
    shareOfProfitMinor,
    shareOfOciMinor,
    shareOfDividendsMinor,
    // IFRS 10: losses keep being attributed even into a debit balance.
    closingMinor: input.openingMinor + shareOfProfitMinor + shareOfOciMinor - shareOfDividendsMinor,
  };
}

// -------------------------------------------------------------- eliminations
export type ConsolidationAccounts = {
  subsidiaryEquity: string;
  goodwill: string;
  investment: string;
  nci: string;
  bargainPurchaseGain: string;
  intercompanyReceivable: string;
  intercompanyPayable: string;
  sales: string;
  costOfSales: string;
  inventory: string;
  interestIncome: string;
  interestExpense: string;
  dividendIncome: string;
  dividendsPaid: string;
  fixedAssets: string;
  depreciationExpense: string;
  accumulatedDepreciation: string;
  gainOnDisposal: string;
};

export function investmentElimination(input: {
  subsidiaryEquityAtAcquisitionMinor: number;
  acquisition: AcquisitionResult;
  accounts: ConsolidationAccounts;
  dimensions: Dimensions;
}): JournalLineProposal[] {
  assertSignedMinor(input.subsidiaryEquityAtAcquisitionMinor, "subsidiary equity");
  const a = input.acquisition;
  const parentShare = share(input.subsidiaryEquityAtAcquisitionMinor, a.ownershipBps);
  const consideration = parentShare + a.goodwillMinor - a.bargainPurchaseGainMinor;
  if (consideration <= 0) throw new Error("derived consideration must be positive");
  return balanced([
    line(
      input.accounts.subsidiaryEquity,
      input.subsidiaryEquityAtAcquisitionMinor,
      0,
      input.dimensions,
    ),
    line(input.accounts.goodwill, a.goodwillMinor, 0, input.dimensions),
    line(input.accounts.investment, 0, consideration, input.dimensions),
    line(input.accounts.nci, 0, a.nciMinor, input.dimensions),
    line(input.accounts.bargainPurchaseGain, 0, a.bargainPurchaseGainMinor, input.dimensions),
  ]);
}

export type IntercompanyBalanceResult = {
  eliminatedMinor: number;
  /** Receivable minus payable; non-zero is a matching difference to
   *  investigate (timing, FX, unrecorded item) — never plugged. */
  differenceMinor: number;
  journal: JournalLineProposal[];
};

export function intercompanyBalanceElimination(input: {
  receivableMinor: number;
  payableMinor: number;
  accounts: ConsolidationAccounts;
  dimensions: Dimensions;
}): IntercompanyBalanceResult {
  assertMinor(input.receivableMinor, "intercompany receivable", true);
  assertMinor(input.payableMinor, "intercompany payable", true);
  const eliminatedMinor = Math.min(input.receivableMinor, input.payableMinor);
  const journal =
    eliminatedMinor === 0
      ? []
      : balanced([
          line(input.accounts.intercompanyPayable, eliminatedMinor, 0, input.dimensions),
          line(input.accounts.intercompanyReceivable, 0, eliminatedMinor, input.dimensions),
        ]);
  return {
    eliminatedMinor,
    differenceMinor: input.receivableMinor - input.payableMinor,
    journal,
  };
}

export type IntercompanySaleResult = {
  unrealisedProfitMinor: number;
  /** Portion of the unrealised profit borne by NCI (upstream only). */
  nciShareOfUnrealisedMinor: number;
  journal: JournalLineProposal[];
};

export function intercompanySaleElimination(input: {
  saleMinor: number;
  /** Gross margin on the intercompany sale, basis points of sale price. */
  marginBps: number;
  /** Share of the goods still in group inventory at period end, bps. */
  unsoldBps: number;
  direction: "downstream" | "upstream";
  nciBps?: number;
  accounts: ConsolidationAccounts;
  dimensions: Dimensions;
}): IntercompanySaleResult {
  assertMinor(input.saleMinor, "intercompany sale");
  assertBps(input.marginBps, "margin");
  if (!Number.isSafeInteger(input.unsoldBps) || input.unsoldBps < 0 || input.unsoldBps > 10_000) {
    throw new Error("unsold share must be an integer between 0 and 10000 basis points");
  }
  const unrealisedProfitMinor = share(share(input.saleMinor, input.marginBps), input.unsoldBps);
  let nciShareOfUnrealisedMinor = 0;
  if (input.direction === "upstream") {
    if (input.nciBps === undefined) {
      throw new Error("an upstream sale requires the subsidiary NCI share");
    }
    nciShareOfUnrealisedMinor = share(unrealisedProfitMinor, input.nciBps);
  }
  // Dr sales (full), Cr cost of sales (sale less unrealised profit),
  // Cr inventory (unrealised profit): group profit only on external sale.
  const journal = balanced([
    line(input.accounts.sales, input.saleMinor, 0, input.dimensions),
    line(input.accounts.costOfSales, 0, input.saleMinor - unrealisedProfitMinor, input.dimensions),
    line(input.accounts.inventory, 0, unrealisedProfitMinor, input.dimensions),
  ]);
  return { unrealisedProfitMinor, nciShareOfUnrealisedMinor, journal };
}

export function intercompanyInterestElimination(input: {
  interestMinor: number;
  accounts: ConsolidationAccounts;
  dimensions: Dimensions;
}): JournalLineProposal[] {
  assertMinor(input.interestMinor, "intercompany interest");
  return balanced([
    line(input.accounts.interestIncome, input.interestMinor, 0, input.dimensions),
    line(input.accounts.interestExpense, 0, input.interestMinor, input.dimensions),
  ]);
}

export type DividendEliminationResult = {
  parentShareMinor: number;
  nciShareMinor: number;
  journal: JournalLineProposal[];
};

export function dividendElimination(input: {
  subsidiaryDividendsMinor: number;
  ownershipBps: number;
  accounts: ConsolidationAccounts;
  dimensions: Dimensions;
}): DividendEliminationResult {
  assertMinor(input.subsidiaryDividendsMinor, "subsidiary dividends");
  assertBps(input.ownershipBps, "ownership");
  const parentShareMinor = share(input.subsidiaryDividendsMinor, input.ownershipBps);
  const nciShareMinor = input.subsidiaryDividendsMinor - parentShareMinor;
  // Only the parent's dividend income is eliminated; the NCI share is a
  // real distribution out of the group and reduces NCI (roll-forward).
  const journal = balanced([
    line(input.accounts.dividendIncome, parentShareMinor, 0, input.dimensions),
    line(input.accounts.dividendsPaid, 0, parentShareMinor, input.dimensions),
  ]);
  return { parentShareMinor, nciShareMinor, journal };
}

export type AssetTransferResult = {
  unrealisedProfitMinor: number;
  excessDepreciationPerYearMinor: number;
  /** Unrealised profit still embedded after the years elapsed. */
  remainingUnrealisedMinor: number;
  journal: JournalLineProposal[];
};

export function intraGroupAssetTransfer(input: {
  transferPriceMinor: number;
  carryingAmountMinor: number;
  remainingLifeYears: number;
  yearsElapsed: number;
  accounts: ConsolidationAccounts;
  dimensions: Dimensions;
}): AssetTransferResult {
  assertMinor(input.transferPriceMinor, "transfer price");
  assertMinor(input.carryingAmountMinor, "carrying amount", true);
  if (!Number.isSafeInteger(input.remainingLifeYears) || input.remainingLifeYears <= 0) {
    throw new Error("remaining life must be a positive integer of years");
  }
  if (
    !Number.isSafeInteger(input.yearsElapsed) ||
    input.yearsElapsed < 0 ||
    input.yearsElapsed > input.remainingLifeYears
  ) {
    throw new Error("years elapsed must be between 0 and the remaining life");
  }
  const unrealisedProfitMinor = input.transferPriceMinor - input.carryingAmountMinor;
  const excessDepreciationPerYearMinor = prorate(
    unrealisedProfitMinor,
    1,
    input.remainingLifeYears,
  );
  const released = excessDepreciationPerYearMinor * input.yearsElapsed;
  const remainingUnrealisedMinor =
    input.yearsElapsed === input.remainingLifeYears ? 0 : unrealisedProfitMinor - released;
  // Year-1 view: remove the gain, restate the asset, release one year of
  // excess depreciation. A transfer at a loss reverses the signs.
  const gain = unrealisedProfitMinor;
  const journal = balanced([
    line(input.accounts.gainOnDisposal, Math.max(gain, 0), Math.max(-gain, 0), input.dimensions),
    line(input.accounts.fixedAssets, Math.max(-gain, 0), Math.max(gain, 0), input.dimensions),
    line(
      input.accounts.accumulatedDepreciation,
      Math.max(excessDepreciationPerYearMinor, 0),
      Math.max(-excessDepreciationPerYearMinor, 0),
      input.dimensions,
    ),
    line(
      input.accounts.depreciationExpense,
      Math.max(-excessDepreciationPerYearMinor, 0),
      Math.max(excessDepreciationPerYearMinor, 0),
      input.dimensions,
    ),
  ]);
  return {
    unrealisedProfitMinor,
    excessDepreciationPerYearMinor,
    remainingUnrealisedMinor,
    journal,
  };
}

// ------------------------------------------------------- IAS 21 translation
export type TranslationInput = {
  assetsFcMinor: number;
  liabilitiesFcMinor: number;
  openingEquityFcMinor: number;
  profitFcMinor: number;
  dividendsFcMinor?: number;
  /** Presentation currency per 1 FC, scaled by 1,000,000 (0.25 -> 250000). */
  closingRateMicro: number;
  averageRateMicro: number;
  historicalRateMicro: number;
  dividendRateMicro?: number;
  nciBps?: number;
};
export type TranslationResult = {
  netAssetsMinor: number;
  openingEquityMinor: number;
  profitMinor: number;
  dividendsMinor: number;
  /** Cumulative translation adjustment recognised in OCI (signed). */
  ctaMinor: number;
  ctaParentMinor: number;
  ctaNciMinor: number;
};

function translate(amountFcMinor: number, rateMicro: number, name: string): number {
  assertSignedMinor(amountFcMinor, name);
  if (!Number.isSafeInteger(rateMicro) || rateMicro <= 0) {
    throw new Error(`${name} rate must be a positive micro-rate`);
  }
  return prorate(amountFcMinor, rateMicro, 1_000_000);
}

export function translateForeignOperation(input: TranslationInput): TranslationResult {
  assertMinor(input.assetsFcMinor, "assets", true);
  assertMinor(input.liabilitiesFcMinor, "liabilities", true);
  assertMinor(input.dividendsFcMinor ?? 0, "dividends", true);
  const netAssetsFc = input.assetsFcMinor - input.liabilitiesFcMinor;
  const equityFc = input.openingEquityFcMinor + input.profitFcMinor - (input.dividendsFcMinor ?? 0);
  if (netAssetsFc !== equityFc) {
    throw new Error(
      `foreign operation does not balance in FC: net assets ${netAssetsFc}, equity ${equityFc}`,
    );
  }
  const netAssetsMinor = translate(netAssetsFc, input.closingRateMicro, "closing");
  const openingEquityMinor = translate(
    input.openingEquityFcMinor,
    input.historicalRateMicro,
    "historical",
  );
  const profitMinor = translate(input.profitFcMinor, input.averageRateMicro, "average");
  const dividendsMinor = translate(
    input.dividendsFcMinor ?? 0,
    input.dividendRateMicro ?? input.averageRateMicro,
    "dividend",
  );
  const ctaMinor = netAssetsMinor - (openingEquityMinor + profitMinor - dividendsMinor);
  const nciBps = input.nciBps ?? 0;
  if (!Number.isSafeInteger(nciBps) || nciBps < 0 || nciBps > 10_000) {
    throw new Error("NCI share must be an integer between 0 and 10000 basis points");
  }
  const ctaNciMinor = share(ctaMinor, nciBps);
  return {
    netAssetsMinor,
    openingEquityMinor,
    profitMinor,
    dividendsMinor,
    ctaMinor,
    ctaParentMinor: ctaMinor - ctaNciMinor,
    ctaNciMinor,
  };
}

// --------------------------------------------------------- IAS 28 associate
export type EquityMethodInput = {
  openingCarryingMinor: number;
  ownershipBps: number;
  associateProfitMinor: number;
  associateOciMinor?: number;
  dividendsReceivedMinor?: number;
  impairmentMinor?: number;
  /** Losses recognised only to zero carrying amount unless true. */
  hasObligation?: boolean;
  unrecognisedLossesBroughtForwardMinor?: number;
};
export type EquityMethodResult = {
  shareOfProfitMinor: number;
  recognisedProfitMinor: number;
  shareOfOciMinor: number;
  dividendsMinor: number;
  impairmentMinor: number;
  closingCarryingMinor: number;
  unrecognisedLossesCarriedForwardMinor: number;
};

export function equityMethod(input: EquityMethodInput): EquityMethodResult {
  assertMinor(input.openingCarryingMinor, "opening carrying amount", true);
  assertBps(input.ownershipBps, "ownership");
  assertSignedMinor(input.associateProfitMinor, "associate profit");
  assertMinor(input.dividendsReceivedMinor ?? 0, "dividends received", true);
  assertMinor(input.impairmentMinor ?? 0, "impairment", true);
  assertMinor(
    input.unrecognisedLossesBroughtForwardMinor ?? 0,
    "unrecognised losses brought forward",
    true,
  );
  const shareOfProfitMinor = share(input.associateProfitMinor, input.ownershipBps);
  const shareOfOciMinor = share(input.associateOciMinor ?? 0, input.ownershipBps);
  const dividendsMinor = input.dividendsReceivedMinor ?? 0;
  const broughtForward = input.unrecognisedLossesBroughtForwardMinor ?? 0;
  let recognisedProfitMinor = shareOfProfitMinor;
  let unrecognised = broughtForward;
  let carrying = input.openingCarryingMinor + shareOfOciMinor - dividendsMinor;
  if (shareOfProfitMinor >= 0) {
    const absorbed = Math.min(broughtForward, shareOfProfitMinor);
    recognisedProfitMinor = shareOfProfitMinor - absorbed;
    unrecognised = broughtForward - absorbed;
    carrying += recognisedProfitMinor;
  } else if (input.hasObligation) {
    carrying += shareOfProfitMinor;
  } else {
    const recognisedLoss = Math.min(-shareOfProfitMinor, Math.max(carrying, 0));
    recognisedProfitMinor = -recognisedLoss;
    unrecognised = broughtForward + (-shareOfProfitMinor - recognisedLoss);
    carrying -= recognisedLoss;
  }
  const impairmentMinor = Math.min(input.impairmentMinor ?? 0, Math.max(carrying, 0));
  if ((input.impairmentMinor ?? 0) > Math.max(carrying, 0) && !input.hasObligation) {
    throw new Error("impairment cannot exceed the carrying amount");
  }
  carrying -= impairmentMinor;
  if (carrying < 0 && !input.hasObligation) {
    throw new Error("carrying amount cannot go negative without an obligation");
  }
  return {
    shareOfProfitMinor,
    recognisedProfitMinor,
    shareOfOciMinor,
    dividendsMinor,
    impairmentMinor,
    closingCarryingMinor: carrying,
    unrecognisedLossesCarriedForwardMinor: unrecognised,
  };
}

// ------------------------------------------- ownership changes and disposal
export type OwnershipChangeResult = {
  nciAdjustmentMinor: number;
  /** Difference recognised directly in parent equity (signed: positive
   *  is a debit/reduction of parent equity). Never profit or loss. */
  parentEquityDifferenceMinor: number;
};

export function ownershipChangeWithoutLossOfControl(input: {
  considerationMinor: number;
  /** Carrying amount of the NCI share acquired (positive) or sold
   *  (negative consideration/NCI for a partial disposal retaining
   *  control: pass both signed consistently). */
  nciCarryingAcquiredMinor: number;
}): OwnershipChangeResult {
  assertSignedMinor(input.considerationMinor, "consideration");
  assertSignedMinor(input.nciCarryingAcquiredMinor, "NCI carrying amount acquired");
  if (input.considerationMinor === 0 || input.nciCarryingAcquiredMinor === 0) {
    throw new Error("consideration and NCI carrying amount must be non-zero");
  }
  if (Math.sign(input.considerationMinor) !== Math.sign(input.nciCarryingAcquiredMinor)) {
    throw new Error("consideration and NCI movement must have the same direction");
  }
  return {
    nciAdjustmentMinor: -input.nciCarryingAcquiredMinor,
    parentEquityDifferenceMinor: input.considerationMinor - input.nciCarryingAcquiredMinor,
  };
}

export type DisposalResult = {
  gainMinor: number;
  retainedInterestMinor: number;
};

export function lossOfControlDisposal(input: {
  proceedsMinor: number;
  retainedInterestFairValueMinor?: number;
  /** Consolidated carrying amount of net assets derecognised, including
   *  goodwill. */
  netAssetsDerecognisedMinor: number;
  nciDerecognisedMinor: number;
  /** Cumulative OCI relating to the subsidiary reclassified to profit
   *  or loss (signed: positive is a credit/gain). */
  ociReclassifiedMinor?: number;
}): DisposalResult {
  assertMinor(input.proceedsMinor, "proceeds", true);
  assertMinor(input.retainedInterestFairValueMinor ?? 0, "retained interest fair value", true);
  assertSignedMinor(input.netAssetsDerecognisedMinor, "net assets derecognised");
  assertSignedMinor(input.nciDerecognisedMinor, "NCI derecognised");
  assertSignedMinor(input.ociReclassifiedMinor ?? 0, "OCI reclassified");
  const gainMinor =
    input.proceedsMinor +
    (input.retainedInterestFairValueMinor ?? 0) +
    input.nciDerecognisedMinor -
    input.netAssetsDerecognisedMinor +
    (input.ociReclassifiedMinor ?? 0);
  return { gainMinor, retainedInterestMinor: input.retainedInterestFairValueMinor ?? 0 };
}

// ------------------------------------------------------------- worksheet
export type EntityTrialBalance = {
  entityId: string;
  lines: { accountCode: string; debitMinor: number; creditMinor: number }[];
};
export type WorksheetResult = {
  entityCount: number;
  aggregatedDebitMinor: number;
  eliminationDebitMinor: number;
  consolidated: { accountCode: string; debitMinor: number; creditMinor: number }[];
  consolidatedDebitMinor: number;
  consolidatedCreditMinor: number;
};

export function consolidationWorksheet(input: {
  entities: EntityTrialBalance[];
  eliminations: JournalLineProposal[][];
}): WorksheetResult {
  if (input.entities.length < 2) {
    throw new Error("consolidation requires at least two entities");
  }
  const seen = new Set<string>();
  const totals = new Map<string, { debitMinor: number; creditMinor: number }>();
  const add = (accountCode: string, debitMinor: number, creditMinor: number) => {
    const t = totals.get(accountCode) ?? { debitMinor: 0, creditMinor: 0 };
    t.debitMinor += debitMinor;
    t.creditMinor += creditMinor;
    totals.set(accountCode, t);
  };
  let aggregatedDebitMinor = 0;
  for (const entity of input.entities) {
    if (!entity.entityId.trim()) throw new Error("entity id is required");
    if (seen.has(entity.entityId)) {
      throw new Error(`duplicate entity in consolidation: ${entity.entityId}`);
    }
    seen.add(entity.entityId);
    let debit = 0;
    let credit = 0;
    for (const l of entity.lines) {
      assertMinor(l.debitMinor, "trial balance debit", true);
      assertMinor(l.creditMinor, "trial balance credit", true);
      if (l.debitMinor > 0 && l.creditMinor > 0) {
        throw new Error(`account ${l.accountCode} has both debit and credit`);
      }
      debit += l.debitMinor;
      credit += l.creditMinor;
      add(l.accountCode, l.debitMinor, l.creditMinor);
    }
    if (debit !== credit || debit === 0) {
      throw new Error(
        `entity ${entity.entityId} trial balance is not balanced: debit ${debit}, credit ${credit}`,
      );
    }
    aggregatedDebitMinor += debit;
  }
  let eliminationDebitMinor = 0;
  for (const journal of input.eliminations) {
    assertBalanced(journal);
    for (const l of journal) {
      eliminationDebitMinor += l.debitMinor;
      add(l.accountCode, l.debitMinor, l.creditMinor);
    }
  }
  const consolidated = [...totals.entries()]
    .map(([accountCode, t]) => {
      const net = t.debitMinor - t.creditMinor;
      return {
        accountCode,
        debitMinor: Math.max(net, 0),
        creditMinor: Math.max(-net, 0),
      };
    })
    .filter((l) => l.debitMinor > 0 || l.creditMinor > 0)
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode));
  const consolidatedDebitMinor = consolidated.reduce((s, l) => s + l.debitMinor, 0);
  const consolidatedCreditMinor = consolidated.reduce((s, l) => s + l.creditMinor, 0);
  if (consolidatedDebitMinor !== consolidatedCreditMinor) {
    throw new Error("consolidated trial balance does not balance");
  }
  return {
    entityCount: input.entities.length,
    aggregatedDebitMinor,
    eliminationDebitMinor,
    consolidated,
    consolidatedDebitMinor,
    consolidatedCreditMinor,
  };
}

// -------------------------------------------------------- IC matching report
export type IntercompanyPair = {
  pairId: string;
  entityA: string;
  entityB: string;
  /** A's receivable from B. */
  receivableMinor: number;
  /** B's payable to A. */
  payableMinor: number;
};
export type MatchingResult = {
  matched: IntercompanyPair[];
  differences: (IntercompanyPair & { differenceMinor: number })[];
  totalDifferenceMinor: number;
};

export function intercompanyMatching(input: {
  pairs: IntercompanyPair[];
  toleranceMinor?: number;
}): MatchingResult {
  assertMinor(input.toleranceMinor ?? 0, "tolerance", true);
  const seen = new Set<string>();
  const matched: IntercompanyPair[] = [];
  const differences: MatchingResult["differences"] = [];
  for (const pair of input.pairs) {
    if (!pair.pairId.trim() || seen.has(pair.pairId)) {
      throw new Error(`duplicate or empty intercompany pair id: ${pair.pairId}`);
    }
    seen.add(pair.pairId);
    if (pair.entityA === pair.entityB) {
      throw new Error(`intercompany pair ${pair.pairId} is within one entity`);
    }
    assertMinor(pair.receivableMinor, "receivable", true);
    assertMinor(pair.payableMinor, "payable", true);
    const differenceMinor = pair.receivableMinor - pair.payableMinor;
    if (Math.abs(differenceMinor) <= (input.toleranceMinor ?? 0)) matched.push(pair);
    else differences.push({ ...pair, differenceMinor });
  }
  return {
    matched,
    differences,
    totalDifferenceMinor: differences.reduce((s, d) => s + d.differenceMinor, 0),
  };
}

// ---------------------------------------------------------------- controls
export type ConsolidationStatus =
  "draft" | "matched" | "eliminations_reviewed" | "approved" | "published";
export type ConsolidationControl = {
  status: ConsolidationStatus;
  preparedBy?: string;
  reviewedBy?: string;
  approvedBy?: string;
  publishedBy?: string;
};

export function advanceConsolidation(
  control: ConsolidationControl,
  actor: string,
): ConsolidationControl {
  if (!actor.trim()) throw new Error("actor is required");
  switch (control.status) {
    case "draft":
      return { status: "matched", preparedBy: actor };
    case "matched":
      if (actor === control.preparedBy) {
        throw new Error("preparer cannot review their own consolidation pack");
      }
      return { ...control, status: "eliminations_reviewed", reviewedBy: actor };
    case "eliminations_reviewed":
      if (actor === control.preparedBy) {
        throw new Error("preparer cannot approve their own consolidation pack");
      }
      return { ...control, status: "approved", approvedBy: actor };
    case "approved":
      if (actor === control.approvedBy) {
        throw new Error("approver cannot publish the consolidation pack");
      }
      return { ...control, status: "published", publishedBy: actor };
    case "published":
      throw new Error("a published consolidation pack cannot advance further");
  }
}
