import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ModuleWorkspace } from "@/components/erp/ModuleWorkspace";
import type { Area } from "@/lib/bmk/areas";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));

vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = { tenant_id: "tenant", company_id: "company", branch_id: "branch" };
const area: Area = {
  id: "receivables",
  module: "ar",
  section: "commercial",
  en: "Receivables",
  ar: "الذمم المدينة",
  views: ["bmk_reference_lists"],
  actions: ["bmk_save_customer", "bmk_save_ar_invoice", "bmk_post_ar_invoice", "bmk_clear_items"],
};
const reportArea: Area = {
  id: "reports",
  module: "gl",
  section: "financials",
  en: "Reports",
  ar: "التقارير",
  views: ["bmk_financial_statements"],
  actions: ["bmk_setup_fiscal_year", "bmk_close_fiscal_year"],
};
const procurementArea: Area = {
  id: "procurement",
  module: "procurement",
  section: "commercial",
  en: "Procurement",
  ar: "المشتريات",
  views: ["bmk_procurement_workspace"],
  actions: ["bmk_save_po", "bmk_approve_po", "bmk_receive_po", "bmk_invoice_po"],
};

describe("generic finance workspace safeguards", () => {
  beforeEach(() => callRpcMock.mockResolvedValue([]));

  it("hides the previous company records while the new scope loads", async () => {
    const companyA = { tenant_id: "tenant", company_id: "company-a", branch_id: "branch-a" };
    const companyB = { tenant_id: "tenant", company_id: "company-b", branch_id: "branch-b" };
    callRpcMock.mockResolvedValueOnce([{ name_en: "Company A private record" }]);
    const { rerender } = render(
      <ModuleWorkspace
        area={area}
        scope={companyA}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );

    expect(await screen.findByText("Company A private record")).toBeInTheDocument();

    callRpcMock.mockReturnValueOnce(new Promise<unknown>(() => {}));
    rerender(
      <ModuleWorkspace
        area={area}
        scope={companyB}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );

    expect(screen.queryByText("Company A private record")).not.toBeInTheDocument();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("ignores a late response from the previous company after the new scope loads", async () => {
    const companyA = { tenant_id: "tenant", company_id: "company-a", branch_id: "branch-a" };
    const companyB = { tenant_id: "tenant", company_id: "company-b", branch_id: "branch-b" };
    let resolveCompanyA!: (data: unknown) => void;
    const oldScopeResponse = new Promise<unknown>((resolve) => {
      resolveCompanyA = resolve;
    });
    callRpcMock.mockImplementation((_name, args) =>
      args?.company_id === "company-a"
        ? oldScopeResponse
        : Promise.resolve([{ name_en: "Company B private record" }]),
    );

    const { rerender } = render(
      <ModuleWorkspace
        area={area}
        scope={companyA}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );
    await waitFor(() => expect(callRpcMock).toHaveBeenCalled());

    rerender(
      <ModuleWorkspace
        area={area}
        scope={companyB}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );
    expect(await screen.findByText("Company B private record")).toBeInTheDocument();

    await act(async () => {
      resolveCompanyA([{ name_en: "Company A late private record" }]);
    });
    expect(screen.getByText("Company B private record")).toBeInTheDocument();
    expect(screen.queryByText("Company A late private record")).not.toBeInTheDocument();
  });

  it("keeps financial posting actions out of JSON forms and routes to AR", async () => {
    const onNavigate = vi.fn();
    render(
      <ModuleWorkspace
        area={area}
        scope={scope}
        token="token"
        arabic={false}
        onNavigate={onNavigate}
      />,
    );

    const action = screen.getByRole("combobox", { name: "Action" });
    const options = within(action)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toContain("Save customer");
    expect(options).not.toContain("Save ar invoice");
    expect(options).not.toContain("Post ar invoice");
    expect(options).not.toContain("Clear items");

    fireEvent.click(screen.getByRole("button", { name: "Open customer invoices" }));
    expect(onNavigate).toHaveBeenCalledWith("ar");
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_reference_lists",
        {},
        "token",
        expect.any(AbortSignal),
      ),
    );
  });

  it("does not offer legacy year close until migration 0051 is explicitly verified", () => {
    render(
      <ModuleWorkspace
        area={reportArea}
        scope={scope}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );
    const action = screen.getByRole("combobox", { name: "Action" });
    const options = within(action)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toContain("Setup fiscal year");
    expect(options).not.toContain("Close fiscal year");
    expect(
      screen.getByText(/year close is unavailable until deployment confirms migration 0051/i),
    ).toBeInTheDocument();
  });

  it("keeps PO draft creation but hides approval, receipt and invoice until migration 0054", async () => {
    render(
      <ModuleWorkspace
        area={procurementArea}
        scope={scope}
        token="token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );
    const action = screen.getByRole("combobox", { name: "Action" });
    const options = within(action)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(options).toContain("Save po");
    expect(options).not.toContain("Approve po");
    expect(options).not.toContain("Receive po");
    expect(options).not.toContain("Invoice po");
    expect(
      screen.getByText(/order approval, fulfillment, and invoicing are unavailable/i),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_procurement_workspace",
        { t: "tenant", c: "company", b: "branch" },
        "token",
        expect.any(AbortSignal),
      ),
    );
  });
});
