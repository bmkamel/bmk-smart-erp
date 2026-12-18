import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ParallelLedgersWorkspace } from "@/components/erp/ParallelLedgersWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("parallel ledgers workspace", () => {
  it("is offered under the gl module with durable persistence RPCs prepared", () => {
    const area = AREAS.find((a) => a.id === "parallel-ledgers");
    expect(area?.module).toBe("gl");
    expect(area?.views).toContain("bmk_calculation_runs_workspace");
    expect(area?.actions).toContain("bmk_save_calculation_run");
    expect(visibleAreas(["gl"]).some((a) => a.id === "parallel-ledgers")).toBe(true);
    expect(visibleAreas(["tax"]).some((a) => a.id === "parallel-ledgers")).toBe(false);
  });

  it("shows a trial balance and profit per ledger with the honest boundary", () => {
    render(<ParallelLedgersWorkspace companyId="company-1" arabic={false} />);
    expect(screen.getAllByText(/270,000\.00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/350,000\.00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/nothing is saved or posted/)).toBeTruthy();
    expect(screen.getByText(/never imposed/)).toBeTruthy();
  });

  it("shows GAAP differences and a fully explained reconciliation", () => {
    render(<ParallelLedgersWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /GAAP differences/ }));
    expect(screen.getAllByText(/50,000\.00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/-80,000\.00/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Reconciliation/ }));
    expect(screen.getByText(/Fully explained/)).toBeTruthy();
  });

  it("enforces independent close and adjustment separation of duties", () => {
    render(<ParallelLedgersWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Close & controls/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Close$/ }));
    expect(screen.getByText(/soft-close before closing/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Soft-close/ }));
    fireEvent.click(screen.getByRole("button", { name: /Test ordinary posting/ }));
    expect(screen.getByText(/soft-closed; only closing entries/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Review$/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Approve$/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Post$/ }));
    expect(screen.getByText("posted")).toBeTruthy();
  });

  it("renders formal Arabic labels", () => {
    render(<ParallelLedgersWorkspace companyId="company-1" arabic={true} />);
    expect(screen.getByText("الدفاتر المتوازية وتعدد المبادئ المحاسبية")).toBeTruthy();
    expect(screen.getByText(/لا يُحفظ ولا يُرحَّل شيء/)).toBeTruthy();
  });
});
