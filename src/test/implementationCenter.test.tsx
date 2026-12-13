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
});
afterEach(cleanup);

describe("read-only Implementation Center", () => {
  it("uses verified company settings, and only reads the selected chart when asked", async () => {
    calls.mockResolvedValueOnce(settings("company-a", "AED")).mockResolvedValueOnce({
      accounts: [{ code: "100", name: "Cash" }],
      management_enabled: true,
    });
    render(<ImplementationCenter {...props} />);
    expect(await screen.findByText("AED")).toBeTruthy();
    expect(calls).toHaveBeenCalledTimes(1);
    expect(calls).toHaveBeenNthCalledWith(
      1,
      "bmk_company_settings_get",
      expect.objectContaining({ t: "tenant-a", c: "company-a" }),
      "test-session",
      expect.any(AbortSignal),
    );
    fireEvent.click(screen.getByRole("button", { name: "Preview company chart" }));
    expect(await screen.findByText("Cash")).toBeTruthy();
    expect(calls).toHaveBeenNthCalledWith(
      2,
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

  it("clears the preview on company switch and rejects late or mismatched evidence", async () => {
    let resolveChart!: (value: unknown) => void;
    const firstChart = new Promise((resolve) => {
      resolveChart = resolve;
    });
    calls
      .mockResolvedValueOnce(settings("company-a", "AED"))
      .mockReturnValueOnce(firstChart)
      .mockResolvedValueOnce(settings("company-a", "SECRET-OTHER-COMPANY"));
    const { rerender } = render(<ImplementationCenter {...props} />);
    expect(await screen.findByText("AED")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview company chart" }));
    const signal = calls.mock.calls[1]?.[3];
    rerender(
      <ImplementationCenter
        {...props}
        scope={{ ...scope, company_id: "company-b", company_name: "Company B" }}
      />,
    );
    expect(signal?.aborted).toBe(true);
    expect(screen.queryByText("AED")).toBeNull();
    await act(async () => {
      resolveChart({ accounts: [{ code: "100", name: "Prior chart" }] });
    });
    await waitFor(() => expect(screen.queryByText("Checking server evidence…")).toBeNull());
    expect(screen.queryByText("Prior chart")).toBeNull();
    expect(screen.queryByText("SECRET-OTHER-COMPANY")).toBeNull();
    expect(screen.getByText("Company B")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Preview company chart" })).toBeTruthy();
  });

  it("presents Arabic RTL unknown evidence without requesting an unavailable chart", async () => {
    calls.mockRejectedValueOnce(new Error("Unavailable"));
    render(<ImplementationCenter {...props} arabic ledgerEnabled={false} />);
    await waitFor(() => expect(screen.queryByText("جارٍ التحقق من بيانات الخادم…")).toBeNull());
    expect(
      screen.getByRole("heading", { name: "مركز التنفيذ" }).closest("[dir]")?.getAttribute("dir"),
    ).toBe("rtl");
    expect(screen.getAllByText("غير متحقق منه").length).toBeGreaterThan(1);
    expect(screen.queryByRole("button", { name: "معاينة دليل الشركة" })).toBeNull();
    expect(calls).toHaveBeenCalledTimes(1);
  });

  it("does not offer the center before company entitlements are resolved", () => {
    expect(workspaceItems(null, [])).toEqual([]);
    expect(workspaceItems([], []).some(({ id }) => id === "implementation")).toBe(true);
  });
});
