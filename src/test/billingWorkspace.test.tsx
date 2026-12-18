import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BillingWorkspace } from "@/components/erp/BillingWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("billing workspace", () => {
  it("is offered under the gl module with durable persistence RPCs prepared", () => {
    const area = AREAS.find((a) => a.id === "billing");
    expect(area?.module).toBe("gl");
    expect(area?.section).toBe("financials");
    expect(area?.views).toContain("bmk_calculation_runs_workspace");
    expect(area?.actions).toContain("bmk_save_calculation_run");
    expect(visibleAreas(["gl"]).some((a) => a.id === "billing")).toBe(true);
    expect(visibleAreas(["sales"]).some((a) => a.id === "billing")).toBe(false);
  });

  it("shows the quote acceptance example and the honest no-gateway boundary", () => {
    render(<BillingWorkspace companyId="company-1" arabic={false} />);
    expect(screen.getByText("9,600.00")).toBeTruthy();
    expect(screen.getByText("8,640.00")).toBeTruthy();
    expect(screen.getByText("9,072.00")).toBeTruthy();
    expect(screen.getByText("Dr 1200 9,072.00")).toBeTruthy();
    expect(screen.getByText("Cr 2400 8,640.00")).toBeTruthy();
    expect(screen.getByText("Cr 2700 432.00")).toBeTruthy();
    expect(screen.getByText(/no payment gateway is connected/)).toBeTruthy();
  });

  it("prorates a mid-cycle upgrade and recognises revenue straight-line", () => {
    render(<BillingWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Mid-cycle/ }));
    expect(screen.getByText("800.00")).toBeTruthy();
    expect(screen.getByText("1,200.00")).toBeTruthy();
    expect(screen.getByText("400.00")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Deferred revenue/ }));
    expect(screen.getByText(/2027-01: 720\.00/)).toBeTruthy();
    expect(screen.getByText(/2027-12: 720\.00 \/ deferred 0\.00/)).toBeTruthy();
  });

  it("allocates collection oldest-first and keeps access in grace", () => {
    render(<BillingWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Collection/ }));
    expect(screen.getByText(/inv-1: 907\.20/)).toBeTruthy();
    expect(screen.getByText(/past_due — access allowed/)).toBeTruthy();
  });

  it("renders formal Arabic labels", () => {
    render(<BillingWorkspace companyId="company-1" arabic={true} />);
    expect(screen.getByText("فوترة الاشتراكات")).toBeTruthy();
    expect(screen.getByText(/لا بوابة دفع متصلة/)).toBeTruthy();
  });
});
