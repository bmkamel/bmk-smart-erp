// Theme IDs are stable; all visual values live in styles.css.
export const THEMES = [
  { id: "bmk", en: "Nexus Navy & Gold (Main)", ar: "كحلي وذهبي Nexus (الرئيسي)", light: true },
  { id: "onyx", en: "Royal Onyx", ar: "أونيكس ملكي", light: false },
  { id: "sapphire", en: "Sapphire", ar: "ياقوت أزرق", light: false },
  { id: "emerald", en: "Emerald", ar: "زمردي", light: false },
  { id: "platinum", en: "Platinum", ar: "بلاتيني", light: false },
  { id: "amethyst", en: "Amethyst", ar: "جمشت", light: false },
  { id: "navy", en: "Midnight Navy", ar: "كحلي ليلي", light: false },
  { id: "sand", en: "Sand & Bronze", ar: "رملي وبرونزي", light: true },
  { id: "nordic", en: "Nordic Frost", ar: "صقيع شمالي", light: true },
  { id: "crimson", en: "Crimson", ar: "قرمزي", light: false },
  { id: "titanium", en: "Titanium Light", ar: "تيتانيوم فاتح", light: true },
  { id: "forest", en: "Pine Forest", ar: "غابة الصنوبر", light: false },
  { id: "cobalt", en: "Ocean Cobalt", ar: "كوبالت بحري", light: false },
  { id: "amber", en: "Warm Amber", ar: "كهرماني دافئ", light: true },
  { id: "graphite", en: "Graphite", ar: "جرافيتي", light: false },
  { id: "steel", en: "Steel & Ice", ar: "فولاذ وثلج", light: true },
  { id: "burgundy", en: "Burgundy", ar: "عنابي", light: false },
  { id: "bronze", en: "Copper Bronze", ar: "نحاسي برونزي", light: false },
  { id: "sunset", en: "Sahara Sunset", ar: "غروب الصحراء", light: true },
  { id: "carbon", en: "Carbon", ar: "كربوني", light: false },
  { id: "pearl", en: "Pearl & Jade", ar: "لؤلؤي ويشمي", light: true },
  { id: "clean-slate", en: "Clean Slate", ar: "أردوازي نقي", light: true },
  {
    id: "midnight-executive",
    en: "Nexus Navy & Gold (Dark)",
    ar: "كحلي وذهبي Nexus (داكن)",
    light: false,
  },
  { id: "warm-redwood", en: "Warm Redwood", ar: "خشب أحمر دافئ", light: true },
  {
    id: "nexus-future-login",
    en: "Nexus Future Login (Preview)",
    ar: "دخول Nexus المستقبلي (معاينة)",
    light: true,
  },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];
export const DEFAULT_THEME: ThemeId = "bmk";
export const THEME_STORAGE_KEY = "bmk-appearance";
export function resolveTheme(value: string | null): ThemeId {
  return THEMES.find((theme) => theme.id === value)?.id ?? DEFAULT_THEME;
}

export const ENTERPRISE_THEMES = [
  "bmk",
  "nexus-future-login",
  "midnight-executive",
  "clean-slate",
] as const satisfies readonly ThemeId[];
