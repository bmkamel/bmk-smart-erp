import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OrganizationAdministrationWorkspace } from "@/components/erp/OrganizationAdministrationWorkspace";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const tenantId = "11111111-aaaa-4111-8111-111111111111";
const groupId = "22222222-aaaa-4222-8222-222222222222";
const companyId = "33333333-aaaa-4333-8333-333333333333";
const overview = {
  subscription_active: true,
  group_default_country: "AE",
  presentation_currency: "AED",
  groups: [{ id: groupId, code: "GRP", name: "Holding" }],
  modules: [{ code: "gl", name: "General ledger", category: "Finance" }],
  companies: [],
};
const referenceLists = {
  countries: [
    { code: "AE", name_en: "United Arab Emirates", name_ar: "الإمارات", default_currency: "AED" },
    { code: "US", name_en: "United States", name_ar: "الولايات المتحدة", default_currency: "USD" },
  ],
  currencies: [
    { code: "AED", name_en: "UAE dirham", name_ar: "درهم إماراتي", decimals: 2 },
    { code: "USD", name_en: "US dollar", name_ar: "دولار أمريكي", decimals: 2 },
  ],
  modules: [],
};

describe("organization administration workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_group_overview") return Promise.resolve(overview);
      if (name === "bmk_reference_lists") return Promise.resolve(referenceLists);
      if (name === "bmk_group_create_company") return Promise.resolve(companyId);
      if (name === "bmk_seed_accounts") return Promise.resolve(11);
      if (name === "bmk_setup_fiscal_year")
        return Promise.resolve("44444444-aaaa-4444-8444-444444444444");
      return Promise.resolve(undefined);
    });
  });

  it("defaults company currency from its selected country and preserves a manual override", async () => {
    render(
      <OrganizationAdministrationWorkspace tenantId={tenantId} token="token" arabic={false} />,
    );
    await screen.findByRole("combobox", { name: "Base currency" });
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Base currency" })).toHaveValue("AED"),
    );

    fireEvent.change(screen.getByLabelText("Company code"), { target: { value: "ACME-01" } });
    fireEvent.change(screen.getByLabelText("Company legal name"), {
      target: { value: "Acme Trading" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Country code" }), {
      target: { value: "US" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Base currency" })).toHaveValue("USD"),
    );

    const currency = screen.getByRole("combobox", { name: "Base currency" });
    fireEvent.change(currency, { target: { value: "AED" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Country code" }), {
      target: { value: "AE" },
    });
    fireEvent.change(screen.getByRole("combobox", { name: "Country code" }), {
      target: { value: "US" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("combobox", { name: "Base currency" })).toHaveValue("AED");
  });

  it("provisions a company, seeds the starter chart, creates fiscal periods and saves legal settings", async () => {
    render(
      <OrganizationAdministrationWorkspace tenantId={tenantId} token="token" arabic={false} />,
    );
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_group_overview",
        { t: tenantId },
        "token",
        expect.any(AbortSignal),
      ),
    );
    expect(
      await screen.findByRole("heading", { name: "Group administration" }),
    ).toBeInTheDocument();
    await screen.findByRole("combobox", { name: "Base currency" });
    fireEvent.change(screen.getByRole("combobox", { name: "Base currency" }), {
      target: { value: "USD" },
    });
    fireEvent.change(screen.getByLabelText("Company code"), { target: { value: "ACME-01" } });
    fireEvent.change(screen.getByLabelText("Company legal name"), {
      target: { value: "Acme Trading" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Create and continue setup" }));
    await screen.findByText(new RegExp(`ACME-01 · ${companyId}`));
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_group_create_company",
      {
        t: tenantId,
        p_group_id: groupId,
        p_code: "ACME-01",
        p_name: "Acme Trading",
        p_currency: "USD",
        p_branch_code: "MAIN",
        p_branch_name: "Head Office",
      },
      "token",
    );

    fireEvent.click(screen.getByRole("button", { name: "Install starter chart" }));
    await screen.findByText(/Starter chart setup completed/);
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_seed_accounts",
      { t: tenantId, c: companyId },
      "token",
    );

    fireEvent.click(screen.getByRole("button", { name: "Create fiscal year and periods" }));
    await screen.findByText("Fiscal year and open monthly periods created.");
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_setup_fiscal_year",
      expect.objectContaining({
        t: tenantId,
        c: companyId,
        year_code: String(new Date().getFullYear()),
      }),
      "token",
    );

    fireEvent.click(screen.getByRole("button", { name: "Save company settings" }));
    expect(await screen.findByText(/Company setup completed/)).toBeInTheDocument();
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_set_company_settings",
      expect.objectContaining({
        t: tenantId,
        c: companyId,
        p_country: "AE",
      }),
      "token",
    );
  });

  it("shows company records and distinguishes user invitations from email delivery", async () => {
    callRpcMock.mockImplementation((name: string) =>
      Promise.resolve(
        name === "bmk_group_overview"
          ? {
              ...overview,
              companies: [
                {
                  id: companyId,
                  code: "ACME-01",
                  name: "Acme Trading",
                  base_currency: "AED",
                  country_code: "AE",
                  tax_regime: "VAT",
                  disabled_modules: [],
                },
              ],
            }
          : name === "bmk_company_settings_get"
            ? {
                company_id: companyId,
                country_code: "AE",
                tax_regime: "VAT",
                fiscal_calendar: "JAN-DEC",
              }
            : "invite-1",
      ),
    );
    render(
      <OrganizationAdministrationWorkspace tenantId={tenantId} token="token" arabic={false} />,
    );
    await screen.findByText("Acme Trading");
    fireEvent.click(screen.getByRole("button", { name: "Company settings and access" }));
    await screen.findByText(/current invite API records access and sends no email/i);
    fireEvent.change(screen.getByLabelText("Invite by email"), {
      target: { value: "finance@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create access invite" }));
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_invite_admin",
        {
          t: tenantId,
          p_email: "finance@example.com",
          p_role: "company_admin",
          p_company_id: companyId,
        },
        "token",
      ),
    );
  });

  it("does not display a late group response after switching tenant scope", async () => {
    const otherTenantId = "55555555-aaaa-4555-8555-555555555555";
    let resolveOldScope!: (value: unknown) => void;
    const oldResponse = new Promise<unknown>((resolve) => {
      resolveOldScope = resolve;
    });
    callRpcMock.mockImplementation((name: string, args: { t?: string }) => {
      if (name !== "bmk_group_overview") return Promise.resolve(undefined);
      if (args.t === tenantId) return oldResponse;
      return Promise.resolve({
        ...overview,
        companies: [
          {
            id: companyId,
            code: "B-COMPANY",
            name: "Tenant B Company",
            base_currency: "AED",
            country_code: "AE",
            tax_regime: "VAT",
            disabled_modules: [],
          },
        ],
      });
    });
    const view = render(
      <OrganizationAdministrationWorkspace tenantId={tenantId} token="token-a" arabic={false} />,
    );
    view.rerender(
      <OrganizationAdministrationWorkspace
        tenantId={otherTenantId}
        token="token-b"
        arabic={false}
      />,
    );

    expect(await screen.findByText("Tenant B Company")).toBeInTheDocument();
    resolveOldScope({
      ...overview,
      companies: [
        {
          id: "66666666-aaaa-4666-8666-666666666666",
          code: "A-COMPANY",
          name: "Tenant A Company",
          base_currency: "AED",
          country_code: "AE",
          tax_regime: "VAT",
          disabled_modules: [],
        },
      ],
    });
    await waitFor(() => expect(screen.queryByText("Tenant A Company")).not.toBeInTheDocument());
    expect(screen.getByText("Tenant B Company")).toBeInTheDocument();
  });
  it("clears a setup draft when the tenant or identity token changes", async () => {
    const { rerender } = render(
      <OrganizationAdministrationWorkspace tenantId={tenantId} token="token" arabic={false} />,
    );
    await screen.findByRole("combobox", { name: "Base currency" });
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Base currency" })).toHaveValue("AED"),
    );
    fireEvent.change(screen.getByLabelText("Company code"), { target: { value: "ACME-01" } });
    fireEvent.change(screen.getByLabelText("Company legal name"), {
      target: { value: "Acme Trading" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Create and continue setup" }));
    expect(await screen.findByText(new RegExp(`ACME-01 · ${companyId}`))).toBeInTheDocument();

    rerender(
      <OrganizationAdministrationWorkspace
        tenantId={tenantId}
        token="replacement-token"
        arabic={false}
      />,
    );
    expect(screen.queryByText(new RegExp(`ACME-01 · ${companyId}`))).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Install starter chart" })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_group_overview",
        { t: tenantId },
        "replacement-token",
        expect.any(AbortSignal),
      ),
    );

    const otherTenant = "99999999-aaaa-4999-8999-999999999999";
    rerender(
      <OrganizationAdministrationWorkspace
        tenantId={otherTenant}
        token="replacement-token"
        arabic={false}
      />,
    );
    expect(screen.queryByText(new RegExp(`ACME-01 · ${companyId}`))).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Install starter chart" })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(callRpcMock).toHaveBeenCalledWith(
        "bmk_group_overview",
        { t: otherTenant },
        "replacement-token",
        expect.any(AbortSignal),
      ),
    );
  });
});
