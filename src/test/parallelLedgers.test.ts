import { describe, expect, it } from "vitest";
import {
  advanceAdjustment,
  advanceLedgerPeriod,
  allTrialBalances,
  assertPostingAllowed,
  capitalisationDifference,
  closingEntryProposal,
  depreciationDifference,
  inventoryValuationDifference,
  ledgerProfitMinor,
  provisionDifference,
  reconcileLedgers,
  revenueTimingDifference,
  reverseInLedger,
  selectReportingLedger,
  translateTrialBalance,
  trialBalance,
  validateConsolidationSelection,
  validateLedgerSet,
  type LedgerDefinition,
  type LedgerJournalEntry,
} from "@/lib/bmk/parallelLedgers";

const LEDGERS: LedgerDefinition[] = [
  {
    id: "led-ifrs",
    code: "IFRS",
    principle: "IFRS",
    currency: "AED",
    fiscalYearStartMonth: 1,
    isPrimary: true,
    purposes: ["financial_statements", "consolidation"],
  },
  {
    id: "led-local",
    code: "LOCAL",
    principle: "local_gaap",
    currency: "AED",
    fiscalYearStartMonth: 4,
    isPrimary: false,
    purposes: ["statutory_filing"],
  },
  {
    id: "led-tax",
    code: "TAX",
    principle: "tax",
    currency: "AED",
    fiscalYearStartMonth: 1,
    isPrimary: false,
    purposes: ["tax_filing"],
  },
];
const M = (major: number) => major * 100;
const COMMON: LedgerJournalEntry[] = [
  {
    id: "JE-SALE",
    period: "2026-12",
    scope: "common",
    category: "sale",
    lines: [
      { account: "1100 Cash", debitMinor: M(1_000_000), creditMinor: 0 },
      { account: "4100 Revenue", debitMinor: 0, creditMinor: M(1_000_000) },
    ],
  },
  {
    id: "JE-OPEX",
    period: "2026-12",
    scope: "common",
    category: "opex",
    lines: [
      { account: "6100 Operating expense", debitMinor: M(600_000), creditMinor: 0 },
      { account: "1100 Cash", debitMinor: 0, creditMinor: M(600_000) },
    ],
  },
  {
    id: "JE-DEP",
    period: "2026-12",
    scope: "common",
    category: "depreciation",
    lines: [
      { account: "6200 Depreciation expense", debitMinor: M(50_000), creditMinor: 0 },
      { account: "1590 Accumulated depreciation", debitMinor: 0, creditMinor: M(50_000) },
    ],
  },
  {
    id: "JE-PROV",
    period: "2026-12",
    scope: "common",
    category: "provision",
    lines: [
      { account: "6300 Provision expense", debitMinor: M(80_000), creditMinor: 0 },
      { account: "2400 Provision", debitMinor: 0, creditMinor: M(80_000) },
    ],
  },
];
const REVENUE = ["4100 Revenue"];
const EXPENSES = ["6100 Operating expense", "6200 Depreciation expense", "6300 Provision expense"];

function adjustments() {
  const dep = depreciationDifference({
    id: "ADJ-DEP",
    period: "2026-12",
    targetLedgerId: "led-tax",
    costMinor: M(500_000),
    residualMinor: 0,
    primaryLifeYears: 10,
    parallelLifeYears: 5,
    elapsedYears: 1,
    expenseAccount: "6200 Depreciation expense",
    accumulatedAccount: "1590 Accumulated depreciation",
  });
  const rev = revenueTimingDifference({
    id: "ADJ-REV",
    period: "2026-12",
    targetLedgerId: "led-tax",
    contractMinor: M(200_000),
    primaryRecognisedBps: 7_500,
    parallelRecognisedBps: 10_000,
    deferredAccount: "2300 Deferred revenue",
    revenueAccount: "4100 Revenue",
  });
  const prov = provisionDifference({
    id: "ADJ-PROV",
    period: "2026-12",
    targetLedgerId: "led-tax",
    amountMinor: M(80_000),
    primaryRecognisedBps: 10_000,
    parallelRecognisedBps: 0,
    expenseAccount: "6300 Provision expense",
    provisionAccount: "2400 Provision",
  });
  return { dep, rev, prov, specific: [dep.entry!, rev.entry!, prov.entry!] };
}

