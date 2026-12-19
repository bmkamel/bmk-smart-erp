import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProcurementWorkspace } from "@/components/erp/ProcurementWorkspace";
import {
  purchaseOrderInputLines,
  receiptInputLines,
  vendorInvoiceInputLines,
} from "@/lib/bmk/procurementWorkspace";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = { tenant_id: "tenant", company_id: "company", branch_id: "branch" };
const emptyWorkspace = {
  purchase_orders: [],
  suppliers: [{ id: "supplier-1", code: "S1", name: "Supplier One" }],
  items: [],
  warehouses: [],
  accounts: [],
};
const draftWorkspace = {
  ...emptyWorkspace,
  purchase_orders: [
    {
      id: "po-1",
      po_number: "PO-1",
      display_code: null,
      supplier_id: "supplier-1",
      order_date: "2026-12-11",
      status: "DRAFT" as const,
      subtotal: "2",
      tax_amount: "0",
      total: "2",
      lines: [
        {
          id: "line-1",
          line_no: 1,
          item_id: null,
          description: "Consulting",
          quantity: "1",
          unit_price: "2",
          received_qty: "0",
          invoiced_qty: "0",
        },
      ],
    },
  ],
};

describe("procurement workflow inputs", () => {
  it("keeps quantities and prices as decimal strings", () => {
    expect(
      purchaseOrderInputLines([
        {
          item_id: null,
          description: "Consulting",
          quantity: "0.125",
          unit_price: "9007199254740993.1234",
          expense_account_id: null,
        },
      ]),
    ).toEqual([
      {
        item_id: null,
        description: "Consulting",
        quantity: "0.125",
        unit_price: "9007199254740993.1234",
        expense_account_id: null,
      },
    ]);
    expect(() =>
      purchaseOrderInputLines([
        {
          item_id: null,
          description: "",
          quantity: "1",
          unit_price: "2",
          expense_account_id: null,
        },
      ]),
    ).toThrow();
    expect(() =>
      purchaseOrderInputLines([
        {
          item_id: null,
          description: "Consulting",
          quantity: "1e2",
          unit_price: "2",
          expense_account_id: null,
        },
      ]),
    ).toThrow();
  });

  it("requires warehouses for tracked receipt lines and skips untouched lines", () => {
    const lines = [
      { id: "line-1", item_id: "item-1" },
      { id: "line-2", item_id: null },
    ];
    expect(() =>
      receiptInputLines(
        lines,
        { "line-1": { quantity: "1", warehouse_id: "" } },
        new Set(["item-1"]),
      ),
    ).toThrow(/warehouse/i);
    expect(
      receiptInputLines(
        lines,
        {
          "line-1": { quantity: "1.25", warehouse_id: "warehouse-1" },
          "line-2": { quantity: "", warehouse_id: "" },
        },
        new Set(["item-1"]),
      ),
    ).toEqual([{ po_line_id: "line-1", quantity: "1.25", warehouse_id: "warehouse-1" }]);
  });

  it("requires both invoice quantity and exact amount for each billed line", () => {
    const lines = [{ id: "line-1", item_id: null }];
    expect(() =>
      vendorInvoiceInputLines(lines, { "line-1": { quantity: "1", amount: "" } }),
    ).toThrow();
    expect(
      vendorInvoiceInputLines(lines, { "line-1": { quantity: "0.125", amount: "2.0001" } }),
    ).toEqual([{ po_line_id: "line-1", quantity: "0.125", amount: "2.0001" }]);
  });
});

