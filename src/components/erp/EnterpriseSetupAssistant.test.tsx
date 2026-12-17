// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { EnterpriseSetupAssistant } from "@/components/erp/EnterpriseSetupAssistant";
import { callRpc } from "@/lib/bmk/rpc";
vi.mock("@/lib/bmk/rpc", () => ({ callRpc: vi.fn() }));
const ref = {
  countries: [
    { code: "AE", name_en: "UAE", name_ar: "الإمارات", default_currency: "AED" },
    { code: "US", name_en: "United States", name_ar: "الولايات المتحدة", default_currency: "USD" },
  ],
  currencies: [
    { code: "AED", decimals: 2, name_en: "Dirham", name_ar: "درهم" },
    { code: "USD", decimals: 2, name_en: "US dollar", name_ar: "دولار أمريكي" },
  ],
  modules: [
    { code: "gl", name: "General Ledger" },
    { code: "fixed_assets", name: "Fixed Assets" },
    { code: "sales", name: "Sales" },
  ],
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
test("real catalog, missing dependency, approval preview and edit without write", async () => {
  vi.mocked(callRpc).mockResolvedValue(ref);
  render(<EnterpriseSetupAssistant token="test" tenantId="tenant-test" arabic={false} />);
  fireEvent.change(await screen.findByLabelText("Country"), { target: { value: "AE" } });
  expect((screen.getByLabelText("Operating currency") as HTMLSelectElement).value).toBe("AED");
  fireEvent.change(screen.getByLabelText("Entity code"), { target: { value: "AE01" } });
  fireEvent.change(screen.getByLabelText("Legal entity name"), { target: { value: "BMK Gulf" } });
  fireEvent.change(screen.getByLabelText("Setup profile"), { target: { value: "professional" } });
  fireEvent.click(screen.getByLabelText("Fixed Assets"));
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
  expect(screen.queryByText("2 of 2 · Approval preview")).toBeNull();
  fireEvent.click(screen.getByLabelText("General Ledger"));
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
  expect(screen.getByText("2 of 2 · Approval preview")).toBeTruthy();
  expect(
    screen.getByText(
      "The central module catalog does not provide complete dependency metadata. This order includes only known dependencies and is not sufficient to approve an implementation plan.",
    ),
  ).toBeTruthy();
  expect(screen.getByRole("link").getAttribute("href")).toBe("#implementation-evidence");
  expect(screen.getAllByRole("list")[2]?.textContent).toBe("General LedgerFixed Assets");
  expect(screen.getAllByRole("list")[1]?.textContent).toContain("AE01 · BMK Gulf · AE · AED");
  fireEvent.click(screen.getByRole("button", { name: "Edit draft" }));
  expect((screen.getByLabelText("Setup profile") as HTMLSelectElement).value).toBe("professional");
  expect(vi.mocked(callRpc).mock.calls.map(([name]) => name)).toEqual(["bmk_reference_lists"]);
});

test("orders dependencies from a complete catalog graph and blocks missing prerequisites", async () => {
  const dynamicRef = {
    ...ref,
    modules: [
      { code: "gl", name: "General Ledger", dependencies: [] },
      { code: "inventory", name: "Inventory", dependencies: ["gl"] },
      { code: "consolidation", name: "Consolidation", dependencies: ["inventory"] },
    ],
  };
  vi.mocked(callRpc).mockResolvedValue(dynamicRef);
  render(<EnterpriseSetupAssistant token="test" tenantId="tenant-test" arabic={false} />);
  fireEvent.change(await screen.findByLabelText("Country"), { target: { value: "AE" } });
  fireEvent.change(screen.getByLabelText("Entity code"), { target: { value: "AE01" } });
  fireEvent.change(screen.getByLabelText("Legal entity name"), { target: { value: "BMK Gulf" } });
  fireEvent.click(screen.getByLabelText("Consolidation"));
  fireEvent.click(screen.getByLabelText("General Ledger"));
  fireEvent.click(screen.getByLabelText("Inventory"));
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));

  expect(
    screen.getByText(
      "Dependencies were ordered from the complete active module catalog. Review the proposed prerequisites before implementation approval.",
    ),
  ).toBeTruthy();
  expect(screen.getAllByRole("list")[2]?.textContent).toBe("General LedgerInventoryConsolidation");

  fireEvent.click(screen.getByRole("button", { name: "Edit draft" }));
  fireEvent.click(screen.getByLabelText("General Ledger"));
  fireEvent.click(screen.getByLabelText("Inventory"));
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
  const missingDependencies = screen
    .getAllByRole("listitem")
    .map((item) => item.textContent?.replace(/\s+/g, " ").trim());
  expect(missingDependencies).toContain("Consolidation: plan first Inventory");
  expect(missingDependencies).toContain("Inventory: plan first General Ledger");
});

