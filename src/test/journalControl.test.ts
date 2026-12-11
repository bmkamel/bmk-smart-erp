import { describe, expect, it } from "vitest";
import {
  checkedJournalDate,
  checkedJournalLines,
  journalTotals,
  nextJournalCursor,
} from "@/lib/bmk/journalControl";

const accounts = [{ id: "cash" }, { id: "revenue" }, { id: "expense" }];
const period = {
  id: "period-1",
  code: "2026-01",
  starts_on: "2026-01-01",
  ends_on: "2026-01-31",
  is_open: true,
};

describe("manual journal controls", () => {
  it("balances six-decimal amounts exactly beyond JavaScript integer precision", () => {
    expect(
      journalTotals([
        { account_id: "cash", side: "debit", amount: "9007199254740993.000001" },
        { account_id: "revenue", side: "credit", amount: "9007199254740993" },
        { account_id: "expense", side: "credit", amount: "0.000001" },
      ]),
    ).toEqual({
      debit: "9007199254740993.000001",
      credit: "9007199254740993.000001",
      difference: "0.000000",
      balanced: true,
    });
  });

  it("accepts balanced journal lines and transports only the selected side", () => {
    expect(
      checkedJournalLines(
        [
          { account_id: "cash", side: "debit", amount: "125.25" },
          { account_id: "revenue", side: "credit", amount: "125.250000" },
        ],
        accounts,
      ),
    ).toEqual([
      { account_id: "cash", debit: "125.25", credit: "0" },
      { account_id: "revenue", debit: "0", credit: "125.250000" },
    ]);
  });

  it("rejects unbalanced, zero, invalid-side, unknown-account and over-precision lines", () => {
    const invalid = [
      [
        { account_id: "cash", side: "debit", amount: "10" },
        { account_id: "revenue", side: "credit", amount: "9" },
      ],
      [
        { account_id: "cash", side: "debit", amount: "0" },
        { account_id: "revenue", side: "credit", amount: "0" },
      ],
      [
        { account_id: "cash", side: "transfer", amount: "1" },
        { account_id: "revenue", side: "credit", amount: "1" },
      ],
      [
        { account_id: "missing", side: "debit", amount: "1" },
        { account_id: "revenue", side: "credit", amount: "1" },
      ],
      [
        { account_id: "cash", side: "debit", amount: "1.0000001" },
        { account_id: "revenue", side: "credit", amount: "1.0000001" },
      ],
    ] as const;

    for (const lines of invalid) expect(() => checkedJournalLines(lines, accounts)).toThrow();
  });

  it("requires between two and 500 lines", () => {
    expect(() =>
      checkedJournalLines([{ account_id: "cash", side: "debit", amount: "1" }], accounts),
    ).toThrow();
    expect(() =>
      checkedJournalLines(
        Array.from({ length: 501 }, (_, index) => ({
          account_id: index % 2 ? "revenue" : "cash",
          side: index % 2 ? "credit" : "debit",
          amount: "1",
        })),
        accounts,
      ),
    ).toThrow();
  });

  it("accepts only dates inside the selected open fiscal period", () => {
    expect(checkedJournalDate([period], period.id, "2026-01-01")).toEqual({
      period: period.id,
      entry_day: "2026-01-01",
    });
    expect(checkedJournalDate([period], period.id, "2026-01-31").entry_day).toBe("2026-01-31");
    expect(() => checkedJournalDate([period], period.id, "2025-12-31")).toThrow();
    expect(() => checkedJournalDate([period], period.id, "2026-02-01")).toThrow();
    expect(() =>
      checkedJournalDate([{ ...period, is_open: false }], period.id, "2026-01-15"),
    ).toThrow();
  });

  it("uses the last row as the keyset cursor and stops after the final page", () => {
    const entries = [
      { id: "latest", entry_date: "2026-01-31" },
      { id: "last-on-day", entry_date: "2026-01-30" },
    ];
    expect(nextJournalCursor(entries, true)).toEqual({
      after_date: "2026-01-30",
      after_id: "last-on-day",
    });
    expect(nextJournalCursor(entries, false)).toBeNull();
    expect(() => nextJournalCursor([], true)).toThrow();
  });
});
