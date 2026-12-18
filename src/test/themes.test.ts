import { describe, expect, it } from "vitest";
import {
  DEFAULT_THEME,
  ENTERPRISE_THEMES,
  resolveTheme,
  THEMES,
  THEME_STORAGE_KEY,
} from "@/lib/themes";

describe("Appearance presets", () => {
  it("provides the approved BMK navy & gold light theme as default, with its dark pair", () => {
    expect(DEFAULT_THEME).toBe("bmk-light");
    expect(THEMES[0]).toMatchObject({ id: "bmk-light", light: true });
    expect(THEMES[1]).toMatchObject({ id: "bmk-dark", light: false });
    expect(THEMES).toHaveLength(25);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(25);
    expect(ENTERPRISE_THEMES.slice(0, 2)).toEqual(["bmk-light", "bmk-dark"]);
  });

  it("preserves every other saved appearance choice and the storage key", () => {
    expect(THEME_STORAGE_KEY).toBe("bmk-appearance");
    expect(THEMES.map((theme) => theme.id).slice(2, 22)).toEqual([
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

  it("keeps the enterprise themes after the original presets", () => {
    expect(THEMES.map((theme) => theme.id).slice(22)).toEqual([
      "clean-slate",
      "midnight-executive",
      "warm-redwood",
    ]);
    expect(ENTERPRISE_THEMES.slice(2)).toEqual([
      "clean-slate",
      "midnight-executive",
      "warm-redwood",
    ]);
  });

  it("maps the legacy BMK choice to dark and falls back to the main light theme", () => {
    expect(resolveTheme("bmk")).toBe("bmk-dark");
    expect(resolveTheme("unknown")).toBe("bmk-light");
    expect(resolveTheme(null)).toBe("bmk-light");
  });
});
