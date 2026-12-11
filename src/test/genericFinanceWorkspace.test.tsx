import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

describe("generic finance workspace safeguards", () => {
  beforeEach(() => callRpcMock.mockResolvedValue([]));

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
});
