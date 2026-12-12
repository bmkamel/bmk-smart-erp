import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FixedAssetsWorkspace } from "@/components/erp/FixedAssetsWorkspace";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = {
  tenant_id: "11111111-aaaa-4111-8111-111111111111",
  company_id: "22222222-aaaa-4222-8222-222222222222",
  branch_id: "33333333-aaaa-4333-8333-333333333333",
};
const categoryId = "44444444-aaaa-4444-8444-444444444444";
const category = {
  id: categoryId,
  code: "MACH",
  name: "Machinery",
  method: "STRAIGHT_LINE",
  useful_life_months: 120,
  asset_account_id: "55555555-aaaa-4555-8555-555555555555",
  accum_depr_account_id: "66666666-aaaa-4666-8666-666666666666",
  depr_expense_account_id: "77777777-aaaa-4777-8777-777777777777",
};
const emptyRegister = { categories: [category], assets: [] };
const chart = {
  accounts: [
    {
      id: category.asset_account_id,
      code: "1500",
      name: "Equipment",
      active: true,
      category: "ASSET",
      normal_side: "D",
      postable: true,
    },
    {
      id: category.accum_depr_account_id,
      code: "1590",
      name: "Accumulated depreciation",
      active: true,
      category: "ASSET",
      normal_side: "C",
      postable: true,
    },
    {
      id: category.depr_expense_account_id,
      code: "6500",
      name: "Depreciation",
      active: true,
      category: "EXPENSE",
      normal_side: "D",
      postable: true,
    },
  ],
};

describe("fixed asset workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_assets_workspace") return Promise.resolve(emptyRegister);
      if (name === "bmk_chart_workspace") return Promise.resolve(chart);
      return Promise.resolve("88888888-aaaa-4888-8888-888888888888");
    });
  });

  it("loads the register through scoped company RPCs and keeps the acquisition boundary explicit", async () => {
    render(<FixedAssetsWorkspace scope={scope} token="session-token" arabic={false} />);
    expect(await screen.findByRole("heading", { name: "Fixed assets" })).toBeInTheDocument();
    expect(screen.getByText(/does not post an acquisition journal/i)).toBeInTheDocument();
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_assets_workspace",
        expect.objectContaining({ t: scope.tenant_id, c: scope.company_id }),
        "session-token",
        expect.any(AbortSignal),
      ),
    );
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_chart_workspace",
      expect.objectContaining({ t: scope.tenant_id, c: scope.company_id }),
      "session-token",
      expect.any(AbortSignal),
    );
  });

  it("registers an asset with the existing server RPC and exact amount text", async () => {
    render(<FixedAssetsWorkspace scope={scope} token="session-token" arabic />);
    await screen.findByRole("heading", { name: "الأصول الثابتة" });
    fireEvent.change(screen.getByLabelText("فئة الأصل"), { target: { value: categoryId } });
    fireEvent.change(screen.getByLabelText("رمز الأصل"), { target: { value: "FA-9" } });
    fireEvent.change(screen.getByLabelText("الاسم (العربية)"), { target: { value: "معدة" } });
    fireEvent.change(screen.getByLabelText("تكلفة الاقتناء"), {
      target: { value: "9007199254740993.125" },
    });
    fireEvent.click(screen.getByRole("button", { name: "تسجيل الأصل" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_save_asset",
        expect.objectContaining({
          t: scope.tenant_id,
          c: scope.company_id,
          p_category_id: categoryId,
          p_cost: "9007199254740993.125",
          p_name_ar: "معدة",
        }),
        "session-token",
      ),
    );
    expect(await screen.findByText("تم تسجيل الأصل دون إنشاء قيد اقتناء.")).toBeInTheDocument();
  });

  it("fails closed when a category account map is not postable in the selected company", async () => {
    callRpcMock.mockImplementation((name: string) =>
      Promise.resolve(
        name === "bmk_assets_workspace"
          ? emptyRegister
          : { accounts: [{ ...chart.accounts[0], normal_side: "C" }] },
      ),
    );
    render(<FixedAssetsWorkspace scope={scope} token="session-token" arabic={false} />);
    await screen.findByRole("heading", { name: "Fixed assets" });
    expect(
      screen.getByText(/No asset category has a valid company-scoped posting account map/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Register asset" })).not.toBeInTheDocument();
  });
});
