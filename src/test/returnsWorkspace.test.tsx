import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReturnsWorkspace } from "@/components/erp/ReturnsWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("returns workspace (OPS-003)", () => {
  it("is offered under the inventory module with no RPCs (calculation only)", () => {
    const area = AREAS.find((a) => a.id === "returns");
    expect(area?.module).toBe("inventory");
    expect(area?.section).toBe("commercial");
    expect(area?.views).toEqual([]);
    expect(area?.actions).toEqual([]);
    expect(visibleAreas(["inventory"]).some((a) => a.id === "returns")).toBe(true);
    expect(visibleAreas(["gl"]).some((a) => a.id === "returns")).toBe(false);
  });

  it("shows the sales-return acceptance example with restock/scrap split", () => {
    render(<ReturnsWorkspace companyId="company-1" arabic={false} />);
    // Net 400, tax 45, gross 445; restock cost 180, scrap cost 60.
    expect(screen.getByText("400.00")).toBeTruthy();
    expect(screen.getByText("45.00")).toBeTruthy();
    expect(screen.getByText("445.00")).toBeTruthy();
    expect(screen.getByText("180.00")).toBeTruthy();
    expect(screen.getByText("60.00")).toBeTruthy();
    expect(screen.getByText("Dr 4100 400.00")).toBeTruthy();
    expect(screen.getByText("Cr 1200 445.00")).toBeTruthy();
    expect(screen.getByText("Dr 5900 60.00")).toBeTruthy();
    expect(screen.getByText(/nothing is saved, posted or stock-moved/)).toBeTruthy();
  });

  it("computes a purchase return (debit note) and never offers scrap there", () => {
    render(<ReturnsWorkspace companyId="company-1" arabic={false} />);
    fireEvent.click(screen.getByRole("tab", { name: /Purchase return/ }));
    // Both lines back to supplier: net 400, tax 45, gross 445,
    // inventory out 180 + 60 = 240 at original cost.
    expect(screen.getByText("Dr 2100 445.00")).toBeTruthy();
    expect(screen.getByText("Cr 5200 400.00")).toBeTruthy();
    expect(screen.getByText("Cr 1300 240.00")).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Scrap/ })).toBeNull();
  });

  it("fails closed on cumulative over-return instead of inventing numbers", () => {
    render(<ReturnsWorkspace companyId="company-1" arabic={false} />);
    const prior = screen.getAllByLabelText("Previously returned")[0];
    fireEvent.change(prior!, { target: { value: "8" } });
    // 8 prior + 3 current > 10 original on L1.
    expect(screen.getByRole("alert").textContent).toMatch(/exceeds original quantity/);
    expect(screen.queryByText("445.00")).toBeNull();
  });

  it("fails closed when the note reuses the original document number", () => {
    render(<ReturnsWorkspace companyId="company-1" arabic={false} />);
    fireEvent.change(screen.getByLabelText("Note number"), { target: { value: "INV-1" } });
    expect(screen.getByRole("alert").textContent).toMatch(/must not reuse/);
  });

  it("renders formal Arabic labels and the honest proposal-only notice", () => {
    render(<ReturnsWorkspace companyId="company-1" arabic />);
    expect(screen.getByText("المرتجعات وإشعارات الخصم والإضافة")).toBeTruthy();
    expect(screen.getByText(/لا يُحفظ ولا يُرحَّل/)).toBeTruthy();
    expect(screen.getByRole("tab", { name: /مردودات مبيعات/ })).toBeTruthy();
  });
});
