import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConsolidationWorkspace } from "@/components/erp/ConsolidationWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("consolidation workspace", () => {
  it("is offered under the gl module with durable persistence RPCs prepared", () => {
    const area = AREAS.find((a) => a.id === "consolidation");
    expect(area?.module).toBe("gl");
    expect(area?.views).toContain("bmk_calculation_runs_workspace");
    expect(area?.actions).toContain("bmk_save_calculation_run");
    expect(visibleAreas(["gl"]).some((a) => a.id === "consolidation")).toBe(true);
    expect(visibleAreas(["tax"]).some((a) => a.id === "consolidation")).toBe(false);
  });

  it("shows the acquisition acceptance example and the honest boundary", () => {
    render(<ConsolidationWorkspace companyId="company-1" arabic={false} />);
    expect(screen.getAllByText(/160,000\.00/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/222,000\.00/).length).toBeGreaterThan(0);
    expect(screen.getByText("Dr 1710 160,000.00")).toBeTruthy();
    expect(screen.getByText("Cr 1720 960,000.00")).toBeTruthy();
    expect(screen.getByText(/182,000\.00/)).toBeTruthy();
    expect(screen.getByText(/no consolidated statements are published/)).toBeTruthy();
  });

  it("shows eliminations, worksheet balance, translation and matching", () => {
    render(<ConsolidationWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Eliminations & worksheet/ }));
    expect(screen.getAllByText(/40,000\.00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/matching difference \(never plugged\): 5,000\.00/)).toBeTruthy();
    expect(screen.getByText(/Consolidated trial balance/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Translation & associates/ }));
    expect(screen.getAllByText(/48,250\.00/).length).toBeGreaterThan(0);
    expect(screen.getByText(/425,000\.00/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Matching & controls/ }));
    expect(screen.getByText(/IC-1 parent \/ subsidiary/)).toBeTruthy();
  });

  it("enforces preparer/reviewer separation on the controls tab", () => {
    render(<ConsolidationWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Matching & controls/ }));
    fireEvent.click(screen.getByRole("button", { name: /Advance as group-preparer/ }));
    expect(screen.getByText(/Status: matched/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /self-review/ }));
    expect(screen.getByText(/cannot review their own/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Advance as group-reviewer/ }));
    expect(screen.getByText(/Status: eliminations_reviewed/)).toBeTruthy();
  });

  it("renders formal Arabic labels", () => {
    render(<ConsolidationWorkspace companyId="company-1" arabic={true} />);
    expect(screen.getByText("توحيد المجموعة والمعاملات بين الشركات")).toBeTruthy();
    expect(screen.getByText(/لا تُنشر قوائم موحدة/)).toBeTruthy();
  });
});
