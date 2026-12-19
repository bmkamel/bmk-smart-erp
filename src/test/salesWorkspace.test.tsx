import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SalesWorkspace } from "@/components/erp/SalesWorkspace";
import {
  salesActionSuccessMessage,
  salesOrderInputLines,
  salesDeliveryInputLines,
  salesInvoiceInputLines,
} from "@/lib/bmk/salesWorkspace";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = { tenant_id: "tenant", company_id: "company", branch_id: "branch" };
const emptyWorkspace = {
  sales_orders: [],
  customers: [{ id: "customer-1", code: "C1", name: "Customer One" }],
  items: [{ id: "item-1", sku: "SERVICE-1", name: "Consulting", tracked: false }],
  warehouses: [],
  accounts: [{ id: "revenue-1", code: "4000", name: "Service revenue" }],
};
const emptyChart = {
  accounts: [
    { id: "revenue-1", code: "4000", name: "Service revenue", category: "REVENUE", postable: true },
    { id: "asset-1", code: "1000", name: "Cash", category: "ASSET", postable: true },
  ],
};
const line = {
  id: "line-1",
  item_id: "item-1",
  quantity: "9007199254740993.0002",
  delivered_qty: "0.0001",
  invoiced_qty: "0.0001",
};

describe("sales order, delivery and invoice inputs", () => {
  it("uses distinct, bilingual success notices for each workflow action", () => {
    const cases = [
      [
        "bmk_save_so",
        "Sales order draft saved and data refreshed.",
        "تم حفظ مسودة أمر البيع وتحديث البيانات.",
      ],
      [
        "bmk_confirm_so",
        "Sales order confirmed and data refreshed.",
        "تم تأكيد أمر البيع وتحديث البيانات.",
      ],
      [
        "bmk_deliver_so",
        "Delivery recorded and data refreshed.",
        "تم تسجيل التسليم وتحديث البيانات.",
      ],
      [
        "bmk_invoice_so",
        "AR invoice posted and data refreshed.",
        "تم ترحيل فاتورة العميل وتحديث البيانات.",
      ],
    ] as const;
    for (const [action, english, arabic] of cases) {
      expect(salesActionSuccessMessage(action, false)).toBe(english);
      expect(salesActionSuccessMessage(action, true)).toBe(arabic);
    }
  });
  it("keeps exact decimals and allows mapped service lines without inventory items", () => {
    expect(
      salesOrderInputLines([
        {
          item_id: "item-1",
          description: "Consulting",
          quantity: "0.125",
          unit_price: "9007199254740993.1234",
        },
      ]),
    ).toEqual([
      {
        item_id: "item-1",
        description: "Consulting",
        quantity: "0.125",
        unit_price: "9007199254740993.1234",
        revenue_account_id: null,
      },
    ]);
    expect(
      salesOrderInputLines([
        {
          item_id: "",
          description: "Consulting service",
          quantity: "1",
          unit_price: "2",
          revenue_account_id: "revenue-1",
        },
      ]),
    ).toEqual([
      {
        item_id: null,
        description: "Consulting service",
        quantity: "1",
        unit_price: "2",
        revenue_account_id: "revenue-1",
      },
    ]);
    expect(() =>
      salesOrderInputLines([
        {
          item_id: "",
          description: "Consulting service",
          quantity: "1",
          unit_price: "2",
        },
      ]),
    ).toThrow(/revenue account/i);
    expect(() =>
      salesOrderInputLines([
        {
          item_id: "",
          description: "",
          quantity: "1",
          unit_price: "2",
        },
      ]),
    ).toThrow();
  });

  it("requires warehouses for tracked delivery and enforces exact remaining quantity", () => {
    expect(() =>
      salesDeliveryInputLines(
        [line],
        { "line-1": { quantity: "1", warehouse_id: "" } },
        new Set(["item-1"]),
      ),
    ).toThrow(/warehouse/i);
    expect(
      salesDeliveryInputLines(
        [line],
        { "line-1": { quantity: "9007199254740993.0001", warehouse_id: "warehouse-1" } },
        new Set(["item-1"]),
      ),
    ).toEqual([
      { so_line_id: "line-1", quantity: "9007199254740993.0001", warehouse_id: "warehouse-1" },
    ]);
    expect(() =>
      salesDeliveryInputLines(
        [line],
        { "line-1": { quantity: "9007199254740993.0002", warehouse_id: "warehouse-1" } },
        new Set(["item-1"]),
      ),
    ).toThrow(/remaining/i);
  });

  it("requires complete invoice lines and enforces the unbilled order quantity", () => {
    expect(() =>
      salesInvoiceInputLines([line], { "line-1": { quantity: "1", amount: "" } }),
    ).toThrow();
    expect(
      salesInvoiceInputLines([line], {
        "line-1": { quantity: "9007199254740993.0001", amount: "9007199254740993.50" },
      }),
    ).toEqual([
      { so_line_id: "line-1", quantity: "9007199254740993.0001", amount: "9007199254740993.50" },
    ]);
    expect(() =>
      salesInvoiceInputLines([line], {
        "line-1": { quantity: "9007199254740993.0002", amount: "10" },
      }),
    ).toThrow(/remaining/i);
  });

  it("does not invoice tracked stock before it is delivered", () => {
    const tracked = { ...line, quantity: "10", delivered_qty: "2", invoiced_qty: "1" };
    expect(() =>
      salesInvoiceInputLines(
        [tracked],
        { "line-1": { quantity: "2", amount: "20" } },
        new Set(["item-1"]),
      ),
    ).toThrow(/billable/i);
    expect(
      salesInvoiceInputLines(
        [tracked],
        { "line-1": { quantity: "1", amount: "10" } },
        new Set(["item-1"]),
      ),
    ).toEqual([{ so_line_id: "line-1", quantity: "1", amount: "10" }]);
  });
});

