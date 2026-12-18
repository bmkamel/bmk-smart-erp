import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PayrollWorkspace } from "@/components/erp/PayrollWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("payroll workspace", () => {
  it("is offered under the hr_payroll module with durable persistence RPCs prepared", () => {
    const area = AREAS.find((a) => a.id === "payroll");
    expect(area?.module).toBe("hr_payroll");
    expect(area?.views).toContain("bmk_calculation_runs_workspace");
    expect(area?.actions).toContain("bmk_save_calculation_run");
    expect(visibleAreas(["hr_payroll"]).some((a) => a.id === "payroll")).toBe(true);
    expect(visibleAreas(["gl"]).some((a) => a.id === "payroll")).toBe(false);
  });

  it("shows the payslip acceptance example and the honest boundary", () => {
    render(<PayrollWorkspace companyId="company-1" arabic={false} />);
    expect(screen.getByText(/14,721\.15/)).toBeTruthy();
    expect(screen.getAllByText(/10,915\.98/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/17,381\.15/).length).toBeGreaterThan(0);
    expect(screen.getByText("Dr 6200 17,381.15")).toBeTruthy();
    expect(screen.getByText("Cr 2310 10,915.98")).toBeTruthy();
    expect(screen.getByText(/no WPS file is generated/)).toBeTruthy();
  });

  it("shows run/WPS totals with masked accounts and leave/loan results", () => {
    render(<PayrollWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Run & WPS/ }));
    expect(screen.getByText(/CC-ADMIN: 17,381\.15/)).toBeTruthy();
    expect(screen.getByText(/\*\*\*3456/)).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Leave & loans/ }));
    expect(screen.getByText(/Balance: 8 days/)).toBeTruthy();
    expect(screen.getByText(/3,333\.33/)).toBeTruthy();
    expect(screen.getByText(/Balance after 3 instalments: 7,500\.00/)).toBeTruthy();
  });

  it("enforces maker/checker separation on the controls tab", () => {
    render(<PayrollWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Run controls/ }));
    fireEvent.click(screen.getByRole("button", { name: /Advance as hr-maker/ }));
    expect(screen.getByText(/Status: calculated/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /self-review/ }));
    expect(screen.getByText(/cannot review their own/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Advance as hr-checker/ }));
    expect(screen.getByText(/Status: reviewed/)).toBeTruthy();
  });

  it("renders formal Arabic labels", () => {
    render(<PayrollWorkspace companyId="company-1" arabic={true} />);
    expect(screen.getByText("الموارد البشرية والرواتب")).toBeTruthy();
    expect(screen.getByText(/لا يُنشأ ملف لنظام حماية الأجور/)).toBeTruthy();
  });
});
