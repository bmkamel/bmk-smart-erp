import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("loads only the selected company chart and blocks legacy manual creation", async () => {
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
    expect(await screen.findByText(/Manual code entry is disabled/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add account" })).not.toBeInTheDocument();
    expect(callRpcMock).toHaveBeenCalledTimes(1);
  });

  it("switches account names with the interface language without reloading", async () => {
    callRpcMock.mockResolvedValue({
      accounts: [
        {
          id: "33333333-aaaa-4333-8333-333333333333",
          parent_id: null,
          code: "100000000",
          name: "Assets",
          name_ar: "الأصول",
          name_en: "Assets",
          active: true,
          depth: 1,
          category: "ASSET",
          normal_side: "D",
          has_children: true,
          postable: false,
        },
      ],
    });
    const props = { tenantId, companyId, token: "token" };
    const { rerender } = render(<ChartOfAccountsWorkspace {...props} arabic={false} />);
    expect(await screen.findByRole("cell", { name: /100000000.*Assets/ })).toBeInTheDocument();
    rerender(<ChartOfAccountsWorkspace {...props} arabic />);
    expect(screen.getByRole("cell", { name: /100000000.*الأصول/ })).toBeInTheDocument();
    expect(callRpcMock).toHaveBeenCalledTimes(1);
  });

  it("previews parent rows before children without calling the legacy mutation RPC", async () => {
    render(
      <ChartOfAccountsWorkspace tenantId={tenantId} companyId={companyId} token="token" arabic />,
    );
    await screen.findByRole("heading", { name: "دليل حسابات الشركة" });
    const csvText =
      "code,name,parent_code,category,active\n1000,Assets,,ASSET,false\n1110,Cash,1100,ASSET,true\n1100,Current assets,1000,ASSET,false\n";
    const csv = new File([csvText], "accounts.csv", { type: "text/csv" });
    Object.defineProperty(csv, "text", { value: async () => csvText });
    fireEvent.change(screen.getByLabelText(/معاينة قالب CSV/), { target: { files: [csv] } });
    expect(await screen.findByText("1000 · — · ASSET · Assets")).toBeInTheDocument();
    expect(await screen.findByText("1110 · 1100 · ASSET · Cash")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "استيراد 3 حسابًا" })).not.toBeInTheDocument();
    expect(callRpcMock).toHaveBeenCalledTimes(1);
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

    expect(await screen.findByRole("cell", { name: /B-1000.*Tenant B Cash/ })).toBeInTheDocument();
    await act(async () => {
      resolveOldCompany({
        accounts: [
          account("66666666-aaaa-4666-8666-666666666666", "A-1000", "Tenant A Private Cash"),
        ],
      });
      await oldResponse;
    });
    await waitFor(() =>
      expect(screen.queryByText(/Tenant A Private Cash/)).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("cell", { name: /B-1000.*Tenant B Cash/ })).toBeInTheDocument();
  });
});

it("uses only the scoped approved management RPC and refreshes the company chart", async () => {
  const parent = {
    id: "33333333-aaaa-4333-8333-333333333333",
    parent_id: null,
    code: "110101000",
    name: "Cash group",
    active: true,
    depth: 4,
    category: "ASSET",
    normal_side: "D",
    has_children: true,
    postable: false,
  };
  callRpcMock.mockReset();
  callRpcMock.mockImplementation((name: string) => {
    if (name === "bmk_chart_workspace")
      return Promise.resolve({ accounts: [parent], management_enabled: true });
    return Promise.resolve({ code: "110101002" });
  });
  render(
    <ChartOfAccountsWorkspace
      tenantId={tenantId}
      companyId={companyId}
      token="token"
      arabic={false}
    />,
  );
  await screen.findByRole("option", { name: /Cash group/ });
  fireEvent.change(screen.getByLabelText("Parent group"), { target: { value: parent.id } });
  fireEvent.change(screen.getByLabelText("Arabic name"), { target: { value: "نقدية" } });
  fireEvent.change(screen.getByLabelText("English name"), { target: { value: "Cash two" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply operation" }));
  expect(await screen.findByText("Created account: 110101002")).toBeInTheDocument();
  expect(callRpcMock).toHaveBeenNthCalledWith(
    2,
    "bmk_uecoa_manage",
    {
      t: tenantId,
      c: companyId,
      operation: "create",
      payload: { parent_id: parent.id, name_ar: "نقدية", name_en: "Cash two", postable: true },
    },
    "token",
  );
  expect(callRpcMock).toHaveBeenCalledTimes(3);
});
