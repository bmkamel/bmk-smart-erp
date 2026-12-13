import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LeasePostingWorkspace } from "@/components/erp/LeasePostingWorkspace";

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
const requestId = "44444444-4444-4444-8444-444444444444";
const workspace = {
  permissions: { request: true },
  leases: [
    {
      id: "55555555-5555-4555-8555-555555555555",
      code: "LEASE-1",
      name: "Office",
      status: "ACTIVE",
      schedule_period_no: 1,
      due_date: "2026-01-31",
      payment: "110.00",
      interest: "10.00",
      principal: "100.00",
      amortization: "20.00",
    },
  ],
  periods: [
    {
      id: "66666666-6666-4666-8666-666666666666",
      code: "2026-01",
      starts_on: "2026-01-01",
      ends_on: "2026-01-31",
    },
  ],
  accounts: [{ id: "77777777-7777-4777-8777-777777777777", code: "1001", name: "Cash" }],
  requests: [
    {
      id: requestId,
      lease_id: "55555555-5555-4555-8555-555555555555",
      lease_code: "LEASE-1",
      period_id: "66666666-6666-4666-8666-666666666666",
      period_code: "2026-01",
      schedule_period_no: 1,
      status: "SUBMITTED",
      requested_at: "2026-01-15T12:00:00Z",
      approved_at: null,
      posted_at: null,
      journal_id: null,
      can_approve: true,
      can_reject: true,
      can_cancel: false,
      can_post: false,
    },
  ],
};

describe("lease posting workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockResolvedValue(workspace);
  });

  it("uses scoped workspace data and honors server-side checker actions and reasons", async () => {
    render(<LeasePostingWorkspace scope={scope} token="session-token" arabic={false} />);
    expect(await screen.findByText("LEASE-1 · 2026-01 · Schedule no. 1")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Lease"), {
      target: { value: workspace.leases[0]!.id },
    });
    expect(screen.getByText("110.00")).toBeInTheDocument();
    const reject = screen.getByRole("button", { name: "Reject" });
    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
    expect(reject).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Reason for rejection or cancellation"), {
      target: { value: "Invalid schedule" },
    });
    expect(reject).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_action_lease_posting_request",
        {
          t: scope.tenant_id,
          c: scope.company_id,
          p_request: requestId,
          p_action: "approve",
          p_reason: null,
        },
        "session-token",
      ),
    );
  });

  it("submits a maker request without calculating financial values in the browser", async () => {
    render(<LeasePostingWorkspace scope={scope} token="session-token" arabic={false} />);
    await screen.findByText("LEASE-1 · 2026-01 · Schedule no. 1");
    fireEvent.change(screen.getByLabelText("Lease"), {
      target: { value: workspace.leases[0]!.id },
    });
    fireEvent.change(screen.getByLabelText("Fiscal period"), {
      target: { value: workspace.periods[0]!.id },
    });
    fireEvent.change(screen.getByLabelText("Cash account"), {
      target: { value: workspace.accounts[0]!.id },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit posting request" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_request_lease_period",
        {
          t: scope.tenant_id,
          c: scope.company_id,
          p_lease: workspace.leases[0]!.id,
          p_period_id: workspace.periods[0]!.id,
          p_cash_account: workspace.accounts[0]!.id,
        },
        "session-token",
      ),
    );
  });
});