describe("typed procurement workspace", () => {
  beforeEach(() =>
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_procurement_workspace"
        ? Promise.resolve(emptyWorkspace)
        : Promise.resolve("po-1"),
    ),
  );

  it("saves a PO draft using exact decimal strings and scoped RPC arguments", async () => {
    render(<ProcurementWorkspace scope={scope} token="token" arabic={false} />);
    await screen.findByLabelText("Supplier");
    fireEvent.change(screen.getByLabelText("Supplier"), { target: { value: "supplier-1" } });
    fireEvent.change(screen.getByLabelText("PO number"), { target: { value: "PO-2026-01" } });
    fireEvent.change(screen.getByLabelText("Description 1"), { target: { value: "Consulting" } });
    fireEvent.change(screen.getByLabelText("Quantity 1"), { target: { value: "0.125" } });
    fireEvent.change(screen.getByLabelText("Unit price 1"), {
      target: { value: "9007199254740993.1234" },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Save draft" }));

    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_save_po",
        expect.objectContaining({
          t: "tenant",
          c: "company",
          b: "branch",
          p_supplier: "supplier-1",
          p_po_number: "PO-2026-01",
          p_lines: [
            {
              item_id: null,
              description: "Consulting",
              quantity: "0.125",
              unit_price: "9007199254740993.1234",
              expense_account_id: null,
            },
          ],
        }),
        "token",
      ),
    );
    await screen.findByText("Saved. The procurement workspace is refreshed.");
  });

  it("offers approval now that migration 0054 is applied live and its flag enabled", async () => {
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_procurement_workspace"
        ? Promise.resolve(draftWorkspace)
        : Promise.resolve(null),
    );
    render(<ProcurementWorkspace scope={scope} token="token" arabic={false} />);
    expect(
      await screen.findByRole("button", { name: "Approve purchase order" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/disabled until deployment confirms migration 0054/i),
    ).not.toBeInTheDocument();
  });

  it("does not retain prior branch suppliers when a late scoped response resolves", async () => {
    let resolveOld!: (value: unknown) => void;
    const oldResponse = new Promise<unknown>((resolve) => {
      resolveOld = resolve;
    });
    const nextScope = { ...scope, branch_id: "branch-b" };
    callRpcMock.mockImplementation((name: string, args: { b?: string }) => {
      if (name !== "bmk_procurement_workspace") return Promise.resolve(null);
      if (args.b === scope.branch_id) return oldResponse;
      return Promise.resolve({
        ...emptyWorkspace,
        suppliers: [{ id: "supplier-b", code: "SB", name: "Branch B Supplier" }],
      });
    });
    const view = render(<ProcurementWorkspace scope={scope} token="token" arabic={false} />);
    view.rerender(<ProcurementWorkspace scope={nextScope} token="token" arabic={false} />);

    expect(await screen.findByRole("option", { name: /Branch B Supplier/ })).toBeInTheDocument();
    resolveOld({
      ...emptyWorkspace,
      suppliers: [{ id: "supplier-a", code: "SA", name: "Branch A Private Supplier" }],
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("option", { name: /Branch A Private Supplier/ }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("option", { name: /Branch B Supplier/ })).toBeInTheDocument();
  });

  it("hides loaded supplier data immediately while the new branch is loading", async () => {
    let resolveNext!: (value: unknown) => void;
    const nextResponse = new Promise<unknown>((resolve) => {
      resolveNext = resolve;
    });
    const nextScope = { ...scope, branch_id: "branch-b" };
    callRpcMock.mockImplementation((name: string, args: { b?: string }) => {
      if (name !== "bmk_procurement_workspace") return Promise.resolve(null);
      if (args.b === scope.branch_id)
        return Promise.resolve({
          ...emptyWorkspace,
          suppliers: [{ id: "supplier-a", code: "SA", name: "Branch A Supplier" }],
        });
      return nextResponse;
    });
    const view = render(<ProcurementWorkspace scope={scope} token="token" arabic={false} />);
    expect(await screen.findByRole("option", { name: /Branch A Supplier/ })).toBeInTheDocument();
    view.rerender(<ProcurementWorkspace scope={nextScope} token="token" arabic={false} />);
    expect(screen.queryByRole("option", { name: /Branch A Supplier/ })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Loading procurement data/);
    await act(async () => {
      resolveNext({ ...emptyWorkspace, suppliers: [] });
      await nextResponse;
    });
  });

  it("ignores a late save result after the user changes branch scope", async () => {
    let resolveSave!: (value: string) => void;
    const saveResponse = new Promise<string>((resolve) => {
      resolveSave = resolve;
    });
    const nextScope = { ...scope, branch_id: "branch-b" };
    callRpcMock.mockImplementation((name: string, args: { b?: string }) => {
      if (name === "bmk_procurement_workspace") return Promise.resolve(emptyWorkspace);
      if (name === "bmk_save_po") return saveResponse;
      return Promise.resolve(null);
    });

    const view = render(<ProcurementWorkspace scope={scope} token="token" arabic={false} />);
    await screen.findByLabelText("Supplier");
    fireEvent.change(screen.getByLabelText("Supplier"), { target: { value: "supplier-1" } });
    fireEvent.change(screen.getByLabelText("PO number"), { target: { value: "PO-OLD-SCOPE" } });
    fireEvent.change(screen.getByLabelText("Description 1"), { target: { value: "Consulting" } });
    fireEvent.change(screen.getByLabelText("Quantity 1"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Unit price 1"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_save_po",
        expect.objectContaining({ b: "branch", p_po_number: "PO-OLD-SCOPE" }),
        "token",
      ),
    );

    view.rerender(<ProcurementWorkspace scope={nextScope} token="token" arabic={false} />);
    await screen.findByLabelText("Supplier");
    const branchBReadsBeforeLateSave = callRpcMock.mock.calls.filter(
      ([name, args]) => name === "bmk_procurement_workspace" && args.b === "branch-b",
    ).length;
    await act(async () => {
      resolveSave("po-old-scope");
      await saveResponse;
    });

    expect(screen.queryByText("Saved. The procurement workspace is refreshed.")).toBeNull();
    expect(
      callRpcMock.mock.calls.filter(
        ([name, args]) => name === "bmk_procurement_workspace" && args.b === "branch-b",
      ),
    ).toHaveLength(branchBReadsBeforeLateSave);
  });

  it("preserves Arabic labels and isolates Latin order references in RTL", async () => {
    const workspace = {
      ...draftWorkspace,
      items: [{ id: "item-rtl", sku: "SKU-AR-01", name: "خدمة استشارية", tracked: false }],
      accounts: [{ id: "account-rtl", code: "5001", name: "مصروف خدمات" }],
      purchase_orders: draftWorkspace.purchase_orders.map((order) => ({
        ...order,
        po_number: "PO-RTL-001",
        status: "APPROVED" as const,
      })),
    };
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_procurement_workspace" ? Promise.resolve(workspace) : Promise.resolve(null),
    );

    render(<ProcurementWorkspace scope={scope} token="token" arabic />);
    expect(await screen.findByRole("heading", { name: "المشتريات" })).toBeInTheDocument();

    const orderButton = await screen.findByRole("button", { name: "PO-RTL-001" });
    expect(orderButton.querySelector("bdi")?.getAttribute("dir")).toBe("ltr");
    fireEvent.click(orderButton);
    expect(await screen.findByRole("heading", { name: "PO-RTL-001" })).toBeInTheDocument();
    const orderReferences = screen.getAllByText("PO-RTL-001");
    expect(
      orderReferences.every((node) => node.closest("bdi")?.getAttribute("dir") === "ltr"),
    ).toBe(true);
    const statuses = screen.getAllByText("APPROVED");
    expect(statuses.every((node) => node.closest("bdi")?.getAttribute("dir") === "ltr")).toBe(true);
    expect(screen.getByLabelText("رقم أمر الشراء").getAttribute("dir")).toBe("ltr");
    expect(screen.getByLabelText("المورد").getAttribute("dir")).toBe("auto");
    expect(screen.getByLabelText("حساب المصروف (للخدمات) 1").getAttribute("dir")).toBe("auto");
    expect(screen.getByText("2026-12-11").closest("[dir]")?.getAttribute("dir")).toBe("ltr");
  });
});
