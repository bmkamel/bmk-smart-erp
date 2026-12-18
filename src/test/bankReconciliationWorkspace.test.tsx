import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BankReconciliationWorkspace } from "@/components/erp/BankReconciliationWorkspace";
const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});
const scope = {
  tenant_id: "11111111-1111-4111-8111-111111111111",
  company_id: "22222222-2222-4222-8222-222222222222",
  branch_id: "33333333-3333-4333-8333-333333333333",
};
const cashId = "77777777-7777-4777-8777-777777777777";
const workspace = {
  can_manage: true,
  cash_accounts: [
    {
      id: cashId,
      code: "BANK-1",
      name: "Main bank",
      currency: "AED",
      gl_account_id: "88888888-8888-4888-8888-888888888888",
    },
  ],
  statement_lines: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      cash_account_id: cashId,
      txn_date: "2026-01-31",
      description: "Bank charges",
      reference: "CHG-1",
      amount: "-25.0000",
      matched_journal_id: null,
      matched_line_no: null,
    },
  ],
  candidate_journal_lines: [
    {
      journal_id: "55555555-5555-4555-8555-555555555555",
      line_no: 2,
      entry_date: "2026-01-31",
      description: "Charges journal",
      cash_account_id: cashId,
      amount: "-25.0000",
    },
    {
      journal_id: "66666666-6666-4666-8666-666666666666",
      line_no: 1,
      entry_date: "2026-01-31",
      description: "Wrong amount",
      cash_account_id: cashId,
      amount: "-24.0000",
    },
  ],
};
describe("bank reconciliation workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockResolvedValue(workspace);
  });
  it("offers only exact-amount candidates and matches through the canonical RPC", async () => {
    render(<BankReconciliationWorkspace scope={scope} token="t" arabic={false} />);
    expect(await screen.findByText(/Bank charges/)).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Charges journal/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Wrong amount/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Posted journal line"), {
      target: { value: "55555555-5555-4555-8555-555555555555:2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Match" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_match_bank_statement_line",
        expect.objectContaining({
          t: scope.tenant_id,
          c: scope.company_id,
          p_line: "44444444-4444-4444-8444-444444444444",
          p_journal: "55555555-5555-4555-8555-555555555555",
          p_line_no: 2,
        }),
        "t",
      ),
    );
  });
  it("imports pasted CSV for the chosen cash account", async () => {
    render(<BankReconciliationWorkspace scope={scope} token="t" arabic={false} />);
    await screen.findByText(/Bank charges/);
    fireEvent.change(screen.getByLabelText("Cash account"), { target: { value: cashId } });
    fireEvent.change(screen.getByLabelText(/Statement lines/), {
      target: { value: "2026-02-01,Receipt,R-9,1000.5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import statement lines" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_import_bank_statement_lines",
        expect.objectContaining({
          p_cash_account: cashId,
          p_lines: [
            { txn_date: "2026-02-01", description: "Receipt", reference: "R-9", amount: "1000.5" },
          ],
        }),
        "t",
      ),
    );
  });
});
