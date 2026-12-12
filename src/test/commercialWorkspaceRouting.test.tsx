import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ModuleWorkspace } from "@/components/erp/ModuleWorkspace";
import { AREAS } from "@/lib/bmk/areas";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = { tenant_id: "tenant", company_id: "company", branch_id: "branch" };
const procurement = {
  purchase_orders: [],
  suppliers: [{ id: "supplier-1", code: "SUP-1", name: "Supplier One" }],
  items: [],
  warehouses: [],
  accounts: [],
};
const sales = {
  sales_orders: [],
  customers: [{ id: "customer-1", code: "C1", name: "Customer One" }],
  items: [],
  warehouses: [],
};

describe("commercial workspace routing", () => {
  beforeEach(() =>
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_procurement_workspace"
        ? Promise.resolve(procurement)
        : name === "bmk_sales_workspace"
          ? Promise.resolve(sales)
          : Promise.resolve([]),
    ),
  );

  it("routes procurement to its scoped purchase order workflow", async () => {
    render(
      <ModuleWorkspace
        area={AREAS.find((area) => area.id === "procurement")!}
        scope={scope}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );
    await screen.findByLabelText("Supplier");
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_procurement_workspace",
      expect.objectContaining({ t: "tenant", c: "company", b: "branch" }),
      "token",
      expect.any(AbortSignal),
    );
    expect(callRpcMock.mock.calls.map(([name]) => name)).toEqual(["bmk_procurement_workspace"]);
  });

  it("routes sales to its scoped order and delivery workflow", async () => {
    render(
      <ModuleWorkspace
        area={AREAS.find((area) => area.id === "sales")!}
        scope={scope}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );
    await screen.findByLabelText("Customer");
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_sales_workspace",
      expect.objectContaining({ t: "tenant", c: "company", b: "branch" }),
      "token",
      expect.any(AbortSignal),
    );
    expect(callRpcMock.mock.calls.map(([name]) => name)).toEqual(["bmk_sales_workspace"]);
  });
});
