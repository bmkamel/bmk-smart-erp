import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InventoryWorkspace } from "@/components/erp/InventoryWorkspace";
import { inventoryMovementArgs } from "@/lib/bmk/inventoryWorkspace";
import { ModuleWorkspace } from "@/components/erp/ModuleWorkspace";
import { AREAS } from "@/lib/bmk/areas";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = { tenant_id: "tenant", company_id: "company", branch_id: "branch" };
const data = {
  can_manage: true,
  can_post: true,
  warehouses: [{ id: "warehouse-1", code: "WH1", name: "Main" }],
  uoms: [{ id: "unit-1", code: "EA", name: "Each" }],
  accounts: [{ id: "account-1", code: "INV-OFF", name: "Inventory Offset" }],
  items: [
    {
      id: "item-1",
      sku: "SKU-1",
      name: "Widget",
      item_type: "GOODS",
      tracked: true,
      uom_id: "unit-1",
    },
  ],
  stock: [
    {
      item_id: "item-1",
      warehouse_id: "warehouse-1",
      on_hand: "2.5",
      avg_cost: "4.20",
      value: "10.5",
    },
  ],
  movements: [],
  periods: [{ id: "period-1", code: "2026-12", is_open: true }],
};

describe("inventory movement validation", () => {
  const catalog = {
    items: [
      { id: "item-1", tracked: true },
      { id: "service-1", tracked: false },
    ],
    warehouses: [{ id: "warehouse-1" }],
    accounts: [{ id: "account-1" }],
  };

  it("preserves exact receipt quantity and unit cost strings", () => {
    expect(
      inventoryMovementArgs(
        {
          item_id: "item-1",
          warehouse_id: "warehouse-1",
          date: "2026-12-12",
          kind: "RECEIPT",
          quantity: "0.000125",
          unit_cost: "9007199254740993.12345",
          offset_account_id: "account-1",
          number: "  GR-100  ",
          reference: " invoice-1 ",
        },
        catalog,
      ),
    ).toEqual({
      p_item_id: "item-1",
      p_warehouse_id: "warehouse-1",
      p_date: "2026-12-12",
      p_type: "RECEIPT",
      p_quantity: "0.000125",
      p_unit_cost: "9007199254740993.12345",
      p_offset_account_id: "account-1",
      p_number: "GR-100",
      p_reference: "invoice-1",
    });
  });

  it("sends no client-calculated cost for an issue", () => {
    expect(
      inventoryMovementArgs(
        {
          item_id: "item-1",
          warehouse_id: "warehouse-1",
          date: "2026-12-12",
          kind: "ISSUE",
          quantity: "1.250",
          unit_cost: "not-used",
          offset_account_id: "account-1",
          number: "GI-1",
          reference: "",
        },
        catalog,
      ),
    ).toMatchObject({ p_quantity: "1.250", p_unit_cost: "0", p_type: "ISSUE", p_reference: null });
  });

  it("rejects invalid dates, quantities, untracked items and foreign catalog ids", () => {
    const draft = {
      item_id: "item-1",
      warehouse_id: "warehouse-1",
      date: "2026-12-12",
      kind: "RECEIPT" as const,
      quantity: "1",
      unit_cost: "1",
      offset_account_id: "account-1",
      number: "GR-1",
      reference: "",
    };
    expect(() => inventoryMovementArgs({ ...draft, date: "2026-02-30" }, catalog)).toThrow(/date/i);
    expect(() => inventoryMovementArgs({ ...draft, quantity: "0" }, catalog)).toThrow(/positive/i);
    expect(() => inventoryMovementArgs({ ...draft, item_id: "service-1" }, catalog)).toThrow(
      /tracked/i,
    );
    expect(() => inventoryMovementArgs({ ...draft, warehouse_id: "other" }, catalog)).toThrow(
      /warehouse/i,
    );
    expect(() => inventoryMovementArgs({ ...draft, offset_account_id: "other" }, catalog)).toThrow(
      /account/i,
    );
  });
});

