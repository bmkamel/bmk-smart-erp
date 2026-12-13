import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChartOfAccountsWorkspace } from "@/components/erp/ChartOfAccountsWorkspace";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const tenantId = "11111111-aaaa-4111-8111-111111111111";
const companyId = "22222222-aaaa-4222-8222-222222222222";

describe("company chart workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_chart_workspace") return Promise.resolve({ accounts: [] });
      return Promise.resolve("33333333-aaaa-4333-8333-333333333333");
    });
  });

  it("loads only the selected company chart and saves a new company account through the authorized RPC", async () => {
    render(
      <ChartOfAccountsWorkspace
        tenantId={tenantId}
        companyId={companyId}
        token="token"
        arabic={false}
      />,
    );
    expect(
      await screen.findByRole("heading", { name: "Company chart of accounts" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_chart_workspace",
        { t: tenantId, c: companyId },
        "token",
        expect.any(AbortSignal),
      ),
    );
    fireEvent.change(screen.getByLabelText("Account code"), { target: { value: "1110" } });
    fireEvent.change(screen.getByLabelText("Account name"), { target: { value: "Cash" } });
    fireEvent.click(screen.getByRole("button", { name: "Add account" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_save_account",
        {
          t: tenantId,
          c: companyId,
          p_id: null,
          p_code: "1110",
          p_name: "Cash",
          p_parent_id: null,
          p_category: "ASSET",
          p_active: true,
        },
        "token",
      ),
    );
    expect(
      await screen.findByText("Account saved. The server controls parent posting status."),
    ).toBeInTheDocument();
  });

  it("previews and imports parent rows before dependent children", async () => {
    render(
      <ChartOfAccountsWorkspace tenantId={tenantId} companyId={companyId} token="token" arabic />,
    );
    await screen.findByRole("heading", { name: "دليل حسابات الشركة" });
    const csvText =
      "code,name,parent_code,category,active\n1000,Assets,,ASSET,false\n1110,Cash,1100,ASSET,true\n1100,Current assets,1000,ASSET,false\n";
    const csv = new File([csvText], "accounts.csv", { type: "text/csv" });
    Object.defineProperty(csv, "text", { value: async () => csvText });
    fireEvent.change(screen.getByLabelText(/استيراد قالب CSV/), { target: { files: [csv] } });
    expect(await screen.findByText("1000 · — · ASSET · Assets")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "استيراد 3 حسابًا" }));
    await waitFor(() => expect(callRpcMock).toHaveBeenCalledTimes(5));
    const saves = callRpcMock.mock.calls.filter(([name]) => name === "bmk_save_account");
    expect(saves.map(([, args]) => (args as { p_code: string }).p_code)).toEqual([
      "1000",
      "1100",
      "1110",
    ]);
    expect(await screen.findByText("تم استيراد 3 حسابًا.")).toBeInTheDocument();
  });

  it("hides prior company accounts and ignores a late response after switching companies", async () => {
    const otherCompanyId = "44444444-aaaa-4444-8444-444444444444";
    let resolveOldCompany!: (value: unknown) => void;
    const oldResponse = new Promise<unknown>((resolve) => {
      resolveOldCompany = resolve;
    });
    const account = (id: string, code: string, name: string) => ({
      id,
      parent_id: null,
      code,
      name,
      active: true,
      depth: 1,
      category: "ASSET",
      normal_side: "D",
      has_children: false,
      postable: true,
    });
    callRpcMock.mockImplementation((name: string, args: { c?: string }) => {
      if (name !== "bmk_chart_workspace") return Promise.resolve(undefined);
      if (args.c === companyId) return oldResponse;
      return Promise.resolve({
        accounts: [account("55555555-aaaa-4555-8555-555555555555", "B-1000", "Tenant B Cash")],
      });
    });
    const view = render(
      <ChartOfAccountsWorkspace
        tenantId={tenantId}
        companyId={companyId}
        token="token-a"
        arabic={false}
      />,
    );
    view.rerender(
      <ChartOfAccountsWorkspace
        tenantId={tenantId}
        companyId={otherCompanyId}
        token="token-b"
        arabic={false}
      />,
    );

    expect(await screen.findByText(/B-1000.*Tenant B Cash/)).toBeInTheDocument();
    resolveOldCompany({
      accounts: [
        account("66666666-aaaa-4666-8666-666666666666", "A-1000", "Tenant A Private Cash"),
      ],
    });
    await waitFor(() =>
      expect(screen.queryByText(/Tenant A Private Cash/)).not.toBeInTheDocument(),
    );
    expect(screen.getByText(/B-1000.*Tenant B Cash/)).toBeInTheDocument();
  });
});
