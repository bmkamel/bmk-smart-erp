import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OpenItemsWorkspace } from "@/components/erp/OpenItemsWorkspace";
import { ModuleWorkspace } from "@/components/erp/ModuleWorkspace";
import type { Area } from "@/lib/bmk/areas";

const { callRpcMock } = vi.hoisted(() => ({ callRpcMock: vi.fn() }));
vi.mock("@/lib/bmk/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bmk/rpc")>();
  return { ...actual, callRpc: callRpcMock };
});

const scope = { tenant_id: "tenant", company_id: "company", branch_id: "branch" };
const accountId = "00000000-0000-4000-8000-000000000010";
const response = {
  oi_accounts: [{ id: accountId, code: "1200", name: "Receivables" }],
  items: [
    {
      id: "00000000-0000-4000-8000-000000000020",
      account_id: accountId,
      partner_type: "customer",
      partner_id: "00000000-0000-4000-8000-000000000021",
      entry_date: "2026-12-01",
      document_no: "INV-CUSTOMER",
      amount: "250.125",
      currency: "KWD",
      open: true,
    },
    {
      id: "00000000-0000-4000-8000-000000000030",
      account_id: accountId,
      partner_type: "supplier",
      partner_id: "00000000-0000-4000-8000-000000000031",
      entry_date: "2026-12-02",
      document_no: "BILL-SUPPLIER",
      amount: "-80",
      currency: "KWD",
      open: true,
    },
  ],
};
const openItemsArea: Area = {
  id: "receivables",
  module: "ar",
  section: "commercial",
  en: "Receivables",
  ar: "الذمم المدينة",
  views: ["bmk_open_items_workspace"],
  actions: ["bmk_clear_items"],
};

describe("open item workspace", () => {
  beforeEach(() => {
    callRpcMock.mockReset();
    callRpcMock.mockResolvedValue(response);
  });

  it("shows business rows for the area's partner type and exact currency totals", async () => {
    render(
      <OpenItemsWorkspace
        scope={scope}
        token="session-token"
        arabic={false}
        partnerKind="customer"
      />,
    );

    expect(await screen.findByText("INV-CUSTOMER")).toBeInTheDocument();
    expect(screen.queryByText("BILL-SUPPLIER")).not.toBeInTheDocument();
    expect(screen.getByText("KWD 250.125")).toBeInTheDocument();
    expect(callRpcMock).toHaveBeenCalledWith(
      "bmk_open_items_workspace",
      { t: "tenant", c: "company", p_account_id: null, p_only_open: true },
      "session-token",
      expect.any(AbortSignal),
    );
  });

  it("uses typed account and status filters rather than UUID or JSON text fields", async () => {
    render(
      <OpenItemsWorkspace
        scope={scope}
        token="session-token"
        arabic={false}
        partnerKind="customer"
      />,
    );
    await screen.findByText("INV-CUSTOMER");

    fireEvent.change(screen.getByRole("combobox", { name: "Control account" }), {
      target: { value: accountId },
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "Open items only" }));

    expect(callRpcMock).toHaveBeenLastCalledWith(
      "bmk_open_items_workspace",
      { t: "tenant", c: "company", p_account_id: accountId, p_only_open: false },
      "session-token",
      expect.any(AbortSignal),
    );
    expect(screen.queryByLabelText(/\(uuid\)/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/\(boolean\)/i)).not.toBeInTheDocument();
  });

  it("wires the typed list into the receivables module instead of the generic RPC form", async () => {
    render(
      <ModuleWorkspace
        area={openItemsArea}
        scope={scope}
        token="session-token"
        arabic={false}
        onNavigate={vi.fn()}
      />,
    );

    expect(await screen.findByRole("heading", { name: "Open items" })).toBeInTheDocument();
    expect(await screen.findByText("INV-CUSTOMER")).toBeInTheDocument();
    expect(screen.queryByLabelText(/p_account_id/i)).not.toBeInTheDocument();
    expect(callRpcMock.mock.calls.length).toBeGreaterThan(0);
    expect(callRpcMock.mock.calls.every(([name]) => name === "bmk_open_items_workspace")).toBe(
      true,
    );
  });
});
