/**
 * Parallel ledgers & multi-GAAP reporting core (Nexus-5Batch-5/5,
 * 2026-12-18) — RTM FIN-024.
 *
 * Owner rule implemented here: the governing accounting principle is
 * configurable per entity/jurisdiction — IFRS is never imposed on
 * everyone. One company keeps a primary ledger (its governing
 * principle) plus parallel ledgers (local GAAP, tax, statutory,
 * management), each with its own currency and fiscal calendar.
 * Common postings reach every ledger; ledger-specific postings reach
 * exactly one. Balances, period close and reversals are therefore
 * independent per ledger, and a consolidation reads exactly one
 * ledger per entity so nothing is double-counted.
 *
 * Pure calculation/state logic in integer minor units, fail-closed.
 * Nothing here saves or posts: persistence tables/RPCs await an
 * owner-approved Lovable managed migration (0070-0076 also still code
 * only), posting then follows the per-company policy, and which
 * principle governs an entity is the owner's/jurisdiction's decision,
 * never hard-coded here. RTM stays 0/106 (FIN-024 not accepted),
 * Blueprint stays review_candidate; no live parallel-ledger
 * capability is claimed.
 *
 * Rules implemented:
 * - Ledger set: exactly one primary, unique ids/codes, ISO currency,
 *   fiscal-year start month, a stated reporting purpose per ledger.
 * - Posting: every entry balanced, duplicates refused; common entries
 *   apply to all ledgers, specific entries to their target only.
 * - Trial balance per ledger from its own postings only; totals tie.
 * - GAAP-difference adjustments (depreciation life, revenue timing,
 *   provision recognition, capitalisation, inventory valuation) as
 *   balanced ledger-specific journal proposals with signed amounts.
 * - Reconciliation primary vs parallel: every account difference is
 *   explained by adjustment category; any unexplained remainder is
 *   reported, never plugged.
 * - Period close per ledger (open -> soft_closed -> closed, reopen
 *   only with a different approver), closing proposal to retained
 *   earnings from that ledger's own revenue/expense balances;
 *   closing one ledger never closes another; posting into a closed
 *   period fails closed.
 * - Ledger-specific reversal: reversing a common entry in one ledger
 *   creates a specific reversal there and leaves other ledgers
 *   untouched.
 * - Reporting selection: exactly one ledger per purpose; a
 *   consolidation selection names exactly one ledger per entity.
 * - Presentation-currency translation of a trial balance at an exact
 *   rational rate, rounding difference carried to a CTA line so the
 *   translated balance still ties exactly.
 * - Adjustment controls: draft -> reviewed -> approved -> posted
 *   with preparer/reviewer/approver/poster separation; a posted
 *   adjustment is immutable.
 */

function assertMinor(value: number, name: string, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer minor`);
  }
}
function assertSignedMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) throw new Error(`${name} must be an integer minor`);
}
function assertBps(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > 10_000) {
    throw new Error(`${name} must be an integer between 0 and 10000 basis points`);
  }
}
function assertText(value: string, name: string): void {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${name} is required`);
}
/** Exact rational amount * numerator / denominator, rounded half up once (signed). */
function prorate(amountMinor: number, numerator: number, denominator: number): number {
  const sign = amountMinor < 0 ? -1n : 1n;
  const n = BigInt(Math.abs(amountMinor)) * BigInt(numerator);
  const d = BigInt(denominator);
  return Number(sign * ((2n * n + d) / (2n * d)));
}
const share = (amountMinor: number, bps: number) => prorate(amountMinor, bps, 10_000);

// ---------------------------------------------------------------- ledgers
export type AccountingPrinciple = "IFRS" | "local_gaap" | "tax" | "statutory" | "management";
export type ReportingPurpose =
  "financial_statements" | "tax_filing" | "statutory_filing" | "management" | "consolidation";

export type LedgerDefinition = {
  id: string;
  code: string;
  principle: AccountingPrinciple;
  currency: string;
  fiscalYearStartMonth: number;
  isPrimary: boolean;
  purposes: ReportingPurpose[];
};

