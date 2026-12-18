import { describe, expect, it } from "vitest";
import {
  allocatePayment,
  applyPaymentEvents,
  dunning,
  prorateChange,
  quote,
  refund,
  revenueSchedule,
} from "@/lib/bmk/billing";

// Subscription-billing acceptance examples (Nexus-5Batch-2/5). Prices and
// rates are example caller inputs only — the engine publishes no prices and
// collects no money. Amounts are integer minor units.
const dims = { companyId: "company-1" };

describe("subscription quote", () => {
  it("discounts before tax and defers net revenue, tax as liability", () => {
    const r = quote({
      lines: [
        { id: "gl", code: "gl", seats: 10, unitMonthlyMinor: 5_000 },
        { id: "sales", code: "sales", seats: 10, unitMonthlyMinor: 3_000 },
      ],
      termMonths: 12,
      discountBasisPoints: 1_000, // 10%
      taxBasisPoints: 500, // 5%
      accounts: { receivable: "1200", deferredRevenue: "2400", taxPayable: "2700" },
      dimensions: dims,
    });
    // Gross (500+300)x12 = 9,600; -10% = 8,640 net; +5% tax 432 = 9,072.
    expect(r.grossMinor).toBe(960_000);
    expect(r.discountMinor).toBe(96_000);
    expect(r.netMinor).toBe(864_000);
    expect(r.taxMinor).toBe(43_200);
    expect(r.totalMinor).toBe(907_200);
    expect(r.lines.map((l) => l.netMinor)).toEqual([540_000, 324_000]);
    expect(r.journalProposal).toEqual([
      expect.objectContaining({ accountCode: "1200", debitMinor: 907_200 }),
      expect.objectContaining({ accountCode: "2400", creditMinor: 864_000 }),
      expect.objectContaining({ accountCode: "2700", creditMinor: 43_200 }),
    ]);
  });

  it("fails closed on empty, duplicate and zero-value quotes", () => {
    const base = {
      termMonths: 12,
      accounts: { receivable: "1200", deferredRevenue: "2400", taxPayable: "2700" },
      dimensions: dims,
    };
    expect(() => quote({ ...base, lines: [] })).toThrow();
    expect(() =>
      quote({
        ...base,
        lines: [
          { id: "a", code: "gl", seats: 1, unitMonthlyMinor: 100 },
          { id: "a", code: "gl", seats: 1, unitMonthlyMinor: 100 },
        ],
      }),
    ).toThrow(/duplicate/);
    expect(() =>
      quote({ ...base, lines: [{ id: "a", code: "gl", seats: 1, unitMonthlyMinor: 0 }] }),
    ).toThrow(/zero-value/);
    expect(() =>
      quote({
        ...base,
        discountBasisPoints: 10_001,
        lines: [{ id: "a", code: "gl", seats: 1, unitMonthlyMinor: 100 }],
      }),
    ).toThrow();
  });
});

describe("mid-cycle proration", () => {
  it("credits unused old plan and charges the new plan for remaining days", () => {
    const r = prorateChange({
      oldCycleMinor: 120_000,
      newCycleMinor: 180_000,
      cycleDays: 30,
      daysUsed: 10,
    });
    expect(r).toEqual({
      daysRemaining: 20,
      unusedCreditMinor: 80_000,
      newChargeMinor: 120_000,
      netDueMinor: 40_000,
      creditCarriedMinor: 0,
    });
  });
  it("a downgrade carries credit forward instead of inventing a refund", () => {
    const r = prorateChange({
      oldCycleMinor: 180_000,
      newCycleMinor: 120_000,
      cycleDays: 30,
      daysUsed: 10,
    });
    expect(r.netDueMinor).toBe(-40_000);
    expect(r.creditCarriedMinor).toBe(40_000);
    expect(() =>
      prorateChange({ oldCycleMinor: 1, newCycleMinor: 1, cycleDays: 30, daysUsed: 31 }),
    ).toThrow();
  });
});

describe("payment allocation", () => {
  it("allocates oldest-due-first, partial remainder exact, overpay is credit", () => {
    const r = allocatePayment({
      invoices: [
        { id: "inv-2", dueOn: "2027-02-01", outstandingMinor: 50_000 },
        { id: "inv-1", dueOn: "2027-01-01", outstandingMinor: 90_720 },
      ],
      paymentMinor: 150_000,
      accounts: { bank: "1100", receivable: "1200", customerCredit: "2450" },
      dimensions: dims,
    });
    expect(r.allocations).toEqual([
      { invoiceId: "inv-1", appliedMinor: 90_720, remainingMinor: 0 },
      { invoiceId: "inv-2", appliedMinor: 50_000, remainingMinor: 0 },
    ]);
    expect(r.customerCreditMinor).toBe(9_280);
    const debit = r.journalProposal.reduce((s, l) => s + l.debitMinor, 0);
    const credit = r.journalProposal.reduce((s, l) => s + l.creditMinor, 0);
    expect(debit).toBe(credit);
  });
});

