import { describe, expect, it } from "vitest";
import { statements, trialBalance, validateEntry } from "@/lib/ledger/engine";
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