export function validateLedgerSet(ledgers: LedgerDefinition[]): LedgerDefinition {
  if (!Array.isArray(ledgers) || ledgers.length === 0)
    throw new Error("at least one ledger is required");
  const ids = new Set<string>();
  const codes = new Set<string>();
  for (const l of ledgers) {
    assertText(l.id, "ledger id");
    assertText(l.code, "ledger code");
    if (ids.has(l.id)) throw new Error(`duplicate ledger id ${l.id}`);
    if (codes.has(l.code)) throw new Error(`duplicate ledger code ${l.code}`);
    ids.add(l.id);
    codes.add(l.code);
    if (!/^[A-Z]{3}$/.test(l.currency))
      throw new Error(`ledger ${l.code} currency must be an ISO 4217 code`);
    if (
      !Number.isSafeInteger(l.fiscalYearStartMonth) ||
      l.fiscalYearStartMonth < 1 ||
      l.fiscalYearStartMonth > 12
    ) {
      throw new Error(`ledger ${l.code} fiscalYearStartMonth must be 1-12`);
    }
    if (!Array.isArray(l.purposes) || l.purposes.length === 0) {
      throw new Error(`ledger ${l.code} must state at least one reporting purpose`);
    }
    if (new Set(l.purposes).size !== l.purposes.length)
      throw new Error(`ledger ${l.code} purposes must be unique`);
  }
  const primaries = ledgers.filter((l) => l.isPrimary);
  if (primaries.length !== 1) throw new Error("exactly one primary ledger is required");
  return primaries[0]!;
}

export function selectReportingLedger(
  ledgers: LedgerDefinition[],
  purpose: ReportingPurpose,
): LedgerDefinition {
  validateLedgerSet(ledgers);
  const matches = ledgers.filter((l) => l.purposes.includes(purpose));
  if (matches.length === 0) throw new Error(`no ledger serves purpose ${purpose}`);
  if (matches.length > 1)
    throw new Error(
      `purpose ${purpose} is served by ${matches.length} ledgers; exactly one must serve it`,
    );
  return matches[0]!;
}

/** A consolidation reads exactly one ledger per entity — never two. */
export function validateConsolidationSelection(
  selection: { entityId: string; ledgerId: string }[],
  ledgersByEntity: Record<string, LedgerDefinition[]>,
): void {
  const seen = new Set<string>();
  for (const s of selection) {
    assertText(s.entityId, "entity id");
    if (seen.has(s.entityId))
      throw new Error(`entity ${s.entityId} selected twice; consolidation would double-count`);
    seen.add(s.entityId);
    const ledgers = ledgersByEntity[s.entityId];
    if (!ledgers) throw new Error(`entity ${s.entityId} has no ledger set`);
    validateLedgerSet(ledgers);
    if (!ledgers.some((l) => l.id === s.ledgerId))
      throw new Error(`ledger ${s.ledgerId} does not belong to entity ${s.entityId}`);
  }
  for (const entityId of Object.keys(ledgersByEntity)) {
    if (!seen.has(entityId))
      throw new Error(`entity ${entityId} has no consolidation ledger selected`);
  }
}

// ---------------------------------------------------------------- posting
export type LedgerJournalLine = { account: string; debitMinor: number; creditMinor: number };
export type LedgerJournalEntry = {
  id: string;
  period: string;
  scope: "common" | "ledger_specific";
  targetLedgerId?: string;
  category: string;
  lines: LedgerJournalLine[];
};

function assertEntry(entry: LedgerJournalEntry, ledgers: LedgerDefinition[]): void {
  assertText(entry.id, "entry id");
  assertText(entry.period, "entry period");
  assertText(entry.category, "entry category");
  if (entry.scope === "ledger_specific") {
    if (!entry.targetLedgerId)
      throw new Error(`entry ${entry.id} is ledger_specific without a target ledger`);
    if (!ledgers.some((l) => l.id === entry.targetLedgerId)) {
      throw new Error(`entry ${entry.id} targets unknown ledger ${entry.targetLedgerId}`);
    }
  } else if (entry.scope === "common") {
    if (entry.targetLedgerId)
      throw new Error(`entry ${entry.id} is common but names a target ledger`);
  } else {
    throw new Error(`entry ${entry.id} has unknown scope`);
  }
  if (!Array.isArray(entry.lines) || entry.lines.length < 2)
    throw new Error(`entry ${entry.id} needs at least two lines`);
  let debit = 0;
  let credit = 0;
  for (const line of entry.lines) {
    assertText(line.account, "line account");
    assertMinor(line.debitMinor, "line debit", true);
    assertMinor(line.creditMinor, "line credit", true);
    if (line.debitMinor > 0 && line.creditMinor > 0)
      throw new Error(`entry ${entry.id} line ${line.account} is both debit and credit`);
    if (line.debitMinor === 0 && line.creditMinor === 0)
      throw new Error(`entry ${entry.id} line ${line.account} is zero`);
    debit += line.debitMinor;
    credit += line.creditMinor;
  }
  if (debit !== credit)
    throw new Error(`entry ${entry.id} is unbalanced: debit ${debit} != credit ${credit}`);
}

