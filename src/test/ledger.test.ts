import { describe, expect, it } from "vitest";
import {
  statements,
  sumMoney,
  trialBalance,
  validateEntry,
  type Entry,
} from "@/lib/ledger/engine";
import { demoAccounts as accounts, demoEntries } from "@/lib/ledger/demo-books";

describe("ledger rules", () => {
  it("rejects unbalanced entries", () =>
    expect(
      validateEntry(
        [
          { account: "1100", debit: "100", credit: "" },
          { account: "4100", debit: "", credit: "90" },
        ],
        accounts,
      ),
    ).toBe("unbalanced"));

  it("requires two nonzero lines", () =>
    expect(validateEntry([{ account: "1100", debit: "100", credit: "" }], accounts)).toBe(
      "minLines",
    ));

  it("rejects a line with both debit and credit", () =>
    expect(
      validateEntry(
        [
          { account: "1100", debit: "5", credit: "5" },
          { account: "4100", debit: "", credit: "0.01" },
          { account: "5100", debit: "0.01", credit: "" },
        ],
        accounts,
      ),
    ).toBe("badAmount"));

  it("sums decimal strings without binary float drift", () =>
    expect(sumMoney(["0.1", "0.2"])).toBe("0.30"));

  it.each([
    { decimals: 0 as const, amount: "100", invalid: "100.1" },
    { decimals: 2 as const, amount: "1.23", invalid: "1.234" },
    { decimals: 3 as const, amount: "1.234", invalid: "1.2345" },
  ])(
    "accepts balanced values at $decimals decimal places and formats the trial balance exactly",
    ({ decimals, amount, invalid }) => {
      const lines = [
        { account: "1100", debit: amount, credit: "" },
        { account: "4100", debit: "", credit: amount },
      ];
      const entry: Entry = {
        no: 1,
        date: "2026-01-01",
        memo: "Scaled amount",
        lines,
      };
      expect(validateEntry(lines, accounts, decimals)).toBeNull();
      expect(trialBalance([entry], accounts, decimals).find((row) => row.code === "1100")?.debit)
        .toBe(amount);
      expect(
        validateEntry(
          [lines[0]!, { ...lines[1]!, credit: invalid }],
          accounts,
          decimals,
        ),
      ).toBe("badAmount");
    },
  );

  it.each(["1,000.00", "1e3", "--1.00", "NaN", "0.0001", "1.00\\n"])(
    "rejects malformed or unsupported money text (%s)",
    (amount) =>
      expect(
        validateEntry(
          [
            { account: "1100", debit: amount, credit: "" },
            { account: "4100", debit: "", credit: amount },
          ],
          accounts,
        ),
      ).toBe("badAmount"),
  );

  it("preserves cents beyond JavaScript's safe integer range", () => {
    const amount = "90071992547409.91";
    const entry: Entry = {
      no: 1,
      date: "2026-01-01",
      memo: "Large exact amount",
      lines: [
        { account: "1100", debit: amount, credit: "" },
        { account: "4100", debit: "", credit: amount },
      ],
    };

    expect(validateEntry(entry.lines, accounts)).toBeNull();
    const tb = trialBalance([entry], accounts);
    expect(tb.find((row) => row.code === "1100")?.debit).toBe(amount);
    expect(tb.find((row) => row.code === "4100")?.credit).toBe(amount);
    expect(statements([entry], accounts).balanced).toBe(true);
  });

  it("returns the existing demo book totals as exact decimal text", () => {
    const tb = trialBalance(demoEntries, accounts);
    expect(sumMoney(tb.map((row) => row.debit))).toBe("940000.00");
    expect(sumMoney(tb.map((row) => row.credit))).toBe("940000.00");
    const result = statements(demoEntries, accounts);
    expect(result.netIncome).toBe("90000.00");
    expect(result.assets).toBe("720000.00");
    expect(result.balanced).toBe(true);
  });
});
