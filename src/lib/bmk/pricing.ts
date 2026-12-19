/**
 * Versioned price lists, quantity breaks and discount approvals —
 * executable calculation core for RTM OPS-008 (2026-12-19 scheduled batch).
 *
 * Pure logic in integer minor units, fail-closed validation. Only an
 * approved price-list version effective on the quote date (from inclusive,
 * to exclusive) can price a line; a customer-group version beats the
 * general version, and among approved versions of the same scope the
 * highest version number wins — a tie is refused as ambiguous rather than
 * guessed. Quantity breaks pick the highest minimum quantity the line
 * reaches. A discount above the price line's hard cap is refused; a
 * discount above the auto-approval threshold requires manager approval,
 * and above the manager threshold director approval. Every priced version
 * must match the quote currency: no exchange rate is invented here.
 *
 * Nothing here saves a quote, converts it to an order or posts anything:
 * persistence, RPCs and quote-to-order conversion remain the server
 * authority behind an owner-approved managed migration. OPS-008 stays
 * unlinked and not accepted (RTM 0/106); Blueprint stays review_candidate.
 */

export type PriceBreak = {
  itemId: string;
  /** Smallest quantity this break applies to (1 = base price). */
  minQuantity: number;
  unitPriceMinor: number;
  /** Hard cap: a larger discount on this line is refused, not approved. */
  maxDiscountBasisPoints: number;
};

export type PriceListVersion = {
  id: string;
  version: number;
  status: "draft" | "approved" | "superseded";
  currency: string;
  /** Undefined = general list; set = that customer group only. */
  customerGroupId?: string | undefined;
  effectiveFrom: string; // YYYY-MM-DD, inclusive
  effectiveTo?: string | undefined; // YYYY-MM-DD, exclusive
  breaks: readonly PriceBreak[];
};

export type QuoteLineInput = {
  itemId: string;
  quantity: number;
  discountBasisPoints?: number | undefined;
  taxBasisPoints: number;
};

export type ApprovalPolicy = {
  /** Discount at or below this needs no approval. */
  autoApproveMaxDiscountBasisPoints: number;
  /** Discount above auto but at or below this needs a manager; above it, a director. */
  managerMaxDiscountBasisPoints: number;
};

export type ApprovalLevel = "none" | "manager" | "director";

export type QuoteLineResult = {
  itemId: string;
  quantity: number;
  priceListId: string;
  priceListVersion: number;
  breakMinQuantity: number;
  unitPriceMinor: number;
  listMinor: number;
  discountMinor: number;
  netMinor: number;
  taxMinor: number;
  grossMinor: number;
  approval: ApprovalLevel;
};

export type QuoteResult = {
  currency: string;
  date: string;
  lines: QuoteLineResult[];
  listMinor: number;
  discountMinor: number;
  netMinor: number;
  taxMinor: number;
  grossMinor: number;
  approval: ApprovalLevel;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

function assertDate(value: string, name: string): void {
  if (!DATE_RE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error(`${name} must be a YYYY-MM-DD date`);
  }
}
function assertBps(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0 || value > 10_000) {
    throw new Error(`${name} must be between 0 and 10000 basis points`);
  }
}
/** Exact amount * bps / 10000, rounded half up once. */
function bpsOf(amountMinor: number, bps: number): number {
  const n = BigInt(amountMinor) * BigInt(bps);
  return Number((2n * n + 10_000n) / 20_000n);
}

