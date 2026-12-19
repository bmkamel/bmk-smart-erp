import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PricingWorkspace } from "@/components/erp/PricingWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("pricing workspace (OPS-008)", () => {
  it("is offered under the sales module with no RPCs (calculation only)", () => {
    const area = AREAS.find((a) => a.id === "pricing");
    expect(area?.module).toBe("sales");
    expect(area?.section).toBe("commercial");
    expect(area?.views).toEqual([]);
    expect(area?.actions).toEqual([]);
    expect(visibleAreas(["sales"]).some((a) => a.id === "pricing")).toBe(true);
    expect(visibleAreas(["gl"]).some((a) => a.id === "pricing")).toBe(false);
  });

  it("shows the acceptance example with manager approval", () => {
    render(<PricingWorkspace companyId="company-1" arabic={false} />);
    // List 1000, discount 90, net 910, tax 121.50, gross 1031.50.
    expect(screen.getByText("1,000.00")).toBeTruthy();
    expect(screen.getByText("90.00")).toBeTruthy();
    expect(screen.getByText("910.00")).toBeTruthy();
    expect(screen.getByText("121.50")).toBeTruthy();
    expect(screen.getByText("1,031.50")).toBeTruthy();
    expect(screen.getByText("Manager approval required")).toBeTruthy();
    expect(screen.getByText(/nothing is saved/)).toBeTruthy();
  });

  it("fails closed when the discount exceeds the price-list cap", () => {
    render(<PricingWorkspace companyId="company-1" arabic={false} />);
    const discounts = screen.getAllByLabelText("Discount %");
    fireEvent.change(discounts[1]!, { target: { value: "11" } });
    // ITEM-2 cap is 10%.
    expect(screen.getByRole("alert").textContent).toMatch(/exceeds the price-list cap/);
    expect(screen.queryByText("1,031.50")).toBeNull();
  });

  it("fails closed outside the price-list effective window", () => {
    render(<PricingWorkspace companyId="company-1" arabic={false} />);
    fireEvent.change(screen.getByLabelText("Quote date"), { target: { value: "2027-01-01" } });
    expect(screen.getByRole("alert").textContent).toMatch(/no approved price/);
  });

  it("renders formal Arabic labels and the honest calculation-only notice", () => {
    render(<PricingWorkspace companyId="company-1" arabic />);
    expect(screen.getByText("قوائم الأسعار واعتماد الخصومات")).toBeTruthy();
    expect(screen.getByText(/لا يُحفظ شيء/)).toBeTruthy();
    expect(screen.getByText("يلزم اعتماد المدير")).toBeTruthy();
  });
});
