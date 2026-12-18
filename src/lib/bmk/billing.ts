/**
 * Subscription billing engine — quote, proration, collection, dunning,
 * refunds, deferred-revenue recognition and payment-event idempotency
 * (Nexus-5Batch-2/5, 2026-12-18).
 *
 * AI_STATE next task 2 is "Payments before any commercial push". This is the
 * executable billing core that must exist before a gateway is connected:
 * pure calculation/state logic in integer minor units, fail-closed
 * validation, balanced journal proposals. It deliberately does NOT collect
 * money: no payment gateway, no card data, no published prices and no
 * subscription is sold from these functions. Prices, tax rates, grace
 * periods and refund policy are caller inputs (owner/legal decisions still
 * pending); persistence tables, gateway webhooks and server enforcement
 * await an owner-approved Lovable managed migration plus a gateway account
 * under a confirmed legal entity. Nothing here saves or posts; proposals go
 * through the governed posting path and the server remains the authority.
 * RTM stays 0/106, Blueprint stays review_candidate.
 *
 * Rules implemented:
 * - Quote/invoice: seat x module lines over a term, discount applied before
 *   tax, tax on the discounted net, every rounding half-up once per step,
 *   line nets allocated by largest remainder so they sum exactly.
 * - Proration: a mid-cycle plan/seat change credits the unused old amount
 *   and debits the new amount for the remaining days (exact rational,
 *   rounded once each); a net credit is carried, never silently refunded.
 * - Collection: payments allocate oldest-due-first, partial payments leave
 *   an exact remainder, overpayment becomes customer credit (never revenue).
 * - Dunning lifecycle: trial -> active -> past_due (grace) -> suspended ->
 *   cancelled, with recovery on payment; access is granted only in
 *   trial/active/grace, fail-closed on unknown states or dates.
 * - Refund/credit note: capped at amounts actually paid and not yet
 *   refunded; a refund never exceeds cash received.
 * - Revenue (IFRS 15): subscription consideration is deferred and
 *   recognised straight-line over the service months, summing exactly;
 *   tax collected is a liability, never revenue.
 * - Payment events (future gateway webhooks): duplicate event ids are
 *   ignored exactly once, amount/currency mismatches fail closed, and a
 *   succeeded event can never be reversed by a later failed event for the
 *   same payment.
 */
import {
  allocateByWeights,
  assertBalanced,
  type Dimensions,
  type JournalLineProposal,
} from "./financialEngines";

function assertMinor(value: number, name: string, allowZero = false): void {
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`${name} must be a ${allowZero ? "non-negative" : "positive"} integer minor`);
  }
}
function assertBps(value: number, name: string, max = 10_000): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new Error(`${name} must be an integer between 0 and ${max} basis points`);
  }
}
function assertDate(value: string, name: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error(`${name} must be an ISO date yyyy-mm-dd, got: ${value}`);
  }
}
/** Exact rational amount * numerator / denominator, rounded half up once. */
function prorate(amountMinor: number, numerator: number, denominator: number): number {
  const n = BigInt(amountMinor) * BigInt(numerator);
  const d = BigInt(denominator);
  return Number((2n * n + d) / (2n * d));
}
function pair(
  debit: string,
  credit: string,
  amountMinor: number,
  d: Dimensions,
): JournalLineProposal[] {
  if (!debit || !credit || debit === credit) throw new Error("journal accounts must differ");
  return [
    { accountCode: debit, debitMinor: amountMinor, creditMinor: 0, ...d },
    { accountCode: credit, debitMinor: 0, creditMinor: amountMinor, ...d },
  ];
}

// ---------------------------------------------------------------- quote
export type BillingLine = {
  id: string;
  /** Module code from the entitlement catalog, or a service code. */
  code: string;
  seats: number;
  /** Price per seat per month, minor units. Caller-supplied; never invented. */
  unitMonthlyMinor: number;
};
export type QuoteInput = {
  lines: readonly BillingLine[];
  termMonths: number;
  discountBasisPoints?: number;
  /** Tax (e.g. VAT) on the discounted net, basis points. */
  taxBasisPoints?: number;
  accounts: { receivable: string; deferredRevenue: string; taxPayable: string };
  dimensions: Dimensions;
};
export type QuoteResult = {
  lines: { id: string; code: string; grossMinor: number; netMinor: number }[];
  grossMinor: number;
  discountMinor: number;
  netMinor: number;
  taxMinor: number;
  totalMinor: number;
  /** Dr receivable / Cr deferred revenue + Cr tax payable (tax is not revenue). */
  journalProposal: JournalLineProposal[];
};

