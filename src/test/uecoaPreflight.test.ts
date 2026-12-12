import { describe, expect, it } from "vitest";
import { preflightUecoa, type UecoaRow } from "@/lib/bmk/uecoaPreflight";

const root: UecoaRow = {
  code: "100000000",
  name_ar: "الأصول",
  name_en: "Assets",
  parent_code: "",
  level: 1,
  category: "asset",
  normal_balance: "N/A",
  is_active: true,
  is_postable: false,
  legacy_only: false,
  is_contra: false,
  control_candidate: false,
  template_account_id: "11111111-1111-5111-8111-111111111111",
};
const leaf: UecoaRow = {
  ...root,
  code: "110000000",
  name_ar: "النقدية",
  name_en: "Cash",
  parent_code: root.code,
  level: 2,
  normal_balance: "D",
  is_postable: true,
  template_account_id: "22222222-2222-5222-8222-222222222222",
};
describe("UECOA preflight", () => {
  it("orders parent before child", () => {
    const result = preflightUecoa([leaf, root]);
    expect(result.errors).toEqual([]);
    expect(result.ordered.map((r) => r.code)).toEqual([root.code, leaf.code]);
  });
  it("preserves explicit contra-account credit side", () => {
    const contra = { ...leaf, is_contra: true, normal_balance: "C" };
    expect(preflightUecoa([root, contra]).ordered[1]).toEqual(contra);
  });
  it.each([
    ["duplicate_code", [root, leaf, leaf]],
    ["posting", [{ ...root, is_postable: true }, leaf]],
    ["posting", [root, { ...leaf, legacy_only: true }]],
    ["posting", [root, { ...leaf, is_active: false }]],
    ["parent", [root, { ...leaf, parent_code: "999999999" }]],
    ["parent", [root, { ...leaf, category: "expense" }]],
    ["parent", [{ ...root, parent_code: leaf.code }, leaf]],
    ["normal_side", [root, { ...leaf, normal_balance: "N/A" }]],
    ["name", [root, { ...leaf, name_en: "" }]],
    ["template_id", [root, { ...leaf, template_account_id: root.template_account_id }]],
  ] as const)("rejects %s and returns no import plan", (reason, rows) => {
    const result = preflightUecoa(rows);
    expect(result.errors.some((e) => e.endsWith(":" + reason))).toBe(true);
    expect(result.ordered).toEqual([]);
  });
  it("rejects collision with existing company accounts", () => {
    expect(preflightUecoa([root, leaf], [leaf.code]).errors).toContain(
      leaf.code + ":duplicate_code",
    );
  });
});
