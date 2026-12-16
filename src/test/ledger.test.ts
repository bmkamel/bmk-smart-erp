import { describe, expect, it } from "vitest";
import { statements, trialBalance, validateEntry, type Entry } from "@/lib/ledger/engine";
import { demoAccounts as A, demoEntries as E } from "@/lib/ledger/demo-books";

describe("ledger rules", () => {
  it("rejects unbalanced entries", () =>
    expect(
      validateEntry(
        [
          { account: "1100", debit: 100, credit: 0 },
          { account: "4100", debit: 0, credit: 90 },
        ],
        A,
      ),
    ).toBe("unbalanced"));
  it("requires two lines", () =>
    expect(validateEntry([{ account: "1100", debit: 100, credit: 0 }], A)).toBe("minLines"));
  it("rejects a line with both debit and credit", () =>
    expect(
      validateEntry(
        [
          { account: "1100", debit: 5, credit: 5 },
          { account: "4100", debit: 0, credit: 0.01 },
          { account: "5100", debit: 0.01, credit: 0 },
        ],
        A,
      ),
    ).toBe("badAmount"));
  it("accepts balanced cents without float drift", () =>
    expect(
      validateEntry(
        [
          { account: "1100", debit: 0.1, credit: 0 },
          { account: "1200", debit: 0.2, credit: 0 },
          { account: "4100", debit: 0, credit: 0.3 },
        ],
        A,
      ),
    ).toBeNull());
  it("rejects sub-cent precision instead of rounding a balanced pair", () =>
    expect(
      validateEntry(
        [
          { account: "1100", debit: 1.005, credit: 0 },
          { account: "4100", debit: 0, credit: 1.005 },
        ],
        A,
      ),
    ).toBe("badAmount"));
  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0.001, 100_000_000_000_000])(
    "rejects invalid or unsafe cent amounts (%s)",
    (amount) =>
      expect(
        validateEntry(
          [
            { account: "1100", debit: amount, credit: 0 },
            { account: "4100", debit: 0, credit: amount },
          ],
          A,
        ),
      ).toBe("badAmount"),
  );
  it("trial balance and statements aggregate decimal values as exact cents", () => {
    const entries: Entry[] = [
      {
        no: 1,
        date: "2026-01-01",
        memo: "First",
        lines: [
          { account: "1100", debit: 0.1, credit: 0 },
          { account: "4100", debit: 0, credit: 0.1 },
        ],
      },
      {
        no: 2,
        date: "2026-01-02",
        memo: "Second",
        lines: [
          { account: "1100", debit: 0.2, credit: 0 },
          { account: "4100", debit: 0, credit: 0.2 },
        ],
      },
    ];
    const tb = trialBalance(entries, A);
    expect(tb.find((row) => row.code === "1100")?.debit).toBe(0.3);
    expect(tb.find((row) => row.code === "4100")?.credit).toBe(0.3);
    expect(statements(entries, A).balanced).toBe(true);
  });
  it("trial balance fails closed when a total exceeds safe cents", () => {
    const entries: Entry[] = [
      {
        no: 1,
        date: "2026-01-01",
        memo: "First",
        lines: [
          { account: "1100", debit: 50_000_000_000_000, credit: 0 },
          { account: "4100", debit: 0, credit: 50_000_000_000_000 },
        ],
      },
      {
        no: 2,
        date: "2026-01-02",
        memo: "Second",
        lines: [
          { account: "1100", debit: 50_000_000_000_000, credit: 0 },
          { account: "4100", debit: 0, credit: 50_000_000_000_000 },
        ],
      },
    ];
    expect(() => trialBalance(entries, A)).toThrow(RangeError);
  });
  it("trial balance debits equal credits", () => {
    const tb = trialBalance(E, A);
    expect(tb.reduce((s, r) => s + r.debit, 0)).toBe(tb.reduce((s, r) => s + r.credit, 0));
  });
  it("statements: net income 90,000 and balance sheet balances", () => {
    const s = statements(E, A);
    expect(s.netIncome).toBe(90000);
    expect(s.assets).toBe(720000);
    expect(s.balanced).toBe(true);
  });
});
