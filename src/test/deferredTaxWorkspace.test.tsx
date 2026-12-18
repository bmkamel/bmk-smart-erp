import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DeferredTaxWorkspace } from "@/components/erp/DeferredTaxWorkspace";
import { AREAS, visibleAreas } from "@/lib/bmk/areas";

describe("deferred tax workspace", () => {
  it("is offered under the gl module with no RPC views yet", () => {
    const area = AREAS.find((a) => a.id === "deferred-tax");
    expect(area?.module).toBe("gl");
    expect(area?.views).toEqual([]);
    expect(visibleAreas(["gl"]).some((a) => a.id === "deferred-tax")).toBe(true);
    expect(visibleAreas(["sales"]).some((a) => a.id === "deferred-tax")).toBe(false);
  });

  it("shows the IAS 12 acceptance example with offset presentation", () => {
    render(<DeferredTaxWorkspace companyId="company-1" arabic={false} />);
    // PPE 1,000,000 vs tax base 600,000 at 9% = 36,000 DTL;
    // provision 500,000 vs tax base 0 at 9% = 45,000 DTA.
    expect(screen.getAllByText("36,000.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("45,000.00").length).toBeGreaterThanOrEqual(1);
    // All IAS 12.74 conditions asserted: presented net DTA 9,000, DTL 0.
    expect(screen.getByText("Offset applied: Yes")).toBeTruthy();
    expect(screen.getAllByText("9,000.00").length).toBeGreaterThanOrEqual(1);
    // Balanced proposal: Dr DTA 45,000 / Cr DTL 36,000 / Cr tax expense 9,000.
    expect(screen.getByText("Dr 1160 45,000.00")).toBeTruthy();
    expect(screen.getByText("Cr 2160 36,000.00")).toBeTruthy();
    expect(screen.getByText("Cr 7110 9,000.00")).toBeTruthy();
    expect(screen.getByText(/nothing is saved or posted/)).toBeTruthy();
  });

  it("caps DTA recognition at probable future taxable profit", () => {
    render(<DeferredTaxWorkspace companyId="company-1" arabic={false} />);
    fireEvent.change(
      screen.getByLabelText("Probable future taxable profit (empty = no cap)"),
      { target: { value: "200000" } },
    );
    // Deductible base capped at 200,000: DTA 18,000 recognised at 9%,
    // 27,000 of the 45,000 tax effect stays unrecognised and disclosed.
    expect(screen.getAllByText("18,000.00").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("27,000.00").length).toBeGreaterThanOrEqual(1);
  });

  it("presents gross when an IAS 12.74 offset condition fails", () => {
    render(<DeferredTaxWorkspace companyId="company-1" arabic={true} />);
    expect(screen.getByText("الضريبة المؤجلة (IAS 12)")).toBeTruthy();
    fireEvent.click(
      screen.getByLabelText("حق مقاصة قابل للإنفاذ قانوناً (IAS 12.74)"),
    );
    expect(screen.getByText("المقاصة مطبقة: لا")).toBeTruthy();
  });

  it("fails closed on an out-of-range enacted rate", () => {
    render(<DeferredTaxWorkspace companyId="company-1" arabic={false} />);
    fireEvent.change(screen.getByLabelText("Asset enacted rate %"), {
      target: { value: "150" },
    });
    expect(screen.getByRole("alert")).toBeTruthy();
  });
});
