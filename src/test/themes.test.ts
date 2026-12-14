import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  ENTERPRISE_THEMES,
  resolveTheme,
  THEMES,
  THEME_STORAGE_KEY,
} from "@/lib/themes";

describe("Appearance presets", () => {
  it("provides Clean Slate as the default plus twenty-three additional choices", () => {
    expect(DEFAULT_THEME).toBe("clean-slate");
    expect(THEMES.filter((theme) => theme.id !== DEFAULT_THEME)).toHaveLength(23);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(24);
  });
  it("preserves every existing saved appearance choice and the storage key", () => {
    expect(THEME_STORAGE_KEY).toBe("bmk-appearance");
    expect(THEMES.map((theme) => theme.id).slice(0, 21)).toEqual([
      "bmk",
      "onyx",
      "sapphire",
      "emerald",
      "platinum",
      "amethyst",
      "navy",
      "sand",
      "nordic",
      "crimson",
      "titanium",
      "forest",
      "cobalt",
      "amber",
      "graphite",
      "steel",
      "burgundy",
      "bronze",
      "sunset",
      "carbon",
      "pearl",
    ]);
    for (const theme of THEMES) expect(resolveTheme(theme.id)).toBe(theme.id);
    expect(THEMES.some((theme) => theme.light)).toBe(true);
    expect(THEMES.some((theme) => !theme.light)).toBe(true);
  });
  it("adds the three enterprise themes after the original presets", () => {
    expect(THEMES.map((theme) => theme.id).slice(21)).toEqual([...ENTERPRISE_THEMES]);
  });
  it("falls back to Clean Slate for invalid or missing choices", () => {
    expect(resolveTheme("unknown")).toBe("clean-slate");
    expect(resolveTheme(null)).toBe("clean-slate");
  });
});
