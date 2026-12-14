// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { EnterpriseSetupAssistant } from "@/components/erp/EnterpriseSetupAssistant";
import { callRpc } from "@/lib/bmk/rpc";
vi.mock("@/lib/bmk/rpc", () => ({ callRpc: vi.fn() }));
const ref = {
  countries: [{ code: "AE", name_en: "UAE", name_ar: "الإمارات", default_currency: "AED" }],
  currencies: [{ code: "AED", decimals: 2, name_en: "Dirham", name_ar: "درهم" }],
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
  render(<EnterpriseSetupAssistant token="test" arabic={false} />);
  fireEvent.change(await screen.findByLabelText("Country"), { target: { value: "AE" } });
  expect((screen.getByLabelText("Currency") as HTMLSelectElement).value).toBe("AED");
  fireEvent.change(screen.getByLabelText("Setup profile"), { target: { value: "enterprise" } });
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
  expect(screen.getAllByRole("list")[1]?.textContent).toBe("General LedgerFixed Assets");
  fireEvent.click(screen.getByRole("button", { name: "Edit draft" }));
  expect((screen.getByLabelText("Setup profile") as HTMLSelectElement).value).toBe("enterprise");
  expect(vi.mocked(callRpc).mock.calls.map(([name]) => name)).toEqual(["bmk_reference_lists"]);
});
test("catalog errors are not ready and Arabic drafts can explicitly defer GL", async () => {
  vi.mocked(callRpc).mockRejectedValueOnce(new Error("catalog missing")).mockResolvedValueOnce(ref);
  const { unmount } = render(<EnterpriseSetupAssistant token="actor" arabic />);
  expect(
    await screen.findByText(
      "هذه مسودة تخطيط خاصة بمساحة العمل الحالية. تُحذف عند إغلاقها أو تغيير النطاق. لا تُحفظ التعديلات ولا تُطبّق.",
    ),
  ).toBeTruthy();
  await screen.findByText("تعذّر التحقق من كتالوج الإعداد.");
  fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
  const country = await screen.findByLabelText("الدولة");
  expect(
    screen.getByText("هذه الاختيارات مستقلة عن الاشتراك ولا تمنح صلاحية الوصول."),
  ).toBeTruthy();
  fireEvent.change(country, { target: { value: "AE" } });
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
  render(<EnterpriseSetupAssistant token="other" arabic />);
  await waitFor(() =>
    expect((screen.getByLabelText("الدولة") as HTMLSelectElement).value).toBe(""),
  );
});