function validateVersions(versions: readonly PriceListVersion[]): void {
  const ids = new Set<string>();
  for (const v of versions) {
    if (!v.id) throw new Error("price list id is required");
    if (ids.has(v.id)) throw new Error(`duplicate price list version id: ${v.id}`);
    ids.add(v.id);
    if (!Number.isSafeInteger(v.version) || v.version <= 0) {
      throw new Error(`version of ${v.id} must be a positive integer`);
    }
    if (!CURRENCY_RE.test(v.currency)) {
      throw new Error(`currency of ${v.id} must be a 3-letter code`);
    }
    assertDate(v.effectiveFrom, `effectiveFrom of ${v.id}`);
    if (v.effectiveTo !== undefined) {
      assertDate(v.effectiveTo, `effectiveTo of ${v.id}`);
      if (v.effectiveTo <= v.effectiveFrom) {
        throw new Error(`effectiveTo of ${v.id} must be after effectiveFrom`);
      }
    }
    if (v.breaks.length === 0) throw new Error(`price list ${v.id} has no price breaks`);
    const seen = new Set<string>();
    for (const b of v.breaks) {
      if (!b.itemId) throw new Error(`item id is required in ${v.id}`);
      const key = `${b.itemId}@${b.minQuantity}`;
      if (seen.has(key)) throw new Error(`duplicate price break ${key} in ${v.id}`);
      seen.add(key);
      if (!Number.isSafeInteger(b.minQuantity) || b.minQuantity <= 0) {
        throw new Error(`minQuantity of ${b.itemId} in ${v.id} must be a positive integer`);
      }
      if (!Number.isSafeInteger(b.unitPriceMinor) || b.unitPriceMinor < 0) {
        throw new Error(`unitPriceMinor of ${b.itemId} in ${v.id} must be a non-negative integer`);
      }
      assertBps(b.maxDiscountBasisPoints, `maxDiscountBasisPoints of ${b.itemId} in ${v.id}`);
    }
  }
}

/**
 * Resolve the single approved break pricing one item on one date.
 * Customer-group scope beats general scope; within a scope the highest
 * version wins and an exact tie fails closed.
 */
export function resolvePrice(input: {
  versions: readonly PriceListVersion[];
  itemId: string;
  quantity: number;
  date: string;
  currency: string;
  customerGroupId?: string | undefined;
}): { version: PriceListVersion; priceBreak: PriceBreak } {
  validateVersions(input.versions);
  assertDate(input.date, "date");
  if (!CURRENCY_RE.test(input.currency)) throw new Error("currency must be a 3-letter code");
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) {
    throw new Error("quantity must be a positive integer");
  }
  const scopes: (string | undefined)[] = input.customerGroupId
    ? [input.customerGroupId, undefined]
    : [undefined];
  for (const scope of scopes) {
    const candidates = input.versions.filter(
      (v) =>
        v.status === "approved" &&
        v.customerGroupId === scope &&
        v.effectiveFrom <= input.date &&
        (v.effectiveTo === undefined || input.date < v.effectiveTo) &&
        v.breaks.some((b) => b.itemId === input.itemId && b.minQuantity <= input.quantity),
    );
    if (candidates.length === 0) continue;
    // Currency is never converted here: a matching list in another
    // currency is an error to surface, not a price to use.
    const wrongCurrency = candidates.filter((v) => v.currency !== input.currency);
    const usable = candidates.filter((v) => v.currency === input.currency);
    if (usable.length === 0) {
      throw new Error(
        `price list ${wrongCurrency[0]!.id} is in ${wrongCurrency[0]!.currency}, ` +
          `not quote currency ${input.currency}; no exchange rate is applied`,
      );
    }
    const highest = Math.max(...usable.map((v) => v.version));
    const winners = usable.filter((v) => v.version === highest);
    if (winners.length > 1) {
      throw new Error(
        `ambiguous price for ${input.itemId} on ${input.date}: ` +
          `${winners.map((v) => v.id).join(", ")} share version ${highest}`,
      );
    }
    const version = winners[0]!;
    const priceBreak = version.breaks
      .filter((b) => b.itemId === input.itemId && b.minQuantity <= input.quantity)
      .sort((a, b) => b.minQuantity - a.minQuantity)[0]!;
    return { version, priceBreak };
  }
  throw new Error(
    `no approved price for ${input.itemId} on ${input.date}` +
      (input.customerGroupId ? ` for customer group ${input.customerGroupId}` : ""),
  );
}

