// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImplementationCenter } from "@/components/erp/ImplementationCenter";
import { callRpc } from "@/lib/bmk/rpc";
import { workspaceItems } from "@/lib/bmk/workspaceNavigation";

vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...original, callRpc: vi.fn() };
});

const calls = vi.mocked(callRpc);
const scope = {
  tenant_id: "tenant-a",
  company_id: "company-a",
  branch_id: "branch-a",
  company_name: "Company A",
  branch_name: "Main",
};
const props = {
  scope,
  token: "test-session",
  arabic: false,
  ledgerEnabled: true,
  onConfiguration: vi.fn(),
};
const catalog = {
  is_trial: true,
  modules: [
    { code: "gl", name: "General ledger", category: "Financials", enabled: true },
    { code: "ar", name: "Receivables", category: "Financials", enabled: true },
    { code: "ap", name: "Payables", category: "Financials", enabled: false },
  ],
};
const activeEntitlements = {
  managed: true,
  subscription_active: true,
  enabled_modules: ["gl", "ar"],
};
const settings = (company_id: string, base_currency: string) => ({
  company_id,
  base_currency,
  country_code: "AE",
  tax_regime: null,
  fiscal_calendar: null,
  group_default_country: null,
  group_presentation_currency: null,
});

beforeEach(() => {
  calls.mockReset();
  props.onConfiguration.mockReset();
});
afterEach(cleanup);