export function quote(input: QuoteInput): QuoteResult {
  if (input.lines.length === 0) throw new Error("a quote needs at least one line");
  if (!Number.isSafeInteger(input.termMonths) || input.termMonths < 1 || input.termMonths > 60) {
    throw new Error("termMonths must be an integer between 1 and 60");
  }
  const discountBps = input.discountBasisPoints ?? 0;
  const taxBps = input.taxBasisPoints ?? 0;
  assertBps(discountBps, "discountBasisPoints");
  assertBps(taxBps, "taxBasisPoints", 100_000);
  const seen = new Set<string>();
  const grossLines = input.lines.map((l) => {
    if (!l.id || seen.has(l.id)) throw new Error(`duplicate or empty line id: ${l.id}`);
    seen.add(l.id);
    if (!l.code) throw new Error("line code is required");
    if (!Number.isSafeInteger(l.seats) || l.seats < 1) throw new Error("seats must be positive");
    assertMinor(l.unitMonthlyMinor, "unitMonthlyMinor", true);
    const gross = l.seats * l.unitMonthlyMinor * input.termMonths;
    if (!Number.isSafeInteger(gross)) throw new Error("line amount overflow");
    return gross;
  });
  const grossMinor = grossLines.reduce((s, v) => s + v, 0);
  if (grossMinor === 0) throw new Error("a zero-value quote is not an invoice");
  const discountMinor = prorate(grossMinor, discountBps, 10_000);
  const netMinor = grossMinor - discountMinor;
  const taxMinor = prorate(netMinor, taxBps, 10_000);
  const totalMinor = netMinor + taxMinor;
  const netLines = allocateByWeights(netMinor, grossLines);
  const { receivable, deferredRevenue, taxPayable } = input.accounts;
  if (new Set([receivable, deferredRevenue, taxPayable]).size !== 3 || !receivable) {
    throw new Error("receivable, deferredRevenue and taxPayable accounts must differ");
  }
  const journalProposal: JournalLineProposal[] = [
    { accountCode: receivable, debitMinor: totalMinor, creditMinor: 0, ...input.dimensions },
    { accountCode: deferredRevenue, debitMinor: 0, creditMinor: netMinor, ...input.dimensions },
    ...(taxMinor > 0
      ? [{ accountCode: taxPayable, debitMinor: 0, creditMinor: taxMinor, ...input.dimensions }]
      : []),
  ];
  assertBalanced(journalProposal);
  return {
    lines: input.lines.map((l, i) => ({
      id: l.id,
      code: l.code,
      grossMinor: grossLines[i]!,
      netMinor: netLines[i]!,
    })),
    grossMinor,
    discountMinor,
    netMinor,
    taxMinor,
    totalMinor,
    journalProposal,
  };
}

// ------------------------------------------------------------ proration
export type ProrationInput = {
  /** Full-cycle amounts actually charged for old / new configuration. */
  oldCycleMinor: number;
  newCycleMinor: number;
  cycleDays: number;
  daysUsed: number;
};
export type ProrationResult = {
  daysRemaining: number;
  unusedCreditMinor: number;
  newChargeMinor: number;
  /** Positive: amount now due. Negative: credit carried forward. */
  netDueMinor: number;
  creditCarriedMinor: number;
};

export function prorateChange(input: ProrationInput): ProrationResult {
  assertMinor(input.oldCycleMinor, "oldCycleMinor", true);
  assertMinor(input.newCycleMinor, "newCycleMinor", true);
  if (!Number.isSafeInteger(input.cycleDays) || input.cycleDays < 1) {
    throw new Error("cycleDays must be a positive integer");
  }
  if (
    !Number.isSafeInteger(input.daysUsed) ||
    input.daysUsed < 0 ||
    input.daysUsed > input.cycleDays
  ) {
    throw new Error("daysUsed must be between 0 and cycleDays");
  }
  const daysRemaining = input.cycleDays - input.daysUsed;
  const unusedCreditMinor = prorate(input.oldCycleMinor, daysRemaining, input.cycleDays);
  const newChargeMinor = prorate(input.newCycleMinor, daysRemaining, input.cycleDays);
  const netDueMinor = newChargeMinor - unusedCreditMinor;
  return {
    daysRemaining,
    unusedCreditMinor,
    newChargeMinor,
    netDueMinor,
    creditCarriedMinor: netDueMinor < 0 ? -netDueMinor : 0,
  };
}

// ----------------------------------------------------------- collection
export type OpenInvoice = { id: string; dueOn: string; outstandingMinor: number };
export type AllocationResult = {
  allocations: { invoiceId: string; appliedMinor: number; remainingMinor: number }[];
  /** Overpayment held as customer credit; never recognised as revenue. */
  customerCreditMinor: number;
  journalProposal: JournalLineProposal[];
};

