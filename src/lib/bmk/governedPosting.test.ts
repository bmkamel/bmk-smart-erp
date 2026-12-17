import { describe, expect, it } from "vitest";
import { governedPostingArgs, validateGovernedLines } from "./governedPosting";
import { RPC_SIGNATURES } from "./contract";
describe("governed posting", () => {
  it("accepts balanced lines", () => {
    expect(
      validateGovernedLines([
        { account_id: "a", debit: 100, credit: 0 },
        { account_id: "b", debit: 0, credit: 100 },
      ]),
    ).toBeNull();
  });
  it("rejects unbalanced and two-sided lines", () => {
    expect(
      validateGovernedLines([
        { account_id: "a", debit: 100, credit: 0 },
        { account_id: "b", debit: 0, credit: 90 },
      ]),
    ).toMatch(/balance/);
    expect(
      validateGovernedLines([
        { account_id: "a", debit: 100, credit: 100 },
        { account_id: "b", debit: 0, credit: 100 },
      ]),
    ).toMatch(/positive/);
  });
  it("builds RPC args and contract covers governed + session RPCs", () => {
    expect(
      governedPostingArgs("t", "c", "depreciation", "p", "2026-12-31", "Dep", [
        { account_id: "a", debit: 5, credit: 0 },
        { account_id: "b", debit: 0, credit: 5 },
      ]).p_kind,
    ).toBe("depreciation");
    for (const n of [
      "bmk_request_governed_posting",
      "bmk_action_governed_posting",
      "bmk_import_bank_statement_lines",
      "bmk_match_bank_statement_line",
      "bmk_session",
      "bmk_uecoa_manage",
    ] as const)
      expect(RPC_SIGNATURES[n]).toBeDefined();
  });
});
