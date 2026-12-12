import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FxRevaluationWorkspace } from "@/components/erp/FxRevaluationWorkspace";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = {
  tenant_id: "00000000-0000-4000-8000-000000000010",
  company_id: "00000000-0000-4000-8000-000000000011",
  branch_id: "00000000-0000-4000-8000-000000000012",
};
const otherCompany = "00000000-0000-4000-8000-000000000014";
const cashId = "00000000-0000-4000-8000-000000000001";
const gainId = "00000000-0000-4000-8000-000000000002";
const lossId = "00000000-0000-4000-8000-000000000003";
const runId = "00000000-0000-4000-8000-000000000004";
const run = {
  id: runId,
  code: "FX-1",
  display_code: "FX-0001",
  cash_account_id: cashId,
  account_id: "00000000-0000-4000-8000-000000000005",
  currency: "USD",
  as_of: "2026-01-31",
  period_id: "00000000-0000-4000-8000-000000000006",
  status: "SUBMITTED",
  rate: "3.675000",
  foreign_balance: "9007199254740993.12",
  carrying_amount: "100.00",
  target_amount: "120.00",
  difference: "20.00",
  journal_id: null,
  prepared_by: "00000000-0000-4000-8000-000000000013",
  approved_by: null,
  posted_by: null,
};

describe("FX revaluation workspace", () => {
  beforeEach(() => {
    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_fx_revaluation_workspace") return Promise.resolve({ runs: [run] });
      if (name === "bmk_treasury_workspace")
        return Promise.resolve({
          cash_accounts: [{ id: cashId, code: "BANK-FX", name: "Foreign bank", currency: "USD" }],
        });
      if (name === "bmk_chart_workspace")
        return Promise.resolve({
          accounts: [
            {
              id: gainId,
              code: "7100",
              name: "FX gains",
              active: true,
              postable: true,
              category: "REVENUE",
            },
            {
              id: lossId,
              code: "8100",
              name: "FX losses",
              active: true,
              postable: true,
              category: "EXPENSE",
            },
          ],
        });
      return Promise.resolve(null);
    });
  });

  it("loads scoped company runs and keeps large accounting amounts as exact text", async () => {
    render(<FxRevaluationWorkspace scope={scope} token="token" arabic />);
    expect(await screen.findByText("إعادة تقييم العملات الأجنبية")).toBeInTheDocument();
    expect(screen.getByText("9007199254740993.12")).toBeInTheDocument();
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_fx_revaluation_workspace",
        { t: scope.tenant_id, c: scope.company_id },
        "token",
        expect.any(AbortSignal),
      ),
    );
    expect(screen.getByRole("button", { name: "موافقة" })).toBeEnabled();
  });

  it("prepares and approves through separate scoped RPC calls", async () => {
    render(<FxRevaluationWorkspace scope={scope} token="token" arabic={false} />);
    await screen.findByText(/FX-0001/);
    fireEvent.change(screen.getByLabelText("Foreign-currency cash account"), {
      target: { value: cashId },
    });
    fireEvent.change(screen.getByLabelText("Reporting period end"), {
      target: { value: "2026-01-31" },
    });
    fireEvent.change(screen.getByLabelText("FX gain account"), { target: { value: gainId } });
    fireEvent.change(screen.getByLabelText("FX loss account"), { target: { value: lossId } });
    fireEvent.click(screen.getByRole("button", { name: "Prepare revaluation" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_prepare_fx_revaluation",
        {
          t: scope.tenant_id,
          c: scope.company_id,
          p_cash_account: cashId,
          p_as_of: "2026-01-31",
          p_gain_account: gainId,
          p_loss_account: lossId,
        },
        "token",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_fx_revaluation_action",
        {
          t: scope.tenant_id,
          c: scope.company_id,
          p_run: runId,
          p_action: "approve",
          p_reason: null,
        },
        "token",
      ),
    );
  });

  it("clears prior-company account choices while the next scope is loading", async () => {
    const { rerender } = render(
      <FxRevaluationWorkspace scope={scope} token="token" arabic={false} />,
    );
    expect(await screen.findByRole("option", { name: /Foreign bank/ })).toBeInTheDocument();
    const previous = callRpcMock.getMockImplementation();
    callRpcMock.mockImplementation((name: string, args?: { c?: string }) => {
      if (name === "bmk_fx_revaluation_workspace" && args?.c === otherCompany)
        return new Promise(() => {});
      return previous?.(name, args);
    });
    rerender(
      <FxRevaluationWorkspace
        scope={{ ...scope, company_id: otherCompany }}
        token="token"
        arabic={false}
      />,
    );
    expect(await screen.findByPlaceholderText("Cash account UUID")).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Foreign bank/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /FX gains/ })).not.toBeInTheDocument();
  });
});