describe("read-only Implementation Center", () => {
  it("shows only server-confirmed subscription modules and reads the selected chart on request", async () => {
    calls.mockImplementation((name) => {
      if (name === "bmk_company_settings_get") return Promise.resolve(settings("company-a", "AED"));
      if (name === "bmk_my_entitlements") return Promise.resolve(activeEntitlements);
      if (name === "bmk_module_catalog") return Promise.resolve(catalog);
      if (name === "bmk_chart_workspace")
        return Promise.resolve({ accounts: [{ code: "100", name: "Cash" }] });
      return Promise.reject(new Error(`Unexpected RPC ${name}`));
    });

    render(<ImplementationCenter {...props} />);
    expect(await screen.findByText("AED")).toBeTruthy();
    expect(
      await screen.findByText("The server confirms an active subscription for this company."),
    ).toBeTruthy();
    const subscriptionEvidence = await screen.findAllByRole("link", {
      name: "Organization and subscription",
    });
    expect(subscriptionEvidence[0]?.getAttribute("href")).toBe(
      "#implementation-evidence-subscription",
    );
    expect(
      subscriptionEvidence.some((link) =>
        link.parentElement?.textContent?.includes("Prerequisite verified"),
      ),
    ).toBe(true);
    const incompleteSettingsEvidence = await screen.findAllByRole("link", {
      name: "Currency and tax settings",
    });
    expect(incompleteSettingsEvidence.length).toBeGreaterThan(0);
    expect(
      incompleteSettingsEvidence.every((link) =>
        link.parentElement?.textContent?.includes("Not verified"),
      ),
    ).toBe(true);
    const chartEvidenceLinks = screen.getAllByRole("link", {
      name: "Chart of accounts",
    });
    expect(chartEvidenceLinks[0]?.getAttribute("href")).toBe("#implementation-evidence-chart");
    expect(chartEvidenceLinks[0]?.parentElement?.textContent).toContain("Not verified");
    expect(await screen.findByText("General ledger")).toBeTruthy();
    expect(await screen.findByText("Receivables")).toBeTruthy();
    expect(screen.queryByText("Payables")).toBeNull();
    expect(calls).toHaveBeenCalledWith(
      "bmk_company_settings_get",
      expect.objectContaining({ t: "tenant-a", c: "company-a" }),
      "test-session",
      expect.any(AbortSignal),
    );
    expect(calls).toHaveBeenCalledWith(
      "bmk_my_entitlements",
      expect.objectContaining({ t: "tenant-a", c: "company-a" }),
      "test-session",
      expect.any(AbortSignal),
    );
    expect(calls).toHaveBeenCalledWith(
      "bmk_module_catalog",
      { t: "tenant-a" },
      "test-session",
      expect.any(AbortSignal),
    );

    fireEvent.click(screen.getByRole("button", { name: "Preview company chart" }));
    expect(await screen.findByText("Cash")).toBeTruthy();
    const verifiedChartEvidence = await screen.findAllByRole("link", {
      name: "Chart of accounts",
    });
    expect(verifiedChartEvidence.length).toBeGreaterThan(0);
    expect(
      verifiedChartEvidence.some((link) =>
        link.parentElement?.textContent?.includes("Prerequisite verified"),
      ),
    ).toBe(true);
    expect(calls).toHaveBeenCalledWith(
      "bmk_chart_workspace",
      expect.objectContaining({ t: "tenant-a", c: "company-a" }),
      "test-session",
      expect.any(AbortSignal),
    );
    expect(
      screen.queryByRole("button", { name: /save|install|activate|create account/i }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open configuration" }));
    expect(props.onConfiguration).toHaveBeenCalled();
  });

  it("keeps an empty chart unverified and verifies complete company settings", async () => {
    calls.mockImplementation((name) => {
      if (name === "bmk_company_settings_get")
        return Promise.resolve({
          ...settings("company-a", "AED"),
          tax_regime: "VAT",
          fiscal_calendar: "JAN-DEC",
        });
      if (name === "bmk_my_entitlements") return Promise.resolve(activeEntitlements);
      if (name === "bmk_module_catalog") return Promise.resolve(catalog);
      if (name === "bmk_chart_workspace") return Promise.resolve({ accounts: [] });
      return Promise.reject(new Error(`Unexpected RPC ${name}`));
    });

    render(<ImplementationCenter {...props} />);
    const completeSettingsEvidence = await screen.findAllByRole("link", {
      name: "Currency and tax settings",
    });
    expect(completeSettingsEvidence.length).toBeGreaterThan(0);
    expect(
      completeSettingsEvidence.some((link) =>
        link.parentElement?.textContent?.includes("Prerequisite verified"),
      ),
    ).toBe(true);
    expect(screen.getAllByRole("link", { name: "Chart of accounts" }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Preview company chart" }));
    expect(await screen.findByText("No accounts returned. Setup is not verified.")).toBeTruthy();
    const emptyChartEvidence = screen.getAllByRole("link", { name: "Chart of accounts" });
    expect(emptyChartEvidence.length).toBeGreaterThan(0);
    expect(
      emptyChartEvidence.every((link) => link.parentElement?.textContent?.includes("Not verified")),
    ).toBe(true);
  });

  it("shows proposed task dependencies and roles without inventing readiness or assignments", async () => {
    calls.mockImplementation((name) => {
      if (name === "bmk_company_settings_get") return Promise.resolve(settings("company-a", "AED"));
      if (name === "bmk_my_entitlements") return Promise.resolve(activeEntitlements);
      if (name === "bmk_module_catalog") return Promise.resolve(catalog);
      return Promise.reject(new Error(`Unexpected RPC ${name}`));
    });

    render(<ImplementationCenter {...props} />);
    const tasks = screen.getByRole("heading", {
      name: "Remaining implementation tasks",
    }).parentElement;
    expect(tasks?.textContent).toContain("Suggested order and accountable roles only");
    expect(tasks?.textContent).toContain("Suggested responsible roles (not assignments)");
    expect(tasks?.textContent).toContain("Data migration");
    expect(tasks?.textContent).toContain("Journal maker");
    expect(tasks?.textContent).toContain("Journal checker");
    expect(tasks?.textContent).toContain("Journal poster");
    const taskStatuses = Array.from(tasks?.querySelectorAll('[role="status"]') ?? []);
    expect(taskStatuses).toHaveLength(5);
    expect(taskStatuses.every((status) => status.textContent === "Not verified")).toBe(true);
    expect(tasks?.textContent).not.toContain("assigned to");
  });

  it("does not carry prior-company entitlements or chart data across a scope switch", async () => {
    let resolveChart!: (value: unknown) => void;
    const firstChart = new Promise((resolve) => {
      resolveChart = resolve;
    });
    calls.mockImplementation((name, args) => {
      const companyId = (args as { c?: string } | undefined)?.c;
      if (name === "bmk_company_settings_get")
        return Promise.resolve(
          settings(companyId ?? "", companyId === "company-a" ? "AED" : "USD"),
        );
      if (name === "bmk_my_entitlements")
        return Promise.resolve(
          companyId === "company-a"
            ? activeEntitlements
            : { managed: true, subscription_active: false, enabled_modules: [] },
        );
      if (name === "bmk_module_catalog") return Promise.resolve(catalog);
      if (name === "bmk_chart_workspace") return firstChart;
      return Promise.reject(new Error(`Unexpected RPC ${name}`));
    });

    const { rerender } = render(<ImplementationCenter {...props} />);
    expect(await screen.findByText("AED")).toBeTruthy();
    expect(await screen.findByText("General ledger")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview company chart" }));
    const signal = calls.mock.calls.find(([name]) => name === "bmk_chart_workspace")?.[3];
    rerender(
      <ImplementationCenter
        {...props}
        scope={{ ...scope, company_id: "company-b", company_name: "Company B" }}
      />,
    );

    expect(signal?.aborted).toBe(true);
    expect(screen.queryByText("General ledger")).toBeNull();
    await act(async () => {
      resolveChart({ accounts: [{ code: "100", name: "Prior chart" }] });
    });
    expect(await screen.findByText("USD")).toBeTruthy();
    expect(
      await screen.findByText(
        "The server does not confirm an active subscription for this company.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Prior chart")).toBeNull();
    expect(screen.queryByText("General ledger")).toBeNull();
    expect(screen.getByText("Company B")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Preview company chart" })).toBeTruthy();
  });

  it("keeps subscription evidence unknown and fails closed for malformed server contracts", async () => {
    calls.mockImplementation((name) => {
      if (name === "bmk_company_settings_get") return Promise.resolve(settings("company-a", "AED"));
      if (name === "bmk_my_entitlements")
        return Promise.resolve({
          managed: true,
          subscription_active: "true",
          enabled_modules: ["gl"],
        });
      if (name === "bmk_module_catalog") return Promise.resolve(catalog);
      return Promise.reject(new Error(`Unexpected RPC ${name}`));
    });
    render(<ImplementationCenter {...props} />);
    expect(
      await screen.findByText("Subscription status could not be verified from the server."),
    ).toBeTruthy();
    expect(
      screen.queryByText("The server confirms an active subscription for this company."),
    ).toBeNull();
  });

  it("presents Arabic RTL unknown evidence without requesting an unavailable chart", async () => {
    calls.mockRejectedValueOnce(new Error("Unavailable"));
    calls.mockRejectedValueOnce(new Error("Unavailable"));
    calls.mockRejectedValueOnce(new Error("Unavailable"));
    render(<ImplementationCenter {...props} arabic ledgerEnabled={false} />);
    await waitFor(() => expect(screen.queryByText("جارٍ التحقق من بيانات الخادم…")).toBeNull());
    expect(
      screen.getByRole("heading", { name: "مركز التنفيذ" }).closest("[dir]")?.getAttribute("dir"),
    ).toBe("rtl");
    expect(screen.getByText(/ترتيب مقترح وأدوار مسؤولة مقترحة فقط/)).toBeTruthy();
    expect(screen.getAllByText("غير متحقق منه").length).toBeGreaterThan(1);
    const subscriptionEvidenceLinks = screen.getAllByRole("link");
    expect(
      subscriptionEvidenceLinks.some(
        (link) =>
          link.getAttribute("href") === "#implementation-evidence-subscription" &&
          link.textContent?.includes("الشركة والاشتراك"),
      ),
    ).toBe(true);
    expect(screen.queryByRole("button", { name: "معاينة دليل الشركة" })).toBeNull();
    expect(calls.mock.calls.map(([name]) => name).sort()).toEqual([
      "bmk_company_settings_get",
      "bmk_module_catalog",
      "bmk_my_entitlements",
    ]);
  });

  it("does not offer the center before company entitlements are resolved", () => {
    expect(workspaceItems(null, [])).toEqual([]);
    expect(workspaceItems([], []).some(({ id }) => id === "implementation")).toBe(true);
  });
});