export function entryAppliesTo(entry: LedgerJournalEntry, ledgerId: string): boolean {
  return entry.scope === "common" || entry.targetLedgerId === ledgerId;
}

export type TrialBalance = {
  ledgerId: string;
  /** Signed balance per account: debit positive, credit negative. */
  balances: Record<string, number>;
  totalDebitMinor: number;
  totalCreditMinor: number;
  entryIds: string[];
};

export function trialBalance(
  ledger: LedgerDefinition,
  entries: LedgerJournalEntry[],
  ledgers: LedgerDefinition[],
): TrialBalance {
  validateLedgerSet(ledgers);
  const ids = new Set<string>();
  const balances: Record<string, number> = {};
  const entryIds: string[] = [];
  for (const entry of entries) {
    assertEntry(entry, ledgers);
    if (ids.has(entry.id)) throw new Error(`duplicate entry id ${entry.id}`);
    ids.add(entry.id);
    if (!entryAppliesTo(entry, ledger.id)) continue;
    entryIds.push(entry.id);
    for (const line of entry.lines) {
      balances[line.account] = (balances[line.account] ?? 0) + line.debitMinor - line.creditMinor;
    }
  }
  let totalDebitMinor = 0;
  let totalCreditMinor = 0;
  for (const v of Object.values(balances)) {
    if (v > 0) totalDebitMinor += v;
    else totalCreditMinor += -v;
  }
  if (totalDebitMinor !== totalCreditMinor)
    throw new Error(`trial balance for ${ledger.code} does not tie`);
  return { ledgerId: ledger.id, balances, totalDebitMinor, totalCreditMinor, entryIds };
}

export function allTrialBalances(
  ledgers: LedgerDefinition[],
  entries: LedgerJournalEntry[],
): TrialBalance[] {
  validateLedgerSet(ledgers);
  return ledgers.map((l) => trialBalance(l, entries, ledgers));
}

/** Profit of one ledger: revenue (credit) minus expense (debit) accounts given. */
export function ledgerProfitMinor(
  tb: TrialBalance,
  revenueAccounts: string[],
  expenseAccounts: string[],
): number {
  let profit = 0;
  for (const a of revenueAccounts) profit += -(tb.balances[a] ?? 0);
  for (const a of expenseAccounts) profit -= tb.balances[a] ?? 0;
  return profit;
}

/**
 * Reverse an entry inside ONE ledger. A common entry reversed in the
 * parallel ledger stays posted in the primary — that asymmetry is the
 * point of parallel ledgers, and it is explicit, never silent.
 */
export function reverseInLedger(
  entry: LedgerJournalEntry,
  ledgerId: string,
  reversalId: string,
  period: string,
  ledgers: LedgerDefinition[],
): LedgerJournalEntry {
  assertEntry(entry, ledgers);
  assertText(reversalId, "reversal id");
  if (reversalId === entry.id)
    throw new Error("reversal id must differ from the original entry id");
  if (!entryAppliesTo(entry, ledgerId)) {
    throw new Error(
      `entry ${entry.id} was never posted to ledger ${ledgerId}; nothing to reverse there`,
    );
  }
  return {
    id: reversalId,
    period,
    scope: "ledger_specific",
    targetLedgerId: ledgerId,
    category: `reversal:${entry.category}`,
    lines: entry.lines.map((l) => ({
      account: l.account,
      debitMinor: l.creditMinor,
      creditMinor: l.debitMinor,
    })),
  };
}

