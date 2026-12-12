import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConfigurationCenter } from "@/components/erp/ConfigurationCenter";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = {
  tenant_id: "tenant-one",
  company_id: "company-one",
  branch_id: "branch-one",
  company_name: "Company One",
};

describe("company configuration scope", () => {
  it("fails closed when settings are returned for a different company", async () => {
    callRpcMock.mockImplementation((name: string) => {
      if (name === "bmk_company_settings_get") {
        return Promise.resolve({
          company_id: "company-two",
          base_currency: "AED",
          country_code: null,
          tax_regime: null,
          fiscal_calendar: null,
          group_default_country: null,
          group_presentation_currency: null,
        });
      }
      if (name === "bmk_reference_lists") {
        return Promise.resolve({ countries: [], currencies: [] });
      }
      if (name === "bmk_numbering_workspace") {
        return Promise.resolve({ schemes: [] });
      }
      return Promise.resolve(null);
    });

    render(
      <ConfigurationCenter
        scope={scope}
        token="session-token"
        arabic={false}
        onNavigate={vi.fn()}
        destinations={[]}
      />,
    );

    expect(
      await screen.findByText("Configuration could not be loaded. Retry."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Company localization")).not.toBeInTheDocument();
  });
});
