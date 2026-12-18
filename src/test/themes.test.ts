import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  ENTERPRISE_THEMES,
  resolveTheme,
  THEMES,
  THEME_STORAGE_KEY,
} from "@/lib/themes";

describe("Appearance presets", () => {
  it("provides Nexus Navy & Gold as the default plus twenty-four additional choices", () => {
    expect(DEFAULT_THEME).toBe("bmk");
    expect(THEMES.filter((theme) => theme.id !== DEFAULT_THEME)).toHaveLength(24);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(25);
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
  it("offers the main navy/gold theme first in enterprise themes", () => {
    expect([...ENTERPRISE_THEMES]).toEqual([
      "bmk",
      "nexus-future-login",
      "midnight-executive",
      "clean-slate",
    ]);
    expect(DEFAULT_THEME).not.toBe("nexus-future-login");
  });
  it("falls back to the main Nexus theme for invalid or missing choices", () => {
    expect(resolveTheme("unknown")).toBe("bmk");
    expect(resolveTheme(null)).toBe("bmk");
  });
});