describe("typed inventory workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_inventory_workspace" ? Promise.resolve(data) : Promise.resolve("journal-1"),
    );
  });

  it("creates a scoped receipt with exact financial strings", async () => {
    render(<InventoryWorkspace scope={scope} token="token" arabic={false} />);
    await screen.findByLabelText("Movement number");
    fireEvent.change(screen.getByLabelText("Movement number"), { target: { value: "GR-100" } });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "0.000125" } });
    fireEvent.change(screen.getByLabelText("Unit cost"), {
      target: { value: "9007199254740993.12345" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await screen.findByText("Movement saved as a draft.");
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_create_stock_movement",
      expect.objectContaining({
        t: "tenant",
        c: "company",
        b: "branch",
        p_item_id: "item-1",
        p_quantity: "0.000125",
        p_unit_cost: "9007199254740993.12345",
      }),
      "token",
    );
  });

  it("posts only draft movements when the server grants posting access", async () => {
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_inventory_workspace"
        ? Promise.resolve({
            ...data,
            movements: [
              {
                id: "movement-1",
                number: "GI-1",
                date: "2026-12-12",
                item_id: "item-1",
                warehouse_id: "warehouse-1",
                type: "ISSUE",
                quantity: "1",
                unit_cost: "4.2",
                value: "4.2",
                status: "DRAFT",
                journal_id: null,
              },
            ],
          })
        : Promise.resolve("journal-1"),
    );
    render(<InventoryWorkspace scope={scope} token="token" arabic={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    await screen.findByText("Movement posted to stock and the general ledger.");
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_post_stock_movement",
      expect.objectContaining({ t: "tenant", c: "company", b: "branch", p_id: "movement-1" }),
      "token",
    );
  });

  it("keeps creation and posting controls closed when server permissions deny them", async () => {
    callRpcMock.mockResolvedValue({
      ...data,
      can_manage: false,
      can_post: false,
      movements: [
        {
          id: "movement-1",
          number: "GI-1",
          date: "2026-12-12",
          item_id: "item-1",
          warehouse_id: "warehouse-1",
          type: "ISSUE",
          quantity: "1",
          unit_cost: "4.2",
          value: "4.2",
          status: "DRAFT",
          journal_id: null,
        },
      ],
    });
    render(<InventoryWorkspace scope={scope} token="token" arabic={false} />);
    await screen.findByText("Movement register");
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Post" })).not.toBeInTheDocument();
  });

  it("clears prior-company draft data and ignores a late create response after a scope switch", async () => {
    let resolveCreate!: (value: unknown) => void;
    const pendingCreate = new Promise((resolve) => {
      resolveCreate = resolve;
    });
    const companyB = {
      ...data,
      warehouses: [{ id: "warehouse-b", code: "WH-B", name: "Company B warehouse" }],
      accounts: [{ id: "account-b", code: "INV-B", name: "Company B offset" }],
      items: [
        {
          ...data.items[0]!,
          id: "item-b",
          sku: "SKU-B",
          name: "Company B item",
        },
      ],
    };
    const companyAScope = { ...scope, company_id: "company-a" };
    callRpcMock.mockImplementation((name: string, args: { c?: string }) => {
      if (name === "bmk_inventory_workspace")
        return Promise.resolve(args.c === "company-a" ? data : companyB);
      if (name === "bmk_create_stock_movement") return pendingCreate;
      return Promise.resolve("journal-1");
    });

    const { rerender } = render(
      <InventoryWorkspace scope={companyAScope} token="token" arabic={false} />,
    );
    await screen.findByLabelText("Movement number");
    fireEvent.change(screen.getByLabelText("Movement number"), { target: { value: "A-GR-1" } });
    fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Unit cost"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Reference"), {
      target: { value: "Company A invoice" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_create_stock_movement",
        expect.objectContaining({ c: "company-a", p_number: "A-GR-1" }),
        "token",
      ),
    );

    rerender(
      <InventoryWorkspace
        scope={{ ...scope, company_id: "company-b" }}
        token="token"
        arabic={false}
      />,
    );
    await waitFor(() =>
      expect((screen.getByLabelText("Warehouse") as HTMLSelectElement).value).toBe("warehouse-b"),
    );
    expect((screen.getByLabelText("Movement number") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Quantity") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Unit cost") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Reference") as HTMLInputElement).value).toBe("");

    await act(async () => resolveCreate("movement-a"));
    expect(screen.queryByText("Movement saved as a draft.")).toBeNull();
    expect((screen.getByLabelText("Tracked item") as HTMLSelectElement).value).toBe("item-b");
  });

  it("does not show a prior-company posting result after the active scope changes", async () => {
    let resolvePost!: (value: unknown) => void;
    const pendingPost = new Promise((resolve) => {
      resolvePost = resolve;
    });
    const companyAScope = { ...scope, company_id: "company-a" };
    const companyB = {
      ...data,
      warehouses: [{ id: "warehouse-b", code: "WH-B", name: "Company B warehouse" }],
      accounts: [{ id: "account-b", code: "INV-B", name: "Company B offset" }],
      items: [
        {
          ...data.items[0]!,
          id: "item-b",
          sku: "SKU-B",
          name: "Company B item",
        },
      ],
    };
    const companyAMovement = {
      id: "movement-a",
      number: "A-GI-1",
      date: "2026-12-12",
      item_id: "item-1",
      warehouse_id: "warehouse-1",
      type: "ISSUE",
      quantity: "1",
      unit_cost: "4.2",
      value: "4.2",
      status: "DRAFT",
      journal_id: null,
    };
    callRpcMock.mockImplementation((name: string, args: { c?: string }) => {
      if (name === "bmk_inventory_workspace")
        return Promise.resolve(
          args.c === "company-a" ? { ...data, movements: [companyAMovement] } : companyB,
        );
      if (name === "bmk_post_stock_movement") return pendingPost;
      return Promise.resolve("journal-a");
    });

    const { rerender } = render(
      <InventoryWorkspace scope={companyAScope} token="token" arabic={false} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Post" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_post_stock_movement",
        expect.objectContaining({ c: "company-a", p_id: "movement-a" }),
        "token",
      ),
    );

    rerender(
      <InventoryWorkspace
        scope={{ ...scope, company_id: "company-b" }}
        token="token"
        arabic={false}
      />,
    );
    await waitFor(() =>
      expect((screen.getByLabelText("Warehouse") as HTMLSelectElement).value).toBe("warehouse-b"),
    );
    await act(async () => resolvePost("journal-a"));
    expect(screen.queryByText("Movement posted to stock and the general ledger.")).toBeNull();
  });
});

describe("inventory route", () => {
  it("opens the typed workflow and makes one scoped workspace request", async () => {
    callRpcMock.mockReset();
    callRpcMock.mockResolvedValue(data);
    render(
      <ModuleWorkspace
        area={AREAS.find((area) => area.id === "inventory")!}
        scope={scope}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );
    await screen.findByLabelText("Movement number");
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_inventory_workspace",
      expect.objectContaining({ t: "tenant", c: "company", b: "branch" }),
      "token",
      expect.any(AbortSignal),
    );
    // Migration 0062 is applied live, so its client flag is enabled and the
    // stock-transfers workspace loads alongside the movement register.
    expect(callRpcMock.mock.calls.map(([name]) => name)).toEqual([
      "bmk_inventory_workspace",
      "bmk_stock_transfers_workspace",
    ]);
  });
});
