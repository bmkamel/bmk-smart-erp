import { act, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ModuleAdmin } from "@/components/erp/ModuleWorkspace";
import type { CompanyEntitlements, ModuleCatalog } from "@/lib/bmk/moduleActivation";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const catalog: ModuleCatalog = {
  is_trial: false,
  modules: [
    { code: "gl", name: "Ledger", category: "Finance", enabled: true },
    { code: "ap", name: "Payables", category: "Finance", enabled: true },
    { code: "hr", name: "HR", category: "People", enabled: false },
  ],
};
const companyOne: CompanyEntitlements = {
  managed: true,
  subscription_active: true,
  enabled_modules: ["gl"],
};
const companyTwo: CompanyEntitlements = {
  managed: true,
  subscription_active: true,
  enabled_modules: ["ap"],
};
const scope = { tenant_id: "tenant", company_id: "company-one", branch_id: "branch" };

describe("company module administration", () => {
  it("loads company-specific choices and discards a stale response after a scope switch", async () => {
    const resolveEntitlements = new Map<
      string,
      (value: CompanyEntitlements) => void
    >();
    callRpcMock.mockImplementation((name: string, args: Record<string, unknown>) => {
      if (name === "bmk_module_catalog") return Promise.resolve(catalog);
      return new Promise<CompanyEntitlements>((resolve) => {
        resolveEntitlements.set(String(args.c), resolve);
      });
    });

    const { rerender } = render(
      <ModuleAdmin
        scope={scope}
        token="token"
        arabic={false}
        onSaved={vi.fn()}
      />,
    );
    await waitFor(() => expect(resolveEntitlements.has("company-one")).toBe(true));

    rerender(
      <ModuleAdmin
        scope={{ ...scope, company_id: "company-two" }}
        token="token"
        arabic={false}
        onSaved={vi.fn()}
      />,
    );
    await waitFor(() => expect(resolveEntitlements.has("company-two")).toBe(true));
    await act(async () => resolveEntitlements.get("company-two")?.(companyTwo));

    await waitFor(() => {
      const choices = screen.getAllByRole("checkbox") as HTMLInputElement[];
      expect(choices[0]?.checked).toBe(false);
      expect(choices[1]?.checked).toBe(true);
      expect(choices[2]?.disabled).toBe(true);
    });

    await act(async () => resolveEntitlements.get("company-one")?.(companyOne));
    const choices = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(choices[0]?.checked).toBe(false);
    expect(choices[1]?.checked).toBe(true);
  });
});
