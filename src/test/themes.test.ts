import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, resolveTheme, THEMES } from "@/lib/themes";

describe("Appearance presets", () => {
  it("provides the BMK default plus twenty additional choices", () => {
    expect(DEFAULT_THEME).toBe("bmk");
    expect(THEMES.filter((theme) => theme.id !== DEFAULT_THEME)).toHaveLength(20);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(21);
  });
  it("restores a saved choice", () => {
    expect(resolveTheme("pearl")).toBe("pearl");
  });
  it("falls back to BMK for invalid or missing choices", () => {
    expect(resolveTheme("unknown")).toBe("bmk");
    expect(resolveTheme(null)).toBe("bmk");
  });
});