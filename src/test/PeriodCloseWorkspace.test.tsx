import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodCloseWorkspace } from "@/components/erp/PeriodCloseWorkspace";
import { PERIOD_CLOSE_TASKS } from "@/lib/bmk/periodClose";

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
const periodId = "00000000-0000-4000-8000-000000000001";
const caseId = "00000000-0000-4000-8000-000000000002";
const caseData = {
  id: caseId,
  code: "CLOSE-1",
  display_code: "CLOSE-0001",
  status: "OPEN",
  prepared_by: "00000000-0000-4000-8000-000000000013",
  prepared_at: "2026-01-31T12:00:00Z",
  reviewed_by: null,
  reviewed_at: null,
  reviewed_snapshot: null,
  tasks: PERIOD_CLOSE_TASKS.map((code, index) => ({
    code,
    evidence: `Verified reference ${index + 1}`,
    attested_by: `00000000-0000-4000-8000-${String(index + 20).padStart(12, "0")}`,
    attested_at: "2026-01-31T12:00:00Z",
  })),
};
const workspace = {
  current_snapshot: {
    period_id: periodId,
    starts_on: "2026-01-01",
    ends_on: "2026-01-31",
    is_open: true,
    year_closed: false,
    pending_journals: 0,
    posted_journals: 10,
    invalid_posted_journals: 0,
    misdated_posted_journals: 0,
    earlier_open_periods: 0,
    pending_fx_runs: 0,
    automated_checks_pass: true,
  },
  cases: [caseData],
};

describe("period-close readiness workspace", () => {
  beforeEach(() => {
    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_treasury_workspace")
        return Promise.resolve({ periods: [{ id: periodId, code: "2026-01", is_open: true }] });
      if (name === "bmk_period_close_workspace") return Promise.resolve(workspace);
      if (name === "bmk_review_period_close")
        return Promise.resolve({ status: "REVIEWED", period_locked: false });
      return Promise.resolve(null);
    });
  });

  it("does not call any migration RPC until deployment explicitly enables 0049", () => {
    render(<PeriodCloseWorkspace scope={scope} token="token" arabic={false} enabled={false} />);
    expect(
      screen.getByText(/Unavailable until deployment confirms managed migration 0049/i),
    ).toBeInTheDocument();
    expect(callRpcMock).not.toHaveBeenCalled();
  });

  it("fails closed when the server does not confirm a reviewed close case", async () => {
    render(<PeriodCloseWorkspace scope={scope} token="token" arabic={false} enabled />);
    expect(await screen.findByText("CLOSE-0001")).toBeInTheDocument();

    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_treasury_workspace")
        return Promise.resolve({ periods: [{ id: periodId, code: "2026-01", is_open: true }] });
      if (name === "bmk_period_close_workspace") return Promise.resolve(workspace);
      if (name === "bmk_review_period_close")
        return Promise.resolve({ status: "OPEN", period_locked: false });
      return Promise.resolve(null);
    });

    fireEvent.click(screen.getByRole("button", { name: "Independent readiness review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The server did not confirm that the readiness review was recorded.",
    );
    expect(screen.queryByText(/Independent readiness review recorded/)).not.toBeInTheDocument();
  });

  it("fails closed when the server returns readiness for another period", async () => {
    const otherPeriodId = "00000000-0000-4000-8000-000000000099";
    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_treasury_workspace")
        return Promise.resolve({ periods: [{ id: periodId, code: "2026-01", is_open: true }] });
      if (name === "bmk_period_close_workspace")
        return Promise.resolve({
          ...workspace,
          current_snapshot: { ...workspace.current_snapshot, period_id: otherPeriodId },
        });
      return Promise.resolve(null);
    });

    render(<PeriodCloseWorkspace scope={scope} token="token" arabic enabled />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "أعاد الخادم جاهزية إقفال لفترة مالية مختلفة.",
    );
    expect(screen.queryByText("CLOSE-0001")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "مراجعة جاهزية مستقلة" }),
    ).not.toBeInTheDocument();
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_period_close_workspace",
      { t: scope.tenant_id, c: scope.company_id, p_period: periodId },
      "token",
      expect.any(AbortSignal),
    );
  });

  it("uses scoped readiness data and records review without claiming a period lock", async () => {
    render(<PeriodCloseWorkspace scope={scope} token="token" arabic={false} enabled />);
    expect(await screen.findByText("CLOSE-0001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Independent readiness review" })).toBeEnabled();
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_period_close_workspace",
        { t: scope.tenant_id, c: scope.company_id, p_period: periodId },
        "token",
        expect.any(AbortSignal),
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Independent readiness review" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_review_period_close",
        { t: scope.tenant_id, c: scope.company_id, p_case: caseId },
        "token",
      ),
    );
    expect(await screen.findByText(/The period remains open/)).toBeInTheDocument();
  });
});