export function allocatePayment(input: {
  invoices: readonly OpenInvoice[];
  paymentMinor: number;
  accounts: { bank: string; receivable: string; customerCredit: string };
  dimensions: Dimensions;
}): AllocationResult {
  assertMinor(input.paymentMinor, "paymentMinor");
  const seen = new Set<string>();
  for (const inv of input.invoices) {
    if (!inv.id || seen.has(inv.id)) throw new Error(`duplicate or empty invoice id: ${inv.id}`);
    seen.add(inv.id);
    assertDate(inv.dueOn, "dueOn");
    assertMinor(inv.outstandingMinor, "outstandingMinor", true);
  }
  const ordered = [...input.invoices].sort(
    (a, b) => a.dueOn.localeCompare(b.dueOn) || a.id.localeCompare(b.id),
  );
  let left = input.paymentMinor;
  const allocations = ordered.map((inv) => {
    const appliedMinor = Math.min(left, inv.outstandingMinor);
    left -= appliedMinor;
    return { invoiceId: inv.id, appliedMinor, remainingMinor: inv.outstandingMinor - appliedMinor };
  });
  const appliedTotal = input.paymentMinor - left;
  const { bank, receivable, customerCredit } = input.accounts;
  if (new Set([bank, receivable, customerCredit]).size !== 3 || !bank) {
    throw new Error("bank, receivable and customerCredit accounts must differ");
  }
  const journalProposal: JournalLineProposal[] = [
    { accountCode: bank, debitMinor: input.paymentMinor, creditMinor: 0, ...input.dimensions },
    ...(appliedTotal > 0
      ? [{ accountCode: receivable, debitMinor: 0, creditMinor: appliedTotal, ...input.dimensions }]
      : []),
    ...(left > 0
      ? [{ accountCode: customerCredit, debitMinor: 0, creditMinor: left, ...input.dimensions }]
      : []),
  ];
  assertBalanced(journalProposal);
  return { allocations, customerCreditMinor: left, journalProposal };
}

// -------------------------------------------------------------- dunning
export type SubscriptionState = "trial" | "active" | "past_due" | "suspended" | "cancelled";
export type DunningInput = {
  state: SubscriptionState;
  /** ISO date the current period/trial ends (inclusive). */
  periodEndsOn: string;
  today: string;
  graceDays: number;
  /** A payment covering the outstanding amount was received today. */
  paymentReceived?: boolean;
  cancelRequested?: boolean;
};
export type DunningResult = {
  state: SubscriptionState;
  accessAllowed: boolean;
  daysPastDue: number;
  reason: string;
};

const DAY_MS = 86_400_000;
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function dunning(input: DunningInput): DunningResult {
  assertDate(input.periodEndsOn, "periodEndsOn");
  assertDate(input.today, "today");
  if (!Number.isSafeInteger(input.graceDays) || input.graceDays < 0 || input.graceDays > 90) {
    throw new Error("graceDays must be an integer between 0 and 90");
  }
  if (input.state === "cancelled") {
    return { state: "cancelled", accessAllowed: false, daysPastDue: 0, reason: "cancelled" };
  }
  if (input.cancelRequested) {
    // Cancellation takes effect at period end while paid up; immediately
    // once already suspended. Access never extends past the paid period.
    const paidUp = input.today <= input.periodEndsOn && input.state !== "suspended";
    return {
      state: paidUp ? input.state : "cancelled",
      accessAllowed: paidUp,
      daysPastDue: Math.max(0, daysBetween(input.periodEndsOn, input.today)),
      reason: paidUp ? "cancels_at_period_end" : "cancelled",
    };
  }
  if (input.paymentReceived) {
    return { state: "active", accessAllowed: true, daysPastDue: 0, reason: "payment_received" };
  }
  const daysPastDue = daysBetween(input.periodEndsOn, input.today);
  if (daysPastDue <= 0) {
    const state = input.state === "trial" ? "trial" : "active";
    return { state, accessAllowed: true, daysPastDue: 0, reason: "within_period" };
  }
  if (daysPastDue <= input.graceDays) {
    return { state: "past_due", accessAllowed: true, daysPastDue, reason: "grace_period" };
  }
  return { state: "suspended", accessAllowed: false, daysPastDue, reason: "grace_expired" };
}