// ------------------------------------------------------- GAAP differences
export type GaapAdjustment = {
  category: string;
  /** Signed amount recognised in the parallel ledger beyond the primary. */
  differenceMinor: number;
  /** Balanced ledger-specific journal proposal; empty when difference is zero. */
  entry: LedgerJournalEntry | null;
};

function differenceEntry(
  id: string,
  period: string,
  targetLedgerId: string,
  category: string,
  differenceMinor: number,
  debitAccount: string,
  creditAccount: string,
): LedgerJournalEntry | null {
  if (differenceMinor === 0) return null;
  const amount = Math.abs(differenceMinor);
  const lines =
    differenceMinor > 0
      ? [
          { account: debitAccount, debitMinor: amount, creditMinor: 0 },
          { account: creditAccount, debitMinor: 0, creditMinor: amount },
        ]
      : [
          { account: creditAccount, debitMinor: amount, creditMinor: 0 },
          { account: debitAccount, debitMinor: 0, creditMinor: amount },
        ];
  return { id, period, scope: "ledger_specific", targetLedgerId, category, lines };
}

/** Straight-line depreciation under two useful lives (e.g. IFRS vs tax). */
export function depreciationDifference(input: {
  id: string;
  period: string;
  targetLedgerId: string;
  costMinor: number;
  residualMinor: number;
  primaryLifeYears: number;
  parallelLifeYears: number;
  elapsedYears: number;
  expenseAccount: string;
  accumulatedAccount: string;
}): GaapAdjustment & {
  primaryAnnualMinor: number;
  parallelAnnualMinor: number;
  accumulatedDifferenceMinor: number;
} {
  assertMinor(input.costMinor, "cost");
  assertMinor(input.residualMinor, "residual", true);
  if (input.residualMinor > input.costMinor) throw new Error("residual cannot exceed cost");
  for (const [v, n] of [
    [input.primaryLifeYears, "primary life"],
    [input.parallelLifeYears, "parallel life"],
    [input.elapsedYears, "elapsed years"],
  ] as const) {
    if (!Number.isSafeInteger(v) || v <= 0) throw new Error(`${n} must be a positive integer`);
  }
  const depreciable = input.costMinor - input.residualMinor;
  const annual = (life: number, year: number) =>
    year > life
      ? 0
      : prorate(depreciable, 1, life) +
        (year === life ? depreciable - prorate(depreciable, 1, life) * life : 0);
  const primaryAnnualMinor = annual(input.primaryLifeYears, input.elapsedYears);
  const parallelAnnualMinor = annual(input.parallelLifeYears, input.elapsedYears);
  const accumulated = (life: number) => {
    const years = Math.min(input.elapsedYears, life);
    return years === life ? depreciable : prorate(depreciable, years, life);
  };
  const accumulatedDifferenceMinor =
    accumulated(input.parallelLifeYears) - accumulated(input.primaryLifeYears);
  const differenceMinor = parallelAnnualMinor - primaryAnnualMinor;
  return {
    category: "depreciation",
    differenceMinor,
    primaryAnnualMinor,
    parallelAnnualMinor,
    accumulatedDifferenceMinor,
    entry: differenceEntry(
      input.id,
      input.period,
      input.targetLedgerId,
      "depreciation",
      differenceMinor,
      input.expenseAccount,
      input.accumulatedAccount,
    ),
  };
}

/** Revenue recognised to date under two principles (e.g. IFRS 15 vs tax). */
export function revenueTimingDifference(input: {
  id: string;
  period: string;
  targetLedgerId: string;
  contractMinor: number;
  primaryRecognisedBps: number;
  parallelRecognisedBps: number;
  deferredAccount: string;
  revenueAccount: string;
}): GaapAdjustment & { primaryRecognisedMinor: number; parallelRecognisedMinor: number } {
  assertMinor(input.contractMinor, "contract");
  assertBps(input.primaryRecognisedBps, "primary recognised");
  assertBps(input.parallelRecognisedBps, "parallel recognised");
  const primaryRecognisedMinor = share(input.contractMinor, input.primaryRecognisedBps);
  const parallelRecognisedMinor = share(input.contractMinor, input.parallelRecognisedBps);
  const differenceMinor = parallelRecognisedMinor - primaryRecognisedMinor;
  return {
    category: "revenue_timing",
    differenceMinor,
    primaryRecognisedMinor,
    parallelRecognisedMinor,
    entry: differenceEntry(
      input.id,
      input.period,
      input.targetLedgerId,
      "revenue_timing",
      differenceMinor,
      input.deferredAccount,
      input.revenueAccount,
    ),
  };
}

