import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FinancialEnginesWorkspace } from "@/components/erp/FinancialEnginesWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("financial engines workspace", () => {
  it("is offered under the gl module with durable persistence RPCs prepared", () => {
    const area = AREAS.find((a) => a.id === "financial-engines");
    expect(area?.module).toBe("gl");
    expect(area?.views).toContain("bmk_calculation_runs_workspace");
    expect(visibleAreas(["gl"]).some((a) => a.id === "financial-engines")).toBe(true);
    expect(visibleAreas(["sales"]).some((a) => a.id === "financial-engines")).toBe(false);
  });

  it("shows the 120,000 / 12 prepaid schedule and balanced first proposal", () => {
    render(<FinancialEnginesWorkspace companyId="company-1" arabic={false} />);
    expect(screen.getByText("Amortisation schedule")).toBeTruthy();
    expect(screen.getAllByText("10,000.00").length).toBeGreaterThanOrEqual(12);
    expect(screen.getByText("Dr 6100 10,000.00")).toBeTruthy();
    expect(screen.getByText("Cr 1150 10,000.00")).toBeTruthy();
    expect(screen.getByText(/nothing is saved or posted/)).toBeTruthy();
  });

  it("computes provision closing, settlement difference and ECL", () => {
    render(<FinancialEnginesWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: "Accrual engine" }));
    // 50,000 + 20,000 - 12,000 - 3,000 + 1,000 = 56,000
    expect(screen.getByText("56,000.00")).toBeTruthy();
    // 10,800 actual - 10,000 accrued = 800 extra expense
    expect(screen.getByText("800.00")).toBeTruthy();
    // 200,000 x 5% PD x 40% LGD = 4,000
    expect(screen.getByText("4,000.00")).toBeTruthy();
  });

  it("allocates the IFRS 15 price and caps recognition by progress", () => {
    render(<FinancialEnginesWorkspace companyId="company-1" arabic={true} />);
    fireEvent.click(screen.getByRole("tab", { name: /IFRS 15/ }));
    // Equal standalone prices split 100,000 into 50,000 + 50,000;
    // 60% progress on obligation 1 = 30,000 cumulative, billed 70,000
    // leaves a 40,000 contract liability and no contract asset.
    expect(screen.getByText(/PO-1: 50,000\.00/)).toBeTruthy();
    expect(screen.getByText(/30,000\.00/)).toBeTruthy();
    expect(screen.getByText(/40,000\.00/)).toBeTruthy();
  });

  it("fails closed on invalid prepaid input instead of inventing numbers", () => {
    render(<FinancialEnginesWorkspace companyId="company-1" arabic={false} />);
    fireEvent.change(screen.getByLabelText("Months"), { target: { value: "0" } });
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
