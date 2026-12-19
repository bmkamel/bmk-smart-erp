import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RecurringJournalWorkspace } from "@/components/erp/RecurringJournalWorkspace";
import { ModuleWorkspace } from "@/components/erp/ModuleWorkspace";
import { AREAS } from "@/lib/bmk/areas";
import { recurringTemplateArgs } from "@/lib/bmk/recurringJournal";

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
const template = {
  recurring: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      code: "RENT",
      name: "Office rent",
      frequency: "MONTHLY",
      next_run: "2026-12-31",
      active: true,
      lines: 2,
      runs: 0,
    },
  ],
  accounts: [
    { id: "55555555-5555-4555-8555-555555555555", code: "6100", name: "Rent expense" },
    { id: "66666666-6666-4666-8666-666666666666", code: "2100", name: "Accrued rent" },
  ],
};
describe("recurring journal workspace", () => {
  beforeEach(() => callRpcMock.mockReset());

  it("validates and preserves high precision balanced template amounts", () => {
    expect(
      recurringTemplateArgs({
        code: " RENT ",
        name: " Office rent ",
        description: " monthly ",
        frequency: "MONTHLY",
        nextRun: "2026-12-31",
        accountIds: new Set([template.accounts[0]!.id, template.accounts[1]!.id]),
        lines: [
          { account_id: template.accounts[0]!.id, debit: "9007199254740993.01", credit: "" },
          { account_id: template.accounts[1]!.id, debit: "", credit: "9007199254740993.01" },
        ],
      }),
    ).toMatchObject({
      p_code: "RENT",
      p_name: "Office rent",
      p_desc: "monthly",
      p_template: [
        { account_id: template.accounts[0]!.id, debit: "9007199254740993.01", credit: "0" },
        { account_id: template.accounts[1]!.id, debit: "0", credit: "9007199254740993.01" },
      ],
    });
  });

  it("rejects unbalanced, incomplete, and non-leaf account lines", () => {
    const common = {
      code: "T1",
      name: "Template",
      description: "",
      frequency: "MONTHLY",
      nextRun: "2026-12-31",
      accountIds: new Set([template.accounts[0]!.id, template.accounts[1]!.id]),
    };
    expect(() =>
      recurringTemplateArgs({
        ...common,
        lines: [
          { account_id: template.accounts[0]!.id, debit: "1", credit: "0" },
          { account_id: template.accounts[1]!.id, debit: "0", credit: "0.99" },
        ],
      }),
    ).toThrow("must balance");
    expect(() =>
      recurringTemplateArgs({
        ...common,
        lines: [
          { account_id: template.accounts[0]!.id, debit: "1", credit: "1" },
          { account_id: template.accounts[1]!.id, debit: "0", credit: "1" },
        ],
      }),
    ).toThrow("either a debit or a credit");
    expect(() =>
      recurringTemplateArgs({
        ...common,
        lines: [
          { account_id: "77777777-7777-4777-8777-777777777777", debit: "1", credit: "0" },
          { account_id: template.accounts[1]!.id, debit: "0", credit: "1" },
        ],
      }),
    ).toThrow("leaf account");
  });

  it("makes no workspace or write RPC call until migration 0034 is verified", () => {
    render(<RecurringJournalWorkspace scope={scope} token="token" arabic enabled={false} />);
    expect(screen.getByRole("heading", { name: "قوالب القيود المتكررة" })).toBeInTheDocument();
    expect(screen.getByText(/مساحة العمل معطلة حتى تأكيد نشر الترحيل 0034/)).toBeInTheDocument();
    expect(callRpcMock).not.toHaveBeenCalled();
  });

  it("routes the recurring area to the typed workspace now that 0034 is live", async () => {
    const area = AREAS.find((item) => item.id === "recurring");
    expect(area).toBeDefined();
    callRpcMock.mockResolvedValue(template);
    render(
      <ModuleWorkspace
        area={area!}
        scope={scope}
        token="token"
        arabic={false}
        onNavigate={() => {}}
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Recurring journal templates" }),
    ).toBeInTheDocument();
    // 0034 templates plus the governed-posting workspace (0072), both live.
    expect(callRpcMock.mock.calls.map(([name]) => name)).toEqual([
      "bmk_recurring_workspace",
      "bmk_governed_posting_workspace",
    ]);
  });

  it("saves a scoped, balanced template through the server and keeps posting unavailable", async () => {
    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_recurring_workspace") return Promise.resolve(template);
      if (name === "bmk_save_recurring")
        return Promise.resolve("88888888-8888-4888-8888-888888888888");
      return Promise.resolve(undefined);
    });
    render(<RecurringJournalWorkspace scope={scope} token="token" arabic={false} enabled />);
    await screen.findByRole("heading", { name: "Create a template" });
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "NEW-RENT" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "New rent" } });
    fireEvent.change(screen.getByLabelText("Next run date"), { target: { value: "2027-01-31" } });
    const accounts = screen.getAllByLabelText("Leaf account");
    fireEvent.change(accounts[0]!, { target: { value: template.accounts[0]!.id } });
    fireEvent.change(accounts[1]!, { target: { value: template.accounts[1]!.id } });
    const debits = screen.getAllByLabelText("Debit");
    const credits = screen.getAllByLabelText("Credit");
    fireEvent.change(debits[0]!, { target: { value: "9007199254740993.01" } });
    fireEvent.change(credits[1]!, { target: { value: "9007199254740993.01" } });
    fireEvent.click(screen.getByRole("button", { name: "Save template" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_save_recurring",
        {
          t: scope.tenant_id,
          c: scope.company_id,
          p_id: null,
          p_code: "NEW-RENT",
          p_name: "New rent",
          p_desc: null,
          p_frequency: "MONTHLY",
          p_next_run: "2027-01-31",
          p_template: [
            { account_id: template.accounts[0]!.id, debit: "9007199254740993.01", credit: "0" },
            { account_id: template.accounts[1]!.id, debit: "0", credit: "9007199254740993.01" },
          ],
          p_active: true,
        },
        "token",
      ),
    );
    expect(await screen.findByRole("note")).toHaveTextContent(
      "approval and maker-checker controls",
    );
    expect(callRpcMock).not.toHaveBeenCalledWith(
      "bmk_run_recurring",
      expect.anything(),
      expect.anything(),
    );
  });
});