test("catalog errors are not ready and Arabic drafts can explicitly defer GL", async () => {
  vi.mocked(callRpc).mockRejectedValueOnce(new Error("catalog missing")).mockResolvedValueOnce(ref);
  const { unmount } = render(
    <EnterpriseSetupAssistant token="actor" tenantId="tenant-test" arabic />,
  );
  expect(
    await screen.findByText(
      "تُحذف التعديلات غير المحفوظة عند إغلاق المساعد أو تغيير نطاق المستأجر. يمكنك حفظ المقترح واستئنافه لاحقاً؛ الحفظ لا يعتمد الخطة ولا يطبّقها.",
    ),
  ).toBeTruthy();
  await screen.findByText("تعذّر التحقق من كتالوج الإعداد.");
  fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
  const country = await screen.findByLabelText("الدولة");
  expect(
    screen.getByText("هذه الاختيارات مستقلة عن الاشتراك ولا تمنح صلاحية الوصول."),
  ).toBeTruthy();
  fireEvent.change(country, { target: { value: "AE" } });
  fireEvent.change(screen.getByLabelText("رمز الكيان"), { target: { value: "AE01" } });
  fireEvent.change(screen.getByLabelText("اسم الكيان القانوني"), { target: { value: "شركة ألف" } });
  fireEvent.change(screen.getByLabelText("خطة المحاسبة"), { target: { value: "deferred" } });
  fireEvent.click(screen.getByLabelText("المبيعات"));
  fireEvent.click(screen.getByRole("button", { name: "مراجعة المسودة" }));
  expect(screen.getByText("٢ من ٢ · معاينة قبل الاعتماد")).toBeTruthy();
  expect(
    screen.getByText(
      "لا يوفّر كتالوج الوحدات المركزي حالياً بيانات التبعيات كاملة. يعرض هذا الترتيب التبعيات المعروفة فقط، ولا يكفي لاعتماد خطة التطبيق.",
    ),
  ).toBeTruthy();
  expect(screen.getByText("هذا مقترح، وليس اعتماداً أو دليلاً على الجاهزية.")).toBeTruthy();
  unmount();
  vi.mocked(callRpc).mockResolvedValue(ref);
  render(<EnterpriseSetupAssistant token="other" tenantId="tenant-test" arabic />);
  await waitFor(() =>
    expect((screen.getByLabelText("الدولة") as HTMLSelectElement).value).toBe(""),
  );
});

