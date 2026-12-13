import { describe, expect, it } from "vitest";
import { localizedName } from "@/lib/bmk/localizedName";

describe("localized master data name", () => {
  it("selects the requested translation and trims whitespace", () => {
    const account = { name: "Assets", name_ar: " الأصول ", name_en: " Assets " };
    expect(localizedName(account, true)).toBe("الأصول");
    expect(localizedName(account, false)).toBe("Assets");
  });

  it("preserves the base name when translation is absent or blank", () => {
    expect(localizedName({ name: "Cash", name_ar: null }, true)).toBe("Cash");
    expect(localizedName({ name: "Cash", name_en: " " }, false)).toBe("Cash");
  });
});