describe("typed sales workspace", () => {
  beforeEach(() =>
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_sales_workspace"
        ? Promise.resolve(emptyWorkspace)
        : name === "bmk_chart_workspace"
          ? Promise.resolve(emptyChart)
          : Promise.resolve("so-1"),
    ),
  );

  it("saves a scoped SO draft with exact strings", async () => {
    render(<SalesWorkspace scope={scope} token="token" arabic={false} />);
    await screen.findByLabelText("Customer");
    fireEvent.change(screen.getByLabelText("Item 1"), { target: { value: "item-1" } });
    fireEvent.change(screen.getByLabelText("Customer"), { target: { value: "customer-1" } });
    fireEvent.change(screen.getByLabelText("SO number"), { target: { value: "SO-2026-01" } });
    fireEvent.change(screen.getByLabelText("Description 1"), { target: { value: "Consulting" } });
    fireEvent.change(screen.getByLabelText("Quantity 1"), { target: { value: "0.125" } });
    fireEvent.change(screen.getByLabelText("Unit price 1"), {
      target: { value: "9007199254740993.1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_save_so",
        expect.objectContaining({
          t: "tenant",
          c: "company",
          b: "branch",
          p_customer: "customer-1",
          p_so_number: "SO-2026-01",
          p_currency: "",
          p_lines: [
            {
              item_id: "item-1",
              description: "Consulting",
              quantity: "0.125",
              unit_price: "9007199254740993.1234",
              revenue_account_id: null,
            },
          ],
        }),
        "token",
      ),
    );
    await screen.findByText("Sales order draft saved and data refreshed.");
  });

  it("saves a service order line with its selected revenue account", async () => {
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_sales_workspace"
        ? Promise.resolve(emptyWorkspace)
        : name === "bmk_chart_workspace"
          ? Promise.resolve(emptyChart)
          : Promise.resolve("so-service"),
    );
    render(<SalesWorkspace scope={scope} token="token" arabic={false} />);
    await screen.findByRole("combobox", { name: "Item 1" });
    expect(screen.getByRole("option", { name: /Service revenue/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Cash/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Customer"), { target: { value: "customer-1" } });
    fireEvent.change(screen.getByLabelText("SO number"), { target: { value: "SO-SERVICE-1" } });
    fireEvent.change(screen.getByLabelText("Description 1"), {
      target: { value: "Consulting service" },
    });
    fireEvent.change(screen.getByLabelText("Revenue account (service) 1"), {
      target: { value: "revenue-1" },
    });
    fireEvent.change(screen.getByLabelText("Quantity 1"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Unit price 1"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_save_so",
        expect.objectContaining({
          p_lines: [
            {
              item_id: null,
              description: "Consulting service",
              quantity: "2",
              unit_price: "50",
              revenue_account_id: "revenue-1",
            },
          ],
        }),
        "token",
      ),
    );
  });

  it("offers sales actions now that migration 0054 is applied live and its flag enabled", async () => {
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_sales_workspace"
        ? Promise.resolve({
            ...emptyWorkspace,
            sales_orders: [
              {
                id: "so-1",
                so_number: "SO-1",
                display_code: null,
                customer_id: "customer-1",
                order_date: "2026-12-12",
                status: "DRAFT",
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
                    delivered_qty: "0",
                    invoiced_qty: "0",
                  },
                ],
              },
            ],
          })
        : name === "bmk_chart_workspace"
          ? Promise.resolve(emptyChart)
          : Promise.resolve(null),
    );
    render(<SalesWorkspace scope={scope} token="token" arabic={false} />);
    expect(await screen.findByRole("button", { name: "Confirm sales order" })).toBeInTheDocument();
    expect(
      screen.queryByText(/disabled until deployment confirms migration 0054/i),
    ).not.toBeInTheDocument();
  });

  it("does not retain prior branch customers when a late scoped response resolves", async () => {
    let resolveOld!: (value: unknown) => void;
    const oldResponse = new Promise<unknown>((resolve) => {
      resolveOld = resolve;
    });
    const nextScope = { ...scope, branch_id: "branch-b" };
    callRpcMock.mockImplementation((name: string, args: { b?: string }) => {
      if (name === "bmk_chart_workspace") return Promise.resolve(emptyChart);
      if (name !== "bmk_sales_workspace") return Promise.resolve(undefined);
      if (args.b === scope.branch_id) return oldResponse;
      return Promise.resolve({
        ...emptyWorkspace,
        customers: [{ id: "customer-b", code: "CB", name: "Branch B Customer" }],
      });
    });
    const view = render(<SalesWorkspace scope={scope} token="token" arabic={false} />);
    view.rerender(<SalesWorkspace scope={nextScope} token="token" arabic={false} />);

    expect(await screen.findByRole("option", { name: /Branch B Customer/ })).toBeInTheDocument();
    resolveOld({
      ...emptyWorkspace,
      customers: [{ id: "customer-a", code: "CA", name: "Branch A Private Customer" }],
    });
    await waitFor(() =>
      expect(
        screen.queryByRole("option", { name: /Branch A Private Customer/ }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("option", { name: /Branch B Customer/ })).toBeInTheDocument();
  });

  it("hides loaded customer data immediately while the new branch is loading", async () => {
    let resolveNext!: (value: unknown) => void;
    const nextResponse = new Promise<unknown>((resolve) => {
      resolveNext = resolve;
    });
    const nextScope = { ...scope, branch_id: "branch-b" };
    callRpcMock.mockImplementation((name: string, args: { b?: string }) => {
      if (name === "bmk_chart_workspace") return Promise.resolve(emptyChart);
      if (name !== "bmk_sales_workspace") return Promise.resolve(undefined);
      if (args.b === scope.branch_id)
        return Promise.resolve({
          ...emptyWorkspace,
          customers: [{ id: "customer-a", code: "CA", name: "Branch A Customer" }],
        });
      return nextResponse;
    });
    const view = render(<SalesWorkspace scope={scope} token="token" arabic={false} />);
    expect(await screen.findByRole("option", { name: /Branch A Customer/ })).toBeInTheDocument();
    view.rerender(<SalesWorkspace scope={nextScope} token="token" arabic={false} />);
    expect(screen.queryByRole("option", { name: /Branch A Customer/ })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Loading sales data/);
    await act(async () => {
      resolveNext({ ...emptyWorkspace, customers: [] });
      await nextResponse;
    });
  });
  it("preserves Arabic labels and isolates Latin order references in RTL", async () => {
    const workspace = {
      ...emptyWorkspace,
      items: [{ id: "item-rtl", sku: "SKU-AR-01", name: "خدمة استشارية", tracked: false }],
      sales_orders: [
        {
          id: "so-rtl",
          so_number: "SO-RTL-001",
          display_code: null,
          customer_id: "customer-1",
          order_date: "2026-12-12",
          status: "CONFIRMED",
          subtotal: "100",
          tax_amount: "0",
          total: "100",
          lines: [
            {
              id: "line-rtl",
              line_no: 1,
              item_id: "item-rtl",
              description: "خدمة استشارية",
              quantity: "1",
              unit_price: "100",
              delivered_qty: "1",
              invoiced_qty: "0",
            },
          ],
        },
      ],
    };
    callRpcMock.mockImplementation((name: string) =>
      name === "bmk_sales_workspace"
        ? Promise.resolve(workspace)
        : name === "bmk_chart_workspace"
          ? Promise.resolve(emptyChart)
          : Promise.resolve(null),
    );

    render(<SalesWorkspace scope={scope} token="token" arabic />);
    expect(await screen.findByRole("heading", { name: "المبيعات" })).toBeInTheDocument();

    const orderButton = await screen.findByRole("button", { name: "SO-RTL-001" });
    expect(orderButton.querySelector("bdi")?.getAttribute("dir")).toBe("ltr");
    fireEvent.click(orderButton);
    expect(await screen.findByRole("heading", { name: "SO-RTL-001" })).toBeInTheDocument();
    const orderReferences = screen.getAllByText("SO-RTL-001");
    expect(
      orderReferences.every((node) => node.closest("bdi")?.getAttribute("dir") === "ltr"),
    ).toBe(true);
    const statuses = screen.getAllByText("CONFIRMED");
    expect(statuses.every((node) => node.closest("bdi")?.getAttribute("dir") === "ltr")).toBe(true);
    expect(screen.getByLabelText("رقم أمر البيع").getAttribute("dir")).toBe("ltr");
    expect(screen.getByLabelText("الصنف 1").getAttribute("dir")).toBe("auto");
    expect(screen.getByText("2026-12-12").closest("[dir]")?.getAttribute("dir")).toBe("ltr");
  });
});
