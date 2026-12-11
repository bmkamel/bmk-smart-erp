import { useEffect, useState } from "react";
import { Check, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DEFAULT_THEME, resolveTheme, THEMES, THEME_STORAGE_KEY, type ThemeId } from "@/lib/themes";
import { t } from "@/lib/i18n";

export function ThemePicker({ arabic }: { arabic: boolean }) {
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const lang = arabic ? "ar" : "en";
  useEffect(() => {
    let saved: ThemeId = DEFAULT_THEME;
    try {
      saved = resolveTheme(localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      /* Storage can be unavailable. */
    }
    setTheme(saved);
    document.documentElement.dataset["theme"] = saved;
    const sync = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = resolveTheme(event.newValue);
      setTheme(next);
      document.documentElement.dataset["theme"] = next;
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  function choose(next: ThemeId) {
    setTheme(next);
    document.documentElement.dataset["theme"] = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* Keep the current appearance without persistence. */
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label={t("appearance", lang)}
          title={t("appearance", lang)}
        >
          <Palette />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(360px,calc(100vw-24px))] p-4"
        dir={arabic ? "rtl" : "ltr"}
      >
        <h2 className="mb-3 font-semibold">{t("appearance", lang)}</h2>
        <div
          className="grid max-h-[min(520px,65dvh)] grid-cols-2 gap-2 overflow-y-auto"
          aria-label={t("appearance", lang)}
        >
          {THEMES.map((preset) => (
            <Button
              key={preset.id}
              variant="outline"
              aria-pressed={theme === preset.id}
              onClick={() => choose(preset.id)}
              className="h-auto min-h-20 min-w-0 flex-col items-start gap-2 whitespace-normal px-3 py-2 text-start"
            >
              <span
                data-theme={preset.id}
                className="theme-swatch flex h-5 w-full items-center gap-1 rounded-sm bg-background p-1"
                aria-hidden="true"
              >
                <span className="h-3 flex-1 rounded-sm bg-card" />
                <span className="h-3 flex-1 rounded-sm bg-primary" />
                <span className="h-3 flex-1 rounded-sm bg-secondary" />
              </span>
              <span className="flex w-full items-center justify-between gap-1 text-xs">
                {preset[lang]}
                {theme === preset.id && <Check className="shrink-0" />}
              </span>
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
