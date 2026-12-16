import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InventoryTransferWorkspace } from "@/components/erp/InventoryTransferWorkspace";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = { tenant_id: "tenant", company_id: "company", branch_id: "branch" };
const base = {
  can_manage: true,
  can_approve: true,
  can_post: true,
  actor_id: "reviewer",
  items: [{ id: "item", sku: "SKU", name: "Widget", tracked: true }],
  warehouses: [
    { id: "from", code: "A", name: "Main" },
    { id: "to", code: "B", name: "Overflow" },
  ],
  transfers: [],
};

describe("inventory transfer workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_stock_transfers_workspace"
        ? Promise.resolve(base)
        : Promise.resolve("journal-id"),
    );
  });

  it("creates an exact-decimal transfer with company scope and an idempotency key", async () => {
    render(<InventoryTransferWorkspace scope={scope} token="token" arabic={false} />);
    fireEvent.change(await screen.findByLabelText("Quantity"), { target: { value: "0.0001" } });
    fireEvent.change(screen.getByLabelText("Transfer number"), { target: { value: "TR-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save transfer draft" }));
    await screen.findByText("Transfer saved as a draft.");
    const [, args, token] = callRpcMock.mock.calls.find(
      ([name]) => name === "bmk_create_stock_transfer",
    )!;
    expect(args).toMatchObject({
      t: "tenant",
      c: "company",
      b: "branch",
      p_item_id: "item",
      p_from_warehouse_id: "from",
      p_to_warehouse_id: "to",
      p_quantity: "0.0001",
      p_number: "TR-1",
    });
    expect(args.p_request_key).toMatch(/^[0-9a-f-]{36}$/i);
    expect(token).toBe("token");
  });

  it("only exposes a poster action for approved transfers", async () => {
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_stock_transfers_workspace"
        ? Promise.resolve({
            ...base,
            transfers: [
              {
                id: "transfer",
                number: "TR-1",
                date: "2026-12-15",
                item_id: "item",
                item_name: "Widget",
                sku: "SKU",
                from_warehouse_id: "from",
                from_warehouse: "Main",
                to_warehouse_id: "to",
                to_warehouse: "Overflow",
                quantity: "1.25",
                reference: null,
                created_by: "maker",
                approved_by: "checker",
                status: "APPROVED",
                value: "5.00",
                journal_id: null,
              },
            ],
          })
        : Promise.resolve("journal-id"),
    );
    render(<InventoryTransferWorkspace scope={scope} token="token" arabic />);
    fireEvent.click(await screen.findByRole("button", { name: "ترحيل" }));
    await screen.findByText("رُحّلت الحركة للمستودعين والأستاذ العام.");
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_post_stock_transfer",
      expect.objectContaining({
        t: "tenant",
        c: "company",
        b: "branch",
        p_transfer_id: "transfer",
      }),
      "token",
    );
  });

  it("hides draft actions when the server denies approval permission", async () => {
    callRpcMock.mockResolvedValue({
      ...base,
      can_manage: false,
      can_approve: false,
      can_post: false,
      transfers: [
        {
          id: "transfer",
          number: "TR-1",
          date: "2026-12-15",
          item_id: "item",
          item_name: "Widget",
          sku: "SKU",
          from_warehouse_id: "from",
          from_warehouse: "Main",
          to_warehouse_id: "to",
          to_warehouse: "Overflow",
          quantity: "1",
          reference: null,
          created_by: "maker",
          approved_by: null,
          status: "DRAFT",
          value: "0",
          journal_id: null,
        },
      ],
    });
    render(<InventoryTransferWorkspace scope={scope} token="token" arabic={false} />);
    await screen.findByText("TR-1");
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save transfer draft" })).not.toBeInTheDocument();
  });
});
