import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GovernedPostingWorkspace } from "@/components/erp/GovernedPostingWorkspace";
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
const workspace = {
  permissions: { request: true, check: true, post: false },
  periods: [
    {
      id: "66666666-6666-4666-8666-666666666666",
      code: "2026-01",
      starts_on: "2026-01-01",
      ends_on: "2026-01-31",
    },
  ],
  accounts: [
    { id: "77777777-7777-4777-8777-777777777777", code: "6100", name: "Depreciation" },
    { id: "88888888-8888-4888-8888-888888888888", code: "1510", name: "Accumulated" },
  ],
  requests: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      kind: "depreciation",
      period_id: "66666666-6666-4666-8666-666666666666",
      posting_date: "2026-01-31",
      description: "Jan depreciation",
      lines: [{ account_id: "77777777-7777-4777-8777-777777777777", debit: 100, credit: 0 }],
      status: "SUBMITTED",
      requested_at: "2026-01-31T10:00:00Z",
      journal_id: null,
      rejection_reason: null,
      total: "100",
      can_approve: true,
      can_reject: true,
      can_cancel: false,
      can_post: false,
    },
  ],
};
describe("governed posting workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockResolvedValue(workspace);
  });
  it("honors server can_* flags and requires reason to reject", async () => {
    render(<GovernedPostingWorkspace scope={scope} token="t" arabic={false} />);
    expect(await screen.findByText(/Jan depreciation/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Post journal" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Reason for rejection or cancellation"), {
      target: { value: "Wrong account" },
    });
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_governed_posting_workspace",
      expect.objectContaining({ t: scope.tenant_id, c: scope.company_id }),
      "t",
      expect.anything(),
    );
  });
  it("shows direct save-and-post behavior for small companies", async () => {
    callRpcMock.mockResolvedValue({ ...workspace, posting_policy: "direct", requests: [] });
    render(<GovernedPostingWorkspace scope={scope} token="t" arabic={false} />);
    expect(
      await screen.findByText(/direct posting: saving posts automatically/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save and post" })).toBeInTheDocument();
  });
  it("defaults to the kind of the host workspace", async () => {
    callRpcMock.mockResolvedValue({ ...workspace, requests: [] });
    render(
      <GovernedPostingWorkspace
        scope={scope}
        token="t"
        arabic={false}
        defaultKind="depreciation"
      />,
    );
    expect(await screen.findByLabelText("Kind")).toHaveValue("depreciation");
  });
  it("keeps automatic generation honestly gated until 0075 is live", async () => {
    callRpcMock.mockResolvedValue({ ...workspace, requests: [] });
    render(
      <GovernedPostingWorkspace
        scope={scope}
        token="t"
        arabic={false}
        defaultKind="depreciation"
      />,
    );
    expect(await screen.findByText(/migration 0075 is applied/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Generate depreciation/i }),
    ).not.toBeInTheDocument();
  });
  it("shows Arabic kind labels and empty state", async () => {
    callRpcMock.mockResolvedValue({ ...workspace, requests: [] });
    render(<GovernedPostingWorkspace scope={scope} token="t" arabic />);
    expect(await screen.findByText("لا توجد طلبات ترحيل محكوم بعد.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "إهلاك" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /حذف السطر/ })[0]).toBeDisabled();
  });
});