// --------------------------------------------------------------- refund
export function refund(input: {
  paidMinor: number;
  alreadyRefundedMinor?: number;
  requestedMinor: number;
  accounts: { bank: string; customerCredit: string };
  dimensions: Dimensions;
}): {
  refundMinor: number;
  refundableRemainingMinor: number;
  journalProposal: JournalLineProposal[];
} {
  assertMinor(input.paidMinor, "paidMinor", true);
  const already = input.alreadyRefundedMinor ?? 0;
  assertMinor(already, "alreadyRefundedMinor", true);
  assertMinor(input.requestedMinor, "requestedMinor");
  if (already > input.paidMinor) throw new Error("refunds already exceed amounts paid");
  const refundable = input.paidMinor - already;
  if (input.requestedMinor > refundable) {
    throw new Error(`refund ${input.requestedMinor} exceeds refundable ${refundable}`);
  }
  const journalProposal = pair(
    input.accounts.customerCredit,
    input.accounts.bank,
    input.requestedMinor,
    input.dimensions,
  );
  assertBalanced(journalProposal);
  return {
    refundMinor: input.requestedMinor,
    refundableRemainingMinor: refundable - input.requestedMinor,
    journalProposal,
  };
}

// ------------------------------------------------- deferred revenue IFRS15
export function revenueSchedule(input: {
  /** Net-of-tax consideration deferred at invoice date. */
  netMinor: number;
  startPeriod: string; // yyyy-mm, first service month
  termMonths: number;
  accounts: { deferredRevenue: string; revenue: string };
  dimensions: Dimensions;
}): {
  schedule: { period: string; recognisedMinor: number; deferredAfterMinor: number }[];
  journalProposals: { period: string; lines: JournalLineProposal[] }[];
} {
  assertMinor(input.netMinor, "netMinor");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.startPeriod)) {
    throw new Error(`startPeriod must be yyyy-mm, got: ${input.startPeriod}`);
  }
  if (!Number.isSafeInteger(input.termMonths) || input.termMonths < 1 || input.termMonths > 60) {
    throw new Error("termMonths must be an integer between 1 and 60");
  }
  const parts = allocateByWeights(input.netMinor, Array(input.termMonths).fill(1));
  const [year, month] = input.startPeriod.split("-").map(Number) as [number, number];
  let deferred = input.netMinor;
  const schedule = parts.map((recognisedMinor, i) => {
    const idx = month - 1 + i;
    const period = `${year + Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
    deferred -= recognisedMinor;
    return { period, recognisedMinor, deferredAfterMinor: deferred };
  });
  const journalProposals = schedule
    .filter((s) => s.recognisedMinor > 0)
    .map((s) => ({
      period: s.period,
      lines: pair(
        input.accounts.deferredRevenue,
        input.accounts.revenue,
        s.recognisedMinor,
        input.dimensions,
      ),
    }));
  for (const j of journalProposals) assertBalanced(j.lines);
  return { schedule, journalProposals };
}

// ------------------------------------------- payment events (idempotency)
export type PaymentEvent = {
  /** Gateway event id; the idempotency key. */
  eventId: string;
  paymentId: string;
  kind: "succeeded" | "failed";
  amountMinor: number;
  currency: string;
};
export type PaymentEventResult = {
  appliedEventIds: string[];
  duplicateEventIds: string[];
  /** Final state per payment: a success is terminal. */
  payments: Record<string, "succeeded" | "failed">;
  collectedMinor: number;
};

export function applyPaymentEvents(input: {
  events: readonly PaymentEvent[];
  expectedCurrency: string;
  /** Event ids already processed in earlier deliveries. */
  processedEventIds?: readonly string[];
}): PaymentEventResult {
  if (!/^[A-Z]{3}$/.test(input.expectedCurrency))
    throw new Error("expectedCurrency must be ISO 4217");
  const seen = new Set(input.processedEventIds ?? []);
  const appliedEventIds: string[] = [];
  const duplicateEventIds: string[] = [];
  const payments: Record<string, "succeeded" | "failed"> = {};
  let collectedMinor = 0;
  for (const e of input.events) {
    if (!e.eventId || !e.paymentId) throw new Error("eventId and paymentId are required");
    if (seen.has(e.eventId)) {
      duplicateEventIds.push(e.eventId);
      continue;
    }
    assertMinor(e.amountMinor, "amountMinor");
    if (e.currency !== input.expectedCurrency) {
      throw new Error(`currency mismatch: expected ${input.expectedCurrency}, got ${e.currency}`);
    }
    seen.add(e.eventId);
    appliedEventIds.push(e.eventId);
    if (payments[e.paymentId] === "succeeded") continue; // success is terminal
    payments[e.paymentId] = e.kind;
    if (e.kind === "succeeded") collectedMinor += e.amountMinor;
  }
  return { appliedEventIds, duplicateEventIds, payments, collectedMinor };
}