describe("parallel ledgers (FIN-024)", () => {
  it("validates the ledger set and returns the primary", () => {
    expect(validateLedgerSet(LEDGERS).code).toBe("IFRS");
    expect(() => validateLedgerSet(LEDGERS.map((l) => ({ ...l, isPrimary: false })))).toThrow(
      /exactly one primary/,
    );
    expect(() => validateLedgerSet([...LEDGERS, { ...LEDGERS[1]!, id: "x" }])).toThrow(
      /duplicate ledger code/,
    );
    expect(() => validateLedgerSet([{ ...LEDGERS[0]!, currency: "aed" }])).toThrow(/ISO 4217/);
    expect(() => validateLedgerSet([{ ...LEDGERS[0]!, fiscalYearStartMonth: 13 }])).toThrow(/1-12/);
  });

  it("selects exactly one ledger per reporting purpose", () => {
    expect(selectReportingLedger(LEDGERS, "consolidation").code).toBe("IFRS");
    expect(selectReportingLedger(LEDGERS, "tax_filing").code).toBe("TAX");
    expect(() => selectReportingLedger(LEDGERS, "management")).toThrow(/no ledger serves/);
    const dup = LEDGERS.map((l) =>
      l.id === "led-local" ? { ...l, purposes: ["tax_filing" as const] } : l,
    );
    expect(() => selectReportingLedger(dup, "tax_filing")).toThrow(/exactly one/);
  });

  it("consolidation selection is one ledger per entity, never double-counted", () => {
    const byEntity = { "co-a": LEDGERS, "co-b": LEDGERS };
    expect(() =>
      validateConsolidationSelection(
        [
          { entityId: "co-a", ledgerId: "led-ifrs" },
          { entityId: "co-b", ledgerId: "led-local" },
        ],
        byEntity,
      ),
    ).not.toThrow();
    expect(() =>
      validateConsolidationSelection(
        [
          { entityId: "co-a", ledgerId: "led-ifrs" },
          { entityId: "co-a", ledgerId: "led-tax" },
          { entityId: "co-b", ledgerId: "led-ifrs" },
        ],
        byEntity,
      ),
    ).toThrow(/double-count/);
    expect(() =>
      validateConsolidationSelection([{ entityId: "co-a", ledgerId: "led-ifrs" }], byEntity),
    ).toThrow(/no consolidation ledger/);
  });

  it("acceptance: primary profit 270,000 and tax profit 350,000", () => {
    const { specific } = adjustments();
    const [primary, local, tax] = allTrialBalances(LEDGERS, [...COMMON, ...specific]);
    expect(ledgerProfitMinor(primary!, REVENUE, EXPENSES)).toBe(M(270_000));
    expect(ledgerProfitMinor(local!, REVENUE, EXPENSES)).toBe(M(270_000));
    expect(ledgerProfitMinor(tax!, REVENUE, EXPENSES)).toBe(M(350_000));
    for (const tb of [primary!, local!, tax!]) expect(tb.totalDebitMinor).toBe(tb.totalCreditMinor);
    // Tax-specific entries never leak into the primary or local ledger.
    expect(primary!.entryIds).not.toContain("ADJ-DEP");
    expect(tax!.entryIds).toContain("ADJ-DEP");
    expect(primary!.balances["2400 Provision"]).toBe(-M(80_000));
    expect(tax!.balances["2400 Provision"]).toBe(0);
  });

  it("GAAP differences carry exact signed amounts and balanced entries", () => {
    const { dep, rev, prov } = adjustments();
    expect(dep.primaryAnnualMinor).toBe(M(50_000));
    expect(dep.parallelAnnualMinor).toBe(M(100_000));
    expect(dep.differenceMinor).toBe(M(50_000));
    expect(rev.primaryRecognisedMinor).toBe(M(150_000));
    expect(rev.differenceMinor).toBe(M(50_000));
    expect(prov.differenceMinor).toBe(-M(80_000));
    for (const a of [dep, rev, prov]) {
      const debit = a.entry!.lines.reduce((s, l) => s + l.debitMinor, 0);
      const credit = a.entry!.lines.reduce((s, l) => s + l.creditMinor, 0);
      expect(debit).toBe(credit);
      expect(a.entry!.scope).toBe("ledger_specific");
    }
  });

  it("depreciation difference caps at depreciable amount and zeroes after life", () => {
    const late = depreciationDifference({
      id: "A",
      period: "2032-12",
      targetLedgerId: "led-tax",
      costMinor: M(500_000),
      residualMinor: M(50_000),
      primaryLifeYears: 10,
      parallelLifeYears: 5,
      elapsedYears: 6,
      expenseAccount: "6200",
      accumulatedAccount: "1590",
    });
    expect(late.parallelAnnualMinor).toBe(0);
    expect(late.accumulatedDifferenceMinor).toBe(M(450_000) - M(270_000));
    expect(() =>
      depreciationDifference({
        id: "A",
        period: "p",
        targetLedgerId: "led-tax",
        costMinor: M(10),
        residualMinor: M(11),
        primaryLifeYears: 1,
        parallelLifeYears: 1,
        elapsedYears: 1,
        expenseAccount: "x",
        accumulatedAccount: "y",
      }),
    ).toThrow(/residual cannot exceed/);
  });

  it("capitalisation and inventory differences sign correctly; zero gives no entry", () => {
    const cap = capitalisationDifference({
      id: "A",
      period: "p",
      targetLedgerId: "led-tax",
      costMinor: M(120_000),
      primaryCapitalisedBps: 10_000,
      parallelCapitalisedBps: 0,
      assetAccount: "1700",
      expenseAccount: "6400",
    });
    expect(cap.differenceMinor).toBe(-M(120_000));
    const inv = inventoryValuationDifference({
      id: "B",
      period: "p",
      targetLedgerId: "led-tax",
      primaryValueMinor: M(90_000),
      parallelValueMinor: M(100_000),
      inventoryAccount: "1300",
      costOfSalesAccount: "5100",
    });
    expect(inv.differenceMinor).toBe(M(10_000));
    const zero = inventoryValuationDifference({
      id: "C",
      period: "p",
      targetLedgerId: "led-tax",
      primaryValueMinor: M(5),
      parallelValueMinor: M(5),
      inventoryAccount: "1300",
      costOfSalesAccount: "5100",
    });
    expect(zero.entry).toBeNull();
  });

  it("reconciliation fully explains the acceptance difference", () => {
    const { specific } = adjustments();
    const [primary, , tax] = allTrialBalances(LEDGERS, [...COMMON, ...specific]);
    const rec = reconcileLedgers(primary!, tax!, specific, LEDGERS);
    expect(rec.fullyExplained).toBe(true);
    expect(rec.totalUnexplainedMinor).toBe(0);
    const revenueRow = rec.rows.find((r) => r.account === "4100 Revenue")!;
    expect(revenueRow.differenceMinor).toBe(-M(50_000));
    expect(revenueRow.explainedMinor).toBe(-M(50_000));
  });

  it("reconciliation reports an unexplained remainder, never plugs it", () => {
    const { specific } = adjustments();
    const [primary, , tax] = allTrialBalances(LEDGERS, [...COMMON, ...specific]);
    const rec = reconcileLedgers(primary!, tax!, specific.slice(0, 2), LEDGERS);
    expect(rec.fullyExplained).toBe(false);
    expect(rec.totalUnexplainedMinor).toBe(M(160_000)); // provision expense + provision account
    expect(() => reconcileLedgers(primary!, tax!, [COMMON[0]!], LEDGERS)).toThrow(/not specific/);
  });

  it("posting fails closed: unbalanced, duplicate, unknown target, common with target", () => {
    const bad = (e: LedgerJournalEntry) => () => trialBalance(LEDGERS[0]!, [e], LEDGERS);
    expect(
      bad({
        ...COMMON[0]!,
        lines: [
          { account: "a", debitMinor: 1, creditMinor: 0 },
          { account: "b", debitMinor: 0, creditMinor: 2 },
        ],
      }),
    ).toThrow(/unbalanced/);
    expect(() => trialBalance(LEDGERS[0]!, [COMMON[0]!, COMMON[0]!], LEDGERS)).toThrow(
      /duplicate entry/,
    );
    expect(bad({ ...COMMON[0]!, scope: "ledger_specific", targetLedgerId: "nope" })).toThrow(
      /unknown ledger/,
    );
    expect(bad({ ...COMMON[0]!, targetLedgerId: "led-tax" })).toThrow(/common but names/);
    expect(
      bad({
        ...COMMON[0]!,
        lines: [
          { account: "a", debitMinor: 1, creditMinor: 1 },
          { account: "b", debitMinor: 0, creditMinor: 0 },
        ],
      }),
    ).toThrow(/both debit and credit/);
  });

  it("ledger-specific reversal leaves other ledgers untouched", () => {
    const reversal = reverseInLedger(COMMON[3]!, "led-tax", "REV-PROV", "2026-12", LEDGERS);
    const [primary, , tax] = allTrialBalances(LEDGERS, [...COMMON, reversal]);
    expect(primary!.balances["2400 Provision"]).toBe(-M(80_000));
    expect(tax!.balances["2400 Provision"]).toBe(0);
    expect(() =>
      reverseInLedger(adjustments().specific[0]!, "led-ifrs", "R", "p", LEDGERS),
    ).toThrow(/never posted/);
  });

  it("period close is independent per ledger with reopen separation", () => {
    let tax = { ledgerId: "led-tax", period: "2026-12", status: "open" as const };
    expect(() => advanceLedgerPeriod(tax, "close", "controller")).toThrow(/soft-close before/);
    tax = advanceLedgerPeriod(tax, "soft_close", "accountant") as typeof tax;
    expect(() => assertPostingAllowed(tax)).toThrow(/soft-closed/);
    expect(() => assertPostingAllowed(tax, { closingEntry: true })).not.toThrow();
    tax = advanceLedgerPeriod(tax, "close", "controller") as typeof tax;
    expect(() => assertPostingAllowed(tax, { closingEntry: true })).toThrow(
      /closed; posting refused/,
    );
    expect(() => advanceLedgerPeriod(tax, "reopen", "controller")).toThrow(/cannot reopen/);
    expect(advanceLedgerPeriod(tax, "reopen", "cfo").status).toBe("open");
    // The primary ledger period is a separate state and stays open.
    expect(() =>
      assertPostingAllowed({ ledgerId: "led-ifrs", period: "2026-12", status: "open" }),
    ).not.toThrow();
  });

  it("closing proposal moves that ledger's profit to retained earnings", () => {
    const { specific } = adjustments();
    const [, , tax] = allTrialBalances(LEDGERS, [...COMMON, ...specific]);
    const closing = closingEntryProposal({
      id: "CLOSE",
      period: "2026-12",
      ledgerId: "led-tax",
      tb: tax!,
      revenueAccounts: REVENUE,
      expenseAccounts: EXPENSES,
      retainedEarningsAccount: "3200 Retained earnings",
    });
    expect(closing.profitMinor).toBe(M(350_000));
    const re = closing.entry!.lines.find((l) => l.account.startsWith("3200"))!;
    expect(re.creditMinor).toBe(M(350_000));
    const debit = closing.entry!.lines.reduce((s, l) => s + l.debitMinor, 0);
    const credit = closing.entry!.lines.reduce((s, l) => s + l.creditMinor, 0);
    expect(debit).toBe(credit);
  });

  it("presentation translation ties exactly through the CTA line", () => {
    const [primary] = allTrialBalances(LEDGERS, COMMON);
    const translated = translateTrialBalance(primary!, 27, 100, "3900 CTA");
    expect(translated.totalDebitMinor).toBe(translated.totalCreditMinor);
    expect(translated.balances["4100 Revenue"]).toBe(-M(270_000));
    expect(() => translateTrialBalance(primary!, 0, 100, "3900")).toThrow(/positive integer/);
  });

  it("adjustment controls enforce separation of duties and immutability", () => {
    let c = { status: "draft" as const, preparedBy: "accountant" };
    expect(() => advanceAdjustment(c, "review", "accountant")).toThrow(/cannot review/);
    expect(() => advanceAdjustment(c, "approve", "approver")).toThrow(/review before/);
    c = advanceAdjustment(c, "review", "reviewer") as typeof c;
    expect(() => advanceAdjustment(c, "approve", "reviewer")).toThrow(/cannot approve/);
    c = advanceAdjustment(c, "approve", "approver") as typeof c;
    expect(() => advanceAdjustment(c, "post", "approver")).toThrow(/approver cannot post/);
    c = advanceAdjustment(c, "post", "poster") as typeof c;
    expect(c.status).toBe("posted");
    expect(() => advanceAdjustment(c, "review", "x")).toThrow(/immutable/);
  });
});