/** Provision recognised in one principle, not (fully) in the other. */
export function provisionDifference(input: {
  id: string;
  period: string;
  targetLedgerId: string;
  amountMinor: number;
  primaryRecognisedBps: number;
  parallelRecognisedBps: number;
  expenseAccount: string;
  provisionAccount: string;
}): GaapAdjustment {
  assertMinor(input.amountMinor, "provision amount");
  assertBps(input.primaryRecognisedBps, "primary recognised");
  assertBps(input.parallelRecognisedBps, "parallel recognised");
  const differenceMinor =
    share(input.amountMinor, input.parallelRecognisedBps) -
    share(input.amountMinor, input.primaryRecognisedBps);
  return {
    category: "provision",
    differenceMinor,
    entry: differenceEntry(
      input.id,
      input.period,
      input.targetLedgerId,
      "provision",
      differenceMinor,
      input.expenseAccount,
      input.provisionAccount,
    ),
  };
}

/** Development/other cost capitalised under one principle, expensed in the other. */
export function capitalisationDifference(input: {
  id: string;
  period: string;
  targetLedgerId: string;
  costMinor: number;
  primaryCapitalisedBps: number;
  parallelCapitalisedBps: number;
  assetAccount: string;
  expenseAccount: string;
}): GaapAdjustment {
  assertMinor(input.costMinor, "cost");
  assertBps(input.primaryCapitalisedBps, "primary capitalised");
  assertBps(input.parallelCapitalisedBps, "parallel capitalised");
  const differenceMinor =
    share(input.costMinor, input.parallelCapitalisedBps) -
    share(input.costMinor, input.primaryCapitalisedBps);
  return {
    category: "capitalisation",
    differenceMinor,
    entry: differenceEntry(
      input.id,
      input.period,
      input.targetLedgerId,
      "capitalisation",
      differenceMinor,
      input.assetAccount,
      input.expenseAccount,
    ),
  };
}

/** Closing inventory valued under two bases (e.g. NRV write-down vs tax cost). */
export function inventoryValuationDifference(input: {
  id: string;
  period: string;
  targetLedgerId: string;
  primaryValueMinor: number;
  parallelValueMinor: number;
  inventoryAccount: string;
  costOfSalesAccount: string;
}): GaapAdjustment {
  assertMinor(input.primaryValueMinor, "primary inventory value", true);
  assertMinor(input.parallelValueMinor, "parallel inventory value", true);
  const differenceMinor = input.parallelValueMinor - input.primaryValueMinor;
  return {
    category: "inventory_valuation",
    differenceMinor,
    entry: differenceEntry(
      input.id,
      input.period,
      input.targetLedgerId,
      "inventory_valuation",
      differenceMinor,
      input.inventoryAccount,
      input.costOfSalesAccount,
    ),
  };
}

// ------------------------------------------------------------ reconciliation
export type LedgerReconciliation = {
  rows: {
    account: string;
    primaryMinor: number;
    parallelMinor: number;
    differenceMinor: number;
    explainedMinor: number;
    unexplainedMinor: number;
  }[];
  explainedByCategory: Record<string, number>;
  totalUnexplainedMinor: number;
  fullyExplained: boolean;
};

/**
 * Explain primary-vs-parallel differences with the ledger-specific
 * entries posted to the parallel ledger, grouped by category. Any
 * remainder stays visible as unexplained — never plugged.
 */
