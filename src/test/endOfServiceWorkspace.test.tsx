import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EndOfServiceWorkspace } from "@/components/erp/EndOfServiceWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("end-of-service workspace", () => {
  it("is offered under the gl module with durable persistence RPCs prepared", () => {
    const area = AREAS.find((a) => a.id === "end-of-service");
    expect(area?.module).toBe("gl");
    expect(area?.section).toBe("financials");
    expect(area?.views).toContain("bmk_calculation_runs_workspace");
    expect(area?.actions).toContain("bmk_save_calculation_run");
    expect(visibleAreas(["gl"]).some((a) => a.id === "end-of-service")).toBe(true);
    expect(visibleAreas(["sales"]).some((a) => a.id === "end-of-service")).toBe(false);
  });

  it("shows the UAE acceptance example: basic 10,000 x 8 years = 65,000", () => {
    render(<EndOfServiceWorkspace companyId="company-1" arabic={false} />);
    expect(screen.getAllByText("65,000.00").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Dr 6250 65,000.00")).toBeTruthy();
    expect(screen.getByText("Cr 2350 65,000.00")).toBeTruthy();
    expect(screen.getByText(/nothing is saved or posted/)).toBeTruthy();
    expect(screen.getByText(/not legal advice/)).toBeTruthy();
  });

  it("computes Saudi resignation at 7 years as two thirds of 54,000", () => {
    render(<EndOfServiceWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Saudi Arabia/ }));
    fireEvent.change(screen.getByLabelText(/Last monthly wage/), { target: { value: "12000" } });
    fireEvent.change(screen.getByLabelText(/Continuous service/), { target: { value: "84" } });
    fireEvent.change(screen.getByLabelText("Reason for ending"), {
      target: { value: "resignation" },
    });
    expect(screen.getByText("54,000.00")).toBeTruthy();
    expect(screen.getByText("2/3")).toBeTruthy();
    expect(screen.getAllByText("36,000.00").length).toBeGreaterThanOrEqual(1);
  });

  it("fails closed on invalid input instead of inventing numbers", () => {
    render(<EndOfServiceWorkspace companyId="company-1" arabic={false} />);
    fireEvent.change(screen.getByLabelText(/Continuous service/), { target: { value: "-3" } });
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
