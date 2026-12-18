// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BrandPanel } from "@/components/erp/BrandPanel";
import {
  NEXUS_CLOUD_ERP_LOGO_DARK,
  NEXUS_CLOUD_ERP_LOGO_LIGHT,
} from "@/assets/nexus-cloud-erp-logo";

afterEach(cleanup);

describe("Nexus login brand", () => {
  it("renders the product identity and module labels as real text", () => {
    render(<BrandPanel arabic={false} />);
    expect(screen.getByRole("region", { name: "BMK Nexus Cloud ERP" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "BMK Nexus Cloud ERP" })).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: "BMK — Business . Management . Knowledge — Nexus Cloud ERP",
      }),
    ).toBeTruthy();
    expect(screen.queryByText("BUSINESS · MANAGEMENT · KNOWLEDGE")).toBeNull();
    for (const label of ["Finance", "HR", "Supply chain", "CRM", "Operations"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  it("embeds both transparent gold-outline logo variants", () => {
    for (const logo of [NEXUS_CLOUD_ERP_LOGO_LIGHT, NEXUS_CLOUD_ERP_LOGO_DARK]) {
      expect(logo.startsWith("data:image/webp;base64,UklGR")).toBe(true);
      expect(logo.length).toBeGreaterThan(50_000);
    }
    expect(NEXUS_CLOUD_ERP_LOGO_LIGHT).not.toBe(NEXUS_CLOUD_ERP_LOGO_DARK);
  });

  it("retains Arabic text and right-to-left module layout", () => {
    const { container } = render(<BrandPanel arabic />);
    expect(screen.queryByText("الأعمال · الإدارة · المعرفة")).toBeNull();
    expect(screen.getByText("المالية")).toBeTruthy();
    expect(screen.getByText("الموارد البشرية")).toBeTruthy();
    expect(screen.getByText("علاقات العملاء")).toBeTruthy();
    expect(container.querySelector(".nexus-brand-modules")?.getAttribute("dir")).toBe("rtl");
    expect(container.querySelector(".nexus-approved-logo")).toBeTruthy();
  });
});