test("group planning captures independent country, currency and framework per entity and rejects duplicate codes", async () => {
  vi.mocked(callRpc).mockResolvedValue(ref);
  render(<EnterpriseSetupAssistant token="group" tenantId="tenant-test" arabic={false} />);
  fireEvent.change(await screen.findByLabelText("Setup profile"), {
    target: { value: "enterprise" },
  });
  fireEvent.change(await screen.findByLabelText("Planned hierarchy"), {
    target: { value: "group" },
  });
  fireEvent.change(screen.getAllByLabelText("Entity code")[0]!, {
    target: { value: "AE01" },
  });
  fireEvent.change(screen.getAllByLabelText("Legal entity name")[0]!, {
    target: { value: "Gulf Holding" },
  });
  fireEvent.change(screen.getAllByLabelText("Country")[0]!, { target: { value: "AE" } });
  fireEvent.click(screen.getByRole("button", { name: "Add legal entity" }));
  fireEvent.change(screen.getAllByLabelText("Entity code")[1]!, {
    target: { value: "AE01" },
  });
  fireEvent.change(screen.getAllByLabelText("Legal entity name")[1]!, {
    target: { value: "US Operations" },
  });
  fireEvent.change(screen.getAllByLabelText("Country")[1]!, { target: { value: "US" } });
  expect((screen.getAllByLabelText("Operating currency")[1] as HTMLSelectElement).value).toBe(
    "USD",
  );
  expect((screen.getAllByLabelText("Parent legal entity")[1] as HTMLSelectElement).value).toBe(
    "AE01",
  );
  fireEvent.change(screen.getAllByLabelText("Accounting framework for this entity")[1]!, {
    target: { value: "us_gaap" },
  });
  fireEvent.click(screen.getByLabelText("Sales"));
  fireEvent.change(screen.getAllByLabelText("Parent legal entity")[0]!, {
    target: { value: "AE01" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
  expect(screen.getByText("Entity codes and names must be unique.")).toBeTruthy();
  expect(
    screen.getByText(
      "A group must have one top-level entity, valid parent links and no hierarchy cycles.",
    ),
  ).toBeTruthy();
  fireEvent.change(screen.getAllByLabelText("Parent legal entity")[0]!, {
    target: { value: "" },
  });
  fireEvent.change(screen.getAllByLabelText("Entity code")[1]!, {
    target: { value: "US01" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
  expect(screen.getAllByRole("list")[1]?.textContent).toContain(
    "US01 · US Operations · US · USD · US GAAP",
  );
  expect(vi.mocked(callRpc).mock.calls.map(([name]) => name)).toEqual(["bmk_reference_lists"]);
});

const savedDraft = {
  id: "4e11b8d9-58a1-47db-b99e-7a465b919887",
  version: 1,
  payload: {
    profile: "enterprise",
    structure: "group",
    industry: "services",
    size: "medium",
    entities: [
      {
        code: "ROOT",
        name: "Gulf Holding",
        parentCode: "",
        country: "AE",
        currency: "AED",
        accountingFramework: "ifrs",
        frameworkDetails: "",
      },
    ],
    accounting: "existing",
    migration: "none",
    modules: ["gl"],
  },
  updated_at: "2026-12-16T12:00:00+00:00",
  expires_at: "2027-01-15T12:00:00+00:00",
};

test("saves a valid proposal through the active tenant scope without approving it", async () => {
  vi.mocked(callRpc).mockResolvedValueOnce(ref).mockResolvedValueOnce(savedDraft);
  render(<EnterpriseSetupAssistant token="test" tenantId="tenant-a" arabic={false} />);
  fireEvent.change(await screen.findByLabelText("Country"), { target: { value: "AE" } });
  fireEvent.change(screen.getByLabelText("Entity code"), { target: { value: "AE01" } });
  fireEvent.change(screen.getByLabelText("Legal entity name"), { target: { value: "BMK Gulf" } });
  fireEvent.click(screen.getByLabelText("General Ledger"));
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
  expect(
    screen.getByText("This is a proposal, not approval or evidence of readiness."),
  ).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Save proposal" }));
  expect(
    await screen.findByText("Draft saved. It remains a proposal and was not applied."),
  ).toBeTruthy();
  expect(callRpc).toHaveBeenNthCalledWith(
    2,
    "bmk_setup_draft_save",
    expect.objectContaining({ t: "tenant-a", p_id: null, p_expected_version: null }),
    "test",
    undefined,
  );
});

test("resumes only the server-returned draft and keeps it a proposal", async () => {
  vi.mocked(callRpc).mockResolvedValueOnce(ref).mockResolvedValueOnce([savedDraft]);
  render(<EnterpriseSetupAssistant token="test" tenantId="tenant-a" arabic={false} />);
  fireEvent.click(await screen.findByRole("button", { name: "Load saved drafts" }));
  fireEvent.click(await screen.findByRole("button", { name: "Resume saved proposal" }));

  expect((screen.getByLabelText("Entity code") as HTMLInputElement).value).toBe("ROOT");
  expect((screen.getByLabelText("Legal entity name") as HTMLInputElement).value).toBe(
    "Gulf Holding",
  );
  expect(screen.getByText("Saved proposal resumed. Review it before saving changes.")).toBeTruthy();
  expect(callRpc).toHaveBeenNthCalledWith(
    2,
    "bmk_setup_draft_list",
    { t: "tenant-a" },
    "test",
    undefined,
  );
});

test("authorization or migration errors do not fall back to browser storage", async () => {
  vi.mocked(callRpc).mockResolvedValueOnce(ref).mockRejectedValueOnce(new Error("denied"));
  render(<EnterpriseSetupAssistant token="test" tenantId="tenant-b" arabic={false} />);
  fireEvent.click(await screen.findByRole("button", { name: "Load saved drafts" }));
  expect(
    await screen.findByText(
      "Saved drafts are unavailable for this account or server version. Nothing was saved locally.",
    ),
  ).toBeTruthy();
  expect(callRpc).toHaveBeenNthCalledWith(
    2,
    "bmk_setup_draft_list",
    { t: "tenant-b" },
    "test",
    undefined,
  );
});

test("stale version conflicts never overwrite the saved proposal", async () => {
  vi.mocked(callRpc)
    .mockResolvedValueOnce(ref)
    .mockResolvedValueOnce(savedDraft)
    .mockRejectedValueOnce(new Error("stale version"));

  render(<EnterpriseSetupAssistant token="test" tenantId="tenant-a" arabic={false} />);
  fireEvent.change(await screen.findByLabelText("Country"), { target: { value: "AE" } });
  fireEvent.change(screen.getByLabelText("Entity code"), { target: { value: "AE01" } });
  fireEvent.change(screen.getByLabelText("Legal entity name"), { target: { value: "BMK Gulf" } });
  fireEvent.click(screen.getByLabelText("General Ledger"));
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
  fireEvent.click(screen.getByRole("button", { name: "Save proposal" }));
  await screen.findByText("Draft saved. It remains a proposal and was not applied.");

  fireEvent.click(screen.getByRole("button", { name: "Edit draft" }));
  fireEvent.change(screen.getByLabelText("Legal entity name"), {
    target: { value: "Changed after another editor saved" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
  fireEvent.click(screen.getByRole("button", { name: "Save proposal" }));

  expect(
    await screen.findByText(
      "The draft could not be saved. Reload saved proposals in case another editor changed it. This plan remains unapplied.",
    ),
  ).toBeTruthy();
  expect(callRpc).toHaveBeenNthCalledWith(
    3,
    "bmk_setup_draft_save",
    expect.objectContaining({
      t: "tenant-a",
      p_id: savedDraft.id,
      p_expected_version: savedDraft.version,
    }),
    "test",
    undefined,
  );
  fireEvent.click(screen.getByRole("button", { name: "Edit draft" }));
  expect((screen.getByLabelText("Legal entity name") as HTMLInputElement).value).toBe(
    "Changed after another editor saved",
  );
});

test("profile structure conflicts block review with English and Arabic guidance", async () => {
  vi.mocked(callRpc).mockResolvedValue(ref);
  const renderInvalidEnterprise = async (arabic: boolean) => {
    render(<EnterpriseSetupAssistant token="test" tenantId="tenant-test" arabic={arabic} />);
    const country = arabic ? "الدولة" : "Country";
    const code = arabic ? "رمز الكيان" : "Entity code";
    const name = arabic ? "اسم الكيان القانوني" : "Legal entity name";
    const profile = arabic ? "مسار الإعداد" : "Setup profile";
    const module = arabic ? "دفتر الأستاذ العام" : "General Ledger";
    const review = arabic ? "مراجعة المسودة" : "Review draft";
    await screen.findByLabelText(country);
    fireEvent.change(screen.getByLabelText(country), { target: { value: "AE" } });
    fireEvent.change(screen.getByLabelText(code), { target: { value: "AE01" } });
    fireEvent.change(screen.getByLabelText(name), {
      target: { value: arabic ? "شركة الخليج" : "Gulf Co" },
    });
    fireEvent.change(screen.getByLabelText(profile), { target: { value: "enterprise" } });
    fireEvent.click(screen.getByLabelText(module));
    fireEvent.click(screen.getByRole("button", { name: review }));
  };

  await renderInvalidEnterprise(false);
  expect(
    screen.getByText(
      "Express requires one company; Professional supports one company or branches, not a group; Enterprise requires a group with at least two legal entities.",
    ),
  ).toBeTruthy();
  expect(screen.queryByText("2 of 2 · Approval preview")).toBeNull();

  cleanup();
  await renderInvalidEnterprise(true);
  expect(
    screen.getByText(
      "يتطلب المسار السريع شركة واحدة؛ ويدعم المسار الاحترافي شركة واحدة أو فروعاً لا مجموعة؛ ويتطلب المسار المؤسسي مجموعة تضم كيانين قانونيين على الأقل.",
    ),
  ).toBeTruthy();
  expect(screen.queryByText("٢ من ٢ · معاينة قبل الاعتماد")).toBeNull();
});

test.each([
  ["tenant", "tenant-b", "token-a"],
  ["auth token", "tenant-a", "token-b"],
])(
  "clears resumed setup data on %s scope change and starts a new save",
  async (_scope, nextTenant, nextToken) => {
    const nextDraft = {
      ...savedDraft,
      id: "2a4a086d-3b1b-4a8f-89bb-000000000002",
      payload: {
        ...savedDraft.payload,
        entities: [
          {
            ...savedDraft.payload.entities[0]!,
            code: "TENANT-B",
            name: "New scope plan",
          },
        ],
      },
    };
    vi.mocked(callRpc)
      .mockResolvedValueOnce(ref)
      .mockResolvedValueOnce([savedDraft])
      .mockResolvedValueOnce(ref)
      .mockResolvedValueOnce(nextDraft);

    const { rerender } = render(
      <EnterpriseSetupAssistant token="token-a" tenantId="tenant-a" arabic={false} />,
    );
    await screen.findByLabelText("Country");
    fireEvent.click(screen.getByRole("button", { name: "Load saved drafts" }));
    fireEvent.click(await screen.findByRole("button", { name: "Resume saved proposal" }));
    expect((screen.getByLabelText("Entity code") as HTMLInputElement).value).toBe("ROOT");
    expect((screen.getByLabelText("Legal entity name") as HTMLInputElement).value).toBe(
      "Gulf Holding",
    );

    rerender(
      <EnterpriseSetupAssistant token={nextToken} tenantId={nextTenant} arabic={false} />,
    );
    await waitFor(() =>
      expect((screen.getByLabelText("Entity code") as HTMLInputElement).value).toBe(""),
    );
    expect((screen.getByLabelText("Legal entity name") as HTMLInputElement).value).toBe("");
    expect(screen.queryByRole("button", { name: "Resume saved proposal" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Country"), { target: { value: "AE" } });
    fireEvent.change(screen.getByLabelText("Entity code"), { target: { value: "SCOPE01" } });
    fireEvent.change(screen.getByLabelText("Legal entity name"), {
      target: { value: "New tenant plan" },
    });
    fireEvent.click(screen.getByLabelText("General Ledger"));
    fireEvent.click(screen.getByRole("button", { name: "Review draft" }));
    fireEvent.click(screen.getByRole("button", { name: "Save proposal" }));
    await screen.findByText("Draft saved. It remains a proposal and was not applied.");

    expect(callRpc).toHaveBeenNthCalledWith(
      4,
      "bmk_setup_draft_save",
      expect.objectContaining({
        t: nextTenant,
        p_id: null,
        p_expected_version: null,
        p_payload: expect.objectContaining({
          entities: [expect.objectContaining({ code: "SCOPE01", name: "New tenant plan" })],
        }),
      }),
      nextToken,
      undefined,
    );
    expect(callRpc).not.toHaveBeenCalledWith(
      "bmk_setup_draft_save",
      expect.objectContaining({ p_id: savedDraft.id }),
      expect.any(String),
      undefined,
    );
  },
);