export function reconcileLedgers(
  primary: TrialBalance,
  parallel: TrialBalance,
  parallelSpecificEntries: LedgerJournalEntry[],
  ledgers: LedgerDefinition[],
): LedgerReconciliation {
  const explained: Record<string, number> = {};
  const byCategory: Record<string, number> = {};
  for (const entry of parallelSpecificEntries) {
    assertEntry(entry, ledgers);
    if (entry.scope !== "ledger_specific" || entry.targetLedgerId !== parallel.ledgerId) {
      throw new Error(
        `entry ${entry.id} is not specific to the parallel ledger and cannot explain its difference`,
      );
    }
    for (const line of entry.lines) {
      const signed = line.debitMinor - line.creditMinor;
      explained[line.account] = (explained[line.account] ?? 0) + signed;
      byCategory[entry.category] = (byCategory[entry.category] ?? 0) + Math.abs(signed);
    }
  }
  const accounts = [
    ...new Set([
      ...Object.keys(primary.balances),
      ...Object.keys(parallel.balances),
      ...Object.keys(explained),
    ]),
  ].sort();
  const rows = accounts.map((account) => {
    const primaryMinor = primary.balances[account] ?? 0;
    const parallelMinor = parallel.balances[account] ?? 0;
    const differenceMinor = parallelMinor - primaryMinor;
    const explainedMinor = explained[account] ?? 0;
    return {
      account,
      primaryMinor,
      parallelMinor,
      differenceMinor,
      explainedMinor,
      unexplainedMinor: differenceMinor - explainedMinor,
    };
  });
  const totalUnexplainedMinor = rows.reduce((s, r) => s + Math.abs(r.unexplainedMinor), 0);
  return {
    rows,
    explainedByCategory: byCategory,
    totalUnexplainedMinor,
    fullyExplained: totalUnexplainedMinor === 0,
  };
}

// ------------------------------------------------------------- period close
export type LedgerPeriodState = {
  ledgerId: string;
  period: string;
  status: "open" | "soft_closed" | "closed";
  closedBy?: string;
  reopenedBy?: string;
};

export function advanceLedgerPeriod(
  state: LedgerPeriodState,
  action: "soft_close" | "close" | "reopen",
  actor: string,
): LedgerPeriodState {
  assertText(actor, "actor");
  if (action === "soft_close") {
    if (state.status !== "open")
      throw new Error(
        `period ${state.period} of ledger ${state.ledgerId} is ${state.status}; only an open period can soft-close`,
      );
    return { ...state, status: "soft_closed" };
  }
  if (action === "close") {
    if (state.status !== "soft_closed")
      throw new Error(
        `period ${state.period} of ledger ${state.ledgerId} is ${state.status}; soft-close before closing`,
      );
    return { ...state, status: "closed", closedBy: actor };
  }
  if (state.status !== "closed")
    throw new Error(
      `period ${state.period} of ledger ${state.ledgerId} is ${state.status}; only a closed period can reopen`,
    );
  if (state.closedBy && state.closedBy === actor)
    throw new Error("the actor who closed the period cannot reopen it");
  const { closedBy: _closedBy, ...rest } = state;
  return { ...rest, status: "open", reopenedBy: actor };
}

/** Posting guard: a closed (or soft-closed, for ordinary entries) period refuses. */
export function assertPostingAllowed(
  state: LedgerPeriodState,
  opts: { closingEntry?: boolean } = {},
): void {
  if (state.status === "closed")
    throw new Error(
      `period ${state.period} of ledger ${state.ledgerId} is closed; posting refused`,
    );
  if (state.status === "soft_closed" && !opts.closingEntry) {
    throw new Error(
      `period ${state.period} of ledger ${state.ledgerId} is soft-closed; only closing entries may post`,
    );
  }
}