const APPROVAL_RANK: Record<ApprovalLevel, number> = { none: 0, manager: 1, director: 2 };

export function priceQuote(input: {
  versions: readonly PriceListVersion[];
  date: string;
  currency: string;
  customerGroupId?: string | undefined;
  lines: readonly QuoteLineInput[];
  approvalPolicy: ApprovalPolicy;
}): QuoteResult {
  assertBps(
    input.approvalPolicy.autoApproveMaxDiscountBasisPoints,
    "autoApproveMaxDiscountBasisPoints",
  );
  assertBps(input.approvalPolicy.managerMaxDiscountBasisPoints, "managerMaxDiscountBasisPoints");
  if (
    input.approvalPolicy.managerMaxDiscountBasisPoints <
    input.approvalPolicy.autoApproveMaxDiscountBasisPoints
  ) {
    throw new Error("manager discount threshold must not be below the auto-approval threshold");
  }
  if (input.lines.length === 0) throw new Error("quote has no lines");
  const seen = new Set<string>();
  const lines: QuoteLineResult[] = [];
  for (const line of input.lines) {
    if (seen.has(line.itemId)) throw new Error(`duplicate quote line: ${line.itemId}`);
    seen.add(line.itemId);
    const discountBps = line.discountBasisPoints ?? 0;
    assertBps(discountBps, `discountBasisPoints of ${line.itemId}`);
    assertBps(line.taxBasisPoints, `taxBasisPoints of ${line.itemId}`);
    const { version, priceBreak } = resolvePrice({
      versions: input.versions,
      itemId: line.itemId,
      quantity: line.quantity,
      date: input.date,
      currency: input.currency,
      customerGroupId: input.customerGroupId,
    });
    if (discountBps > priceBreak.maxDiscountBasisPoints) {
      throw new Error(
        `discount for ${line.itemId} exceeds the price-list cap: ` +
          `${discountBps} > ${priceBreak.maxDiscountBasisPoints} basis points`,
      );
    }
    const listMinor = priceBreak.unitPriceMinor * line.quantity;
    if (!Number.isSafeInteger(listMinor)) {
      throw new Error(`line amount for ${line.itemId} exceeds safe integer range`);
    }
    const discountMinor = bpsOf(listMinor, discountBps);
    const netMinor = listMinor - discountMinor;
    const taxMinor = bpsOf(netMinor, line.taxBasisPoints);
    const approval: ApprovalLevel =
      discountBps <= input.approvalPolicy.autoApproveMaxDiscountBasisPoints
        ? "none"
        : discountBps <= input.approvalPolicy.managerMaxDiscountBasisPoints
          ? "manager"
          : "director";
    lines.push({
      itemId: line.itemId,
      quantity: line.quantity,
      priceListId: version.id,
      priceListVersion: version.version,
      breakMinQuantity: priceBreak.minQuantity,
      unitPriceMinor: priceBreak.unitPriceMinor,
      listMinor,
      discountMinor,
      netMinor,
      taxMinor,
      grossMinor: netMinor + taxMinor,
      approval,
    });
  }
  const sum = (pick: (l: QuoteLineResult) => number) => lines.reduce((a, l) => a + pick(l), 0);
  const approval = lines.reduce<ApprovalLevel>(
    (worst, l) => (APPROVAL_RANK[l.approval] > APPROVAL_RANK[worst] ? l.approval : worst),
    "none",
  );
  return {
    currency: input.currency,
    date: input.date,
    lines,
    listMinor: sum((l) => l.listMinor),
    discountMinor: sum((l) => l.discountMinor),
    netMinor: sum((l) => l.netMinor),
    taxMinor: sum((l) => l.taxMinor),
    grossMinor: sum((l) => l.grossMinor),
    approval,
  };
}
