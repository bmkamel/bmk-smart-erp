/**
 * AR receipt / AP payment settlement core (0078 readiness).
 *
 * Exact decimal arithmetic at 4 decimal places (the numeric(20,4) document
 * scale) using BigInt minor units — never binary floats for money.
 * Allocation is oldest-first over the caller-ordered open invoices
 * (the treasury workspace returns them by invoice date): each invoice is
 * settled up to its outstanding, a partial remainder stays on the last
 * touched invoice, and any excess is reported as on-account (customer
 * credit / supplier advance) instead of being forced onto an invoice.
 * Posting itself is server-governed (bmk_generate_ar_receipt_request /
 * bmk_generate_ap_payment_request); this core only prepares allocations.
 */

const SCALE = 10000n;

export function parseMoney4(value: string): bigint {
  const text = value.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,4}))?$/.exec(text);
  if (!match) throw new Error(`Invalid amount: ${value}`);
  const units = BigInt(match[2] ?? "0") * SCALE + BigInt((match[3] ?? "").padEnd(4, "0"));
  return match[1] === "-" ? -units : units;
}

export function formatMoney4(units: bigint): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / SCALE;
  const fraction = (abs % SCALE).toString().padStart(4, "0").replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole.toString()}${fraction ? `.${fraction}` : ""}`;
}

export interface OpenInvoice {
  id: string;
  /** Outstanding amount as an exact decimal string. */
  outstanding: string;
}

export interface SettlementAllocation {
  invoice_id: string;
  amount: string;
}

export interface Settlement {
  allocations: SettlementAllocation[];
  /** Sum allocated to invoices, exact decimal string. */
  allocated: string;
  /** Unallocated remainder kept on-account, exact decimal string. */
  onAccount: string;
}

/**
 * Allocate a receipt/payment amount oldest-first. Fails closed on a
 * non-positive amount, duplicate invoices, or non-positive outstanding.
 */
export function allocateOldestFirst(amount: string, openInvoices: OpenInvoice[]): Settlement {
  const total = parseMoney4(amount);
  if (total <= 0n) throw new Error("Settlement amount must be positive");
  const seen = new Set<string>();
  let remaining = total;
  const allocations: SettlementAllocation[] = [];
  for (const invoice of openInvoices) {
    if (seen.has(invoice.id)) throw new Error(`Duplicate open invoice: ${invoice.id}`);
    seen.add(invoice.id);
    const outstanding = parseMoney4(invoice.outstanding);
    if (outstanding <= 0n) throw new Error(`Invoice ${invoice.id} has no outstanding amount`);
    if (remaining === 0n) continue;
    const applied = remaining < outstanding ? remaining : outstanding;
    allocations.push({ invoice_id: invoice.id, amount: formatMoney4(applied) });
    remaining -= applied;
  }
  return {
    allocations,
    allocated: formatMoney4(total - remaining),
    onAccount: formatMoney4(remaining),
  };
}

/** Validate explicit allocations against outstanding; returns exact totals. */
export function validateAllocations(
  amount: string,
  allocations: SettlementAllocation[],
  openInvoices: OpenInvoice[],
): Settlement {
  const total = parseMoney4(amount);
  if (total <= 0n) throw new Error("Settlement amount must be positive");
  const outstandingById = new Map(openInvoices.map((i) => [i.id, parseMoney4(i.outstanding)]));
  const seen = new Set<string>();
  let allocated = 0n;
  for (const allocation of allocations) {
    if (seen.has(allocation.invoice_id))
      throw new Error(`Duplicate allocation: ${allocation.invoice_id}`);
    seen.add(allocation.invoice_id);
    const outstanding = outstandingById.get(allocation.invoice_id);
    if (outstanding === undefined)
      throw new Error(`Allocation targets a non-open invoice: ${allocation.invoice_id}`);
    const applied = parseMoney4(allocation.amount);
    if (applied <= 0n) throw new Error("Allocation amount must be positive");
    if (applied > outstanding)
      throw new Error(`Allocation exceeds outstanding for invoice ${allocation.invoice_id}`);
    allocated += applied;
  }
  if (allocated > total) throw new Error("Allocations exceed the document amount");
  return {
    allocations,
    allocated: formatMoney4(allocated),
    onAccount: formatMoney4(total - allocated),
  };
}

export interface AgingItem {
  entryDate: string;
  amount: string;
}

export interface AgingBuckets {
  current: string;
  days1To30: string;
  days31To60: string;
  days61To90: string;
  over90: string;
  total: string;
}

/** Age open items by whole days between entry date and the as-of date. */
export function agingBuckets(items: AgingItem[], asOfDate: string): AgingBuckets {
  const asOf = Date.parse(`${asOfDate}T00:00:00Z`);
  if (Number.isNaN(asOf)) throw new Error(`Invalid as-of date: ${asOfDate}`);
  const buckets = { current: 0n, days1To30: 0n, days31To60: 0n, days61To90: 0n, over90: 0n };
  let total = 0n;
  for (const item of items) {
    const entry = Date.parse(`${item.entryDate}T00:00:00Z`);
    if (Number.isNaN(entry)) throw new Error(`Invalid entry date: ${item.entryDate}`);
    const days = Math.floor((asOf - entry) / 86_400_000);
    const units = parseMoney4(item.amount);
    total += units;
    if (days <= 0) buckets.current += units;
    else if (days <= 30) buckets.days1To30 += units;
    else if (days <= 60) buckets.days31To60 += units;
    else if (days <= 90) buckets.days61To90 += units;
    else buckets.over90 += units;
  }
  return {
    current: formatMoney4(buckets.current),
    days1To30: formatMoney4(buckets.days1To30),
    days31To60: formatMoney4(buckets.days31To60),
    days61To90: formatMoney4(buckets.days61To90),
    over90: formatMoney4(buckets.over90),
    total: formatMoney4(total),
  };
}
