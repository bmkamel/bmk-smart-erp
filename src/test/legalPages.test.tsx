// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LegalPage } from "@/components/erp/LegalPage";

afterEach(cleanup);

const forbiddenClaims = [
  /trade licence/i,
  /commercial register/i,
  /registered (company|entity|office)/i,
  /governing law/i,
  /laws of the (uae|united arab emirates|egypt|saudi)/i,
  /رخصة تجارية/,
  /سجل تجاري/,
  /القانون الحاكم/,
];

describe("Nexus Cloud ERP legal pages", () => {
  it("renders bilingual Terms with RTL Arabic, contact, and cross-links", () => {
    const { container } = render(<LegalPage kind="terms" />);
    expect(screen.getByRole("heading", { name: "شروط الاستخدام" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Terms of Use" })).toBeTruthy();
    expect(container.querySelector('article[lang="ar"]')?.getAttribute("dir")).toBe("rtl");
    expect(container.querySelector('article[lang="en"]')?.getAttribute("dir")).toBe("ltr");
    expect(screen.getAllByText(/Nexus Cloud ERP/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Business \. Management \. Knowledge/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/active development/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/All Rights Reserved/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/belongs to you or your company/).length).toBeGreaterThan(0);
    const contact = screen.getAllByRole("link", { name: "info@bmknexus.com" });
    expect(contact.length).toBeGreaterThan(0);
    expect(contact[0]?.getAttribute("href")).toBe("mailto:info@bmknexus.com");
    expect(screen.getAllByRole("link", { name: /Privacy Policy/ })[0]?.getAttribute("href")).toBe(
      "/privacy",
    );
    for (const pattern of forbiddenClaims) {
      expect(container.textContent).not.toMatch(pattern);
    }
  });

  it("renders bilingual Privacy with data, no-sale, and storage honesty", () => {
    const { container } = render(<LegalPage kind="privacy" />);
    expect(screen.getByRole("heading", { name: "سياسة الخصوصية" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Privacy Policy" })).toBeTruthy();
    expect(container.querySelector('article[lang="ar"]')?.getAttribute("dir")).toBe("rtl");
    expect(screen.getAllByText(/do not sell personal data/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/لا نبيع البيانات الشخصية/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/functional browser storage only/i).length).toBeGreaterThan(0);
    expect(
      screen.getAllByText(/do not use advertising or analytics tracking cookies/i).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "info@bmknexus.com" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /Terms of Use/ })[0]?.getAttribute("href")).toBe(
      "/terms",
    );
    for (const pattern of forbiddenClaims) {
      expect(container.textContent).not.toMatch(pattern);
    }
  });
});
