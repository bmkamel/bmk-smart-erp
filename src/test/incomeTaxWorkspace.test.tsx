import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { IncomeTaxWorkspace } from "@/components/erp/IncomeTaxWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("income-tax workspace", () => {
  it("is offered under the tax module with durable persistence RPCs prepared", () => {
    const area = AREAS.find((a) => a.id === "income-tax");
    expect(area?.module).toBe("tax");
    expect(area?.section).toBe("financials");
    expect(area?.views).toContain("bmk_calculation_runs_workspace");
    expect(area?.actions).toContain("bmk_save_calculation_run");
    expect(visibleAreas(["tax"]).some((a) => a.id === "income-tax")).toBe(true);
    expect(visibleAreas(["sales"]).some((a) => a.id === "income-tax")).toBe(false);
  });

  it("shows the current-tax acceptance example", () => {
    render(<IncomeTaxWorkspace companyId="company-1" arabic={false} />);
    // Taxable 1,000,000; expense 92,000; net payable 27,000.
    expect(screen.getAllByText("1,000,000.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("92,000.00")).toBeTruthy();
    expect(screen.getByText("27,000.00")).toBeTruthy();
    expect(screen.getByText("Dr 6700 92,000.00")).toBeTruthy();
    expect(screen.getByText("Cr 2700 92,000.00")).toBeTruthy();
    expect(screen.getByText(/nothing is saved or posted/)).toBeTruthy();
    expect(screen.getByText(/not tax advice/)).toBeTruthy();
  });

  it("shows deferred tax presented net when IAS 12.74 conditions hold, gross when not", () => {
    render(<IncomeTaxWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Deferred tax/ }));
    expect(screen.getByText("12,700.00")).toBeTruthy();
    expect(screen.getByText("9,000.00")).toBeTruthy();
    expect(screen.getByText("DTA 3,700.00 / DTL 0.00")).toBeTruthy();
    expect(screen.getByText("Dr 1750 12,700.00")).toBeTruthy();
    expect(screen.getByText("Cr 2750 9,000.00")).toBeTruthy();
    expect(screen.getByText("Cr 6700 3,700.00")).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Same taxation authority/));
    expect(screen.getByText("DTA 12,700.00 / DTL 9,000.00")).toBeTruthy();
    expect(screen.getByText(/Presented gross/)).toBeTruthy();
  });

  it("reconciles to the effective rate with no unexplained remainder", () => {
    render(<IncomeTaxWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Reconciliation/ }));
    expect(screen.getByText("90,000.00")).toBeTruthy();
    expect(screen.getByText("88,300.00")).toBeTruthy();
    expect(screen.getByText("8.83%")).toBeTruthy();
    expect(screen.getByText("0.00")).toBeTruthy();
  });

  it("fails closed on invalid input instead of inventing numbers", () => {
    render(<IncomeTaxWorkspace companyId="company-1" arabic={false} />);
    fireEvent.change(screen.getByLabelText(/Losses utilised/), {
      target: { value: "999999" },
    });
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
