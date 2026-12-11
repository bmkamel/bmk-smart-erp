// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BrandPanel } from "@/components/erp/BrandPanel";

afterEach(cleanup);

describe("Nexus login brand", () => {
  it("renders the product identity and module labels as real text", () => {
    render(<BrandPanel arabic={false} />);
    expect(screen.getByRole("region", { name: "BMK Nexus Cloud ERP" })).toBeTruthy();
    expect(screen.getByText("BMK")).toBeTruthy();
    expect(screen.getByText("NEXUS")).toBeTruthy();
    expect(screen.getByText(/CLOUD ERP/)).toBeTruthy();
    for (const label of ["Finance", "HR", "Supply chain", "CRM", "Operations", "Education"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  it("retains Arabic text and right-to-left module layout", () => {
    const { container } = render(<BrandPanel arabic />);
    expect(screen.getByText("المالية")).toBeTruthy();
    expect(screen.getByText("الموارد البشرية")).toBeTruthy();
    expect(screen.getByText("علاقات العملاء")).toBeTruthy();
    expect(screen.getByText("التعليم")).toBeTruthy();
    expect(container.querySelector(".nexus-brand-modules")?.getAttribute("dir")).toBe("rtl");
    expect(container.querySelector(".nexus-logo")?.getAttribute("dir")).toBe("ltr");
  });
});
