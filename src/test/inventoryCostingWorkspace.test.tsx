import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InventoryCostingWorkspace } from "@/components/erp/InventoryCostingWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("inventory costing workspace", () => {
  it("is offered under the inventory module with durable persistence RPCs prepared", () => {
    const area = AREAS.find((a) => a.id === "inventory-costing");
    expect(area?.module).toBe("inventory");
    expect(area?.views).toContain("bmk_calculation_runs_workspace");
    expect(visibleAreas(["inventory"]).some((a) => a.id === "inventory-costing")).toBe(true);
    expect(visibleAreas(["gl"]).some((a) => a.id === "inventory-costing")).toBe(false);
  });

  it("compares FIFO and weighted average on the same receipts and issue", () => {
    render(<InventoryCostingWorkspace companyId="company-1" arabic={false} />);
    // Receipts 100 x 10 + 50 x 12 = 1,600 on hand; issuing 120 costs
    // 100 x 10 + 20 x 12 = 1,240 under FIFO (360 remaining) and
    // 120/150 x 1,600 = 1,280 under weighted average (320 remaining).
    expect(screen.getByText(/L1: 100 → 1,000\.00/)).toBeTruthy();
    expect(screen.getByText(/L2: 20 → 240\.00/)).toBeTruthy();
    expect(screen.getAllByText(/1,240\.00/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/30 \/ 360\.00/)).toBeTruthy();
    expect(screen.getByText(/1,280\.00/)).toBeTruthy();
    expect(screen.getByText(/30 \/ 320\.00/)).toBeTruthy();
    expect(screen.getByText("Dr 5100 1,240.00")).toBeTruthy();
    expect(screen.getByText("Cr 1200 1,240.00")).toBeTruthy();
    expect(screen.getByText(/nothing is saved or posted/)).toBeTruthy();
  });

  it("fails closed when the issue exceeds stock on hand", () => {
    render(<InventoryCostingWorkspace companyId="company-1" arabic={false} />);
    fireEvent.change(screen.getByLabelText("Issue quantity"), { target: { value: "151" } });
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("allocates landed cost by value and refuses IAS 2.16 expenses", () => {
    render(<InventoryCostingWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Landed cost/ }));
    // Freight 5,000 + duty 3,000 = 8,000 over 60,000/40,000 lines:
    // A takes 4,800 (landed 64,800), B takes 3,200 (landed 43,200).
    expect(screen.getByText("4,800.00")).toBeTruthy();
    expect(screen.getByText("64,800.00")).toBeTruthy();
    expect(screen.getByText("3,200.00")).toBeTruthy();
    expect(screen.getByText("43,200.00")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Other additional cost category"), {
      target: { value: "storage" },
    });
    fireEvent.change(screen.getByLabelText("Other additional cost amount"), {
      target: { value: "100" },
    });
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("measures at the lower of cost and NRV with a capped reversal", () => {
    render(<InventoryCostingWorkspace companyId="company-1" arabic={true} />);
    fireEvent.click(screen.getByRole("tab", { name: /IAS 2\.9/ }));
    // NRV per unit 11 - 0.5 - 1 = 9.50; 100 units = 950 against cost
    // 1,200, so the write-down is 250. Recovered NRV 1,100 against
    // original cost 1,200 caps the reversal at 150 of the prior 250.
    expect(screen.getByText(/9\.50/)).toBeTruthy();
    expect(screen.getAllByText(/950\.00/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Dr 5150 250.00")).toBeTruthy();
    expect(screen.getByText("Cr 1200 250.00")).toBeTruthy();
    expect(screen.getByText("Dr 1200 150.00")).toBeTruthy();
    expect(screen.getByText("Cr 5150 150.00")).toBeTruthy();
  });
});