describe("dunning lifecycle", () => {
  const base = { periodEndsOn: "2027-01-31", graceDays: 7 } as const;
  it("trial/active within period, grace keeps access, then suspension", () => {
    expect(dunning({ ...base, state: "trial", today: "2027-01-31" })).toMatchObject({
      state: "trial",
      accessAllowed: true,
    });
    expect(dunning({ ...base, state: "active", today: "2027-02-05" })).toMatchObject({
      state: "past_due",
      accessAllowed: true,
      daysPastDue: 5,
    });
    expect(dunning({ ...base, state: "past_due", today: "2027-02-08" })).toMatchObject({
      state: "suspended",
      accessAllowed: false,
    });
  });
  it("payment recovers a suspended subscription; cancellation honours paid period", () => {
    expect(
      dunning({ ...base, state: "suspended", today: "2027-02-20", paymentReceived: true }),
    ).toMatchObject({ state: "active", accessAllowed: true });
    expect(
      dunning({ ...base, state: "active", today: "2027-01-15", cancelRequested: true }),
    ).toMatchObject({ accessAllowed: true, reason: "cancels_at_period_end" });
    expect(
      dunning({ ...base, state: "suspended", today: "2027-02-20", cancelRequested: true }),
    ).toMatchObject({ state: "cancelled", accessAllowed: false });
    expect(dunning({ ...base, state: "cancelled", today: "2027-01-01" }).accessAllowed).toBe(false);
  });
});

describe("refunds and deferred revenue", () => {
  it("refund is capped at cash actually paid and not yet refunded", () => {
    const r = refund({
      paidMinor: 907_200,
      alreadyRefundedMinor: 100_000,
      requestedMinor: 807_200,
      accounts: { bank: "1100", customerCredit: "2450" },
      dimensions: dims,
    });
    expect(r.refundableRemainingMinor).toBe(0);
    expect(() =>
      refund({
        paidMinor: 100,
        requestedMinor: 101,
        accounts: { bank: "1100", customerCredit: "2450" },
        dimensions: dims,
      }),
    ).toThrow(/exceeds refundable/);
  });
  it("recognises net consideration straight-line, summing exactly (IFRS 15)", () => {
    const r = revenueSchedule({
      netMinor: 864_000,
      startPeriod: "2027-01",
      termMonths: 12,
      accounts: { deferredRevenue: "2400", revenue: "4100" },
      dimensions: dims,
    });
    expect(r.schedule).toHaveLength(12);
    expect(r.schedule[0]).toEqual({
      period: "2027-01",
      recognisedMinor: 72_000,
      deferredAfterMinor: 792_000,
    });
    expect(r.schedule[11]).toEqual({
      period: "2027-12",
      recognisedMinor: 72_000,
      deferredAfterMinor: 0,
    });
    expect(r.schedule.reduce((s, x) => s + x.recognisedMinor, 0)).toBe(864_000);
  });
});

describe("payment-event idempotency", () => {
  it("duplicate deliveries apply once and success is terminal", () => {
    const r = applyPaymentEvents({
      expectedCurrency: "AED",
      processedEventIds: ["evt-0"],
      events: [
        {
          eventId: "evt-0",
          paymentId: "pay-1",
          kind: "succeeded",
          amountMinor: 907_200,
          currency: "AED",
        },
        {
          eventId: "evt-1",
          paymentId: "pay-1",
          kind: "succeeded",
          amountMinor: 907_200,
          currency: "AED",
        },
        {
          eventId: "evt-1",
          paymentId: "pay-1",
          kind: "succeeded",
          amountMinor: 907_200,
          currency: "AED",
        },
        {
          eventId: "evt-2",
          paymentId: "pay-1",
          kind: "failed",
          amountMinor: 907_200,
          currency: "AED",
        },
      ],
    });
    expect(r.duplicateEventIds).toEqual(["evt-0", "evt-1"]);
    expect(r.payments["pay-1"]).toBe("succeeded");
    expect(r.collectedMinor).toBe(907_200);
    expect(() =>
      applyPaymentEvents({
        expectedCurrency: "AED",
        events: [
          { eventId: "e", paymentId: "p", kind: "succeeded", amountMinor: 1, currency: "USD" },
        ],
      }),
    ).toThrow(/currency mismatch/);
  });
});