/** Closing proposal: this ledger's revenue/expense balances to retained earnings. */
export function closingEntryProposal(input: {
  id: string;
  period: string;
  ledgerId: string;
  tb: TrialBalance;
  revenueAccounts: string[];
  expenseAccounts: string[];
  retainedEarningsAccount: string;
}): { entry: LedgerJournalEntry | null; profitMinor: number } {
  if (input.tb.ledgerId !== input.ledgerId)
    throw new Error("trial balance belongs to another ledger");
  const profitMinor = ledgerProfitMinor(input.tb, input.revenueAccounts, input.expenseAccounts);
  const lines: LedgerJournalLine[] = [];
  for (const a of input.revenueAccounts) {
    const bal = input.tb.balances[a] ?? 0;
    if (bal !== 0)
      lines.push({ account: a, debitMinor: bal < 0 ? -bal : 0, creditMinor: bal > 0 ? bal : 0 });
  }
  for (const a of input.expenseAccounts) {
    const bal = input.tb.balances[a] ?? 0;
    if (bal !== 0)
      lines.push({ account: a, debitMinor: bal < 0 ? -bal : 0, creditMinor: bal > 0 ? bal : 0 });
  }
  if (lines.length === 0) return { entry: null, profitMinor };
  if (profitMinor > 0)
    lines.push({ account: input.retainedEarningsAccount, debitMinor: 0, creditMinor: profitMinor });
  else if (profitMinor < 0)
    lines.push({
      account: input.retainedEarningsAccount,
      debitMinor: -profitMinor,
      creditMinor: 0,
    });
  const debit = lines.reduce((s, l) => s + l.debitMinor, 0);
  const credit = lines.reduce((s, l) => s + l.creditMinor, 0);
  if (debit !== credit) throw new Error("closing proposal does not balance");
  return {
    profitMinor,
    entry: {
      id: input.id,
      period: input.period,
      scope: "ledger_specific",
      targetLedgerId: input.ledgerId,
      category: "period_close",
      lines,
    },
  };
}

// ------------------------------------------------- presentation translation
export function translateTrialBalance(
  tb: TrialBalance,
  rateNumerator: number,
  rateDenominator: number,
  ctaAccount: string,
): {
  balances: Record<string, number>;
  ctaMinor: number;
  totalDebitMinor: number;
  totalCreditMinor: number;
} {
  if (!Number.isSafeInteger(rateNumerator) || rateNumerator <= 0)
    throw new Error("rate numerator must be a positive integer");
  if (!Number.isSafeInteger(rateDenominator) || rateDenominator <= 0)
    throw new Error("rate denominator must be a positive integer");
  assertText(ctaAccount, "CTA account");
  const balances: Record<string, number> = {};
  let sum = 0;
  for (const [account, value] of Object.entries(tb.balances)) {
    const translated = prorate(value, rateNumerator, rateDenominator);
    balances[account] = translated;
    sum += translated;
  }
  const ctaMinor = -sum;
  balances[ctaAccount] = (balances[ctaAccount] ?? 0) + ctaMinor;
  let totalDebitMinor = 0;
  let totalCreditMinor = 0;
  for (const v of Object.values(balances)) {
    if (v > 0) totalDebitMinor += v;
    else totalCreditMinor += -v;
  }
  if (totalDebitMinor !== totalCreditMinor)
    throw new Error("translated trial balance does not tie");
  return { balances, ctaMinor, totalDebitMinor, totalCreditMinor };
}

// ---------------------------------------------------------------- controls
export type AdjustmentControl = {
  status: "draft" | "reviewed" | "approved" | "posted";
  preparedBy?: string;
  reviewedBy?: string;
  approvedBy?: string;
  postedBy?: string;
};

export function advanceAdjustment(
  control: AdjustmentControl,
  action: "review" | "approve" | "post",
  actor: string,
): AdjustmentControl {
  assertText(actor, "actor");
  if (control.status === "posted") throw new Error("a posted adjustment is immutable");
  if (action === "review") {
    if (control.status !== "draft")
      throw new Error(`adjustment is ${control.status}; only a draft can be reviewed`);
    if (control.preparedBy === actor)
      throw new Error("preparer cannot review their own adjustment");
    return { ...control, status: "reviewed", reviewedBy: actor };
  }
  if (action === "approve") {
    if (control.status !== "reviewed")
      throw new Error(`adjustment is ${control.status}; review before approval`);
    if (control.preparedBy === actor || control.reviewedBy === actor)
      throw new Error("preparer/reviewer cannot approve");
    return { ...control, status: "approved", approvedBy: actor };
  }
  if (control.status !== "approved")
    throw new Error(`adjustment is ${control.status}; approval before posting`);
  if (control.approvedBy === actor) throw new Error("approver cannot post");
  return { ...control, status: "posted", postedBy: actor };
}

export { assertSignedMinor };
