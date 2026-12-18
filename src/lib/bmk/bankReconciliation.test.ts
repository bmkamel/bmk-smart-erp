import { describe, expect, it } from "vitest";
import { RPC_SIGNATURES } from "./contract";
import { bankImportArgs, bankMatchArgs, parseBankStatementCsv } from "./bankReconciliation";

describe("bank reconciliation", () => {
  it("parses CSV with header, quoted commas and signed decimal strings", () => {
    expect(
      parseBankStatementCsv(
        'txn_date,description,reference,amount\n2026-01-31,"Charges, monthly",CHG-1,-25.0000\n2026-02-01,Receipt,R-9,1000.5',
      ),
    ).toEqual([
      {
        txn_date: "2026-01-31",
        description: "Charges, monthly",
        reference: "CHG-1",
        amount: "-25.0000",
      },
      { txn_date: "2026-02-01", description: "Receipt", reference: "R-9", amount: "1000.5" },
    ]);
  });
  it("rejects zero amounts, bad dates and wrong column counts", () => {
    expect(() => parseBankStatementCsv("2026-01-31,X,R,0")).toThrow(/non-zero/);
    expect(() => parseBankStatementCsv("31-01-2026,X,R,5")).toThrow(/invalid date/);
    expect(() => parseBankStatementCsv("2026-01-31,X,5")).toThrow(/needs date/);
    expect(() => parseBankStatementCsv("")).toThrow(/No statement lines/);
  });
  it("builds canonical RPC args and contract covers 0074 RPCs", () => {
    expect(bankImportArgs("t", "c", "cash", [])).toEqual({
      t: "t",
      c: "c",
      p_cash_account: "cash",
      p_lines: [],
    });
    expect(bankMatchArgs("t", "c", "line", null, null)).toEqual({
      t: "t",
      c: "c",
      p_line: "line",
      p_journal: null,
      p_line_no: null,
    });
    for (const name of [
      "bmk_bank_reconciliation_workspace",
      "bmk_import_bank_statement_lines",
      "bmk_match_bank_statement_line",
    ] as const)
      expect(RPC_SIGNATURES[name]).toBeDefined();
  });
});
