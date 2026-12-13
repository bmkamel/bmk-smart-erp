import { useState, type FormEvent } from "react";
import { ArrowRight, Check, ChevronDown, Globe2, UserRound } from "lucide-react";
import globeAsset from "@/assets/bmk-globe.png.asset.json";
import { Button } from "@/components/ui/button";
import { t, type Lang } from "@/lib/i18n";
import { demoSessionProvider as provider } from "@/lib/session/demo-provider";
import { cn } from "@/lib/utils";

export function BrandSignIn({
  lang,
  onLangChange,
  onPick,
}: {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  onPick: (id: string) => void;
}) {
  const personas = provider.listPersonas();
  const [selectedId, setSelectedId] = useState(personas[0]?.id ?? "");
  const selected = personas.find((persona) => persona.id === selectedId);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (selected) onPick(selected.id);
  };

  return (
    <div className="auth-scene relative isolate min-h-svh overflow-x-clip bg-auth text-auth-foreground">
      <header className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-5 sm:px-8 lg:px-12">
        <div className="min-w-0">
          <span className="inline-flex max-w-full items-center gap-2 truncate rounded-full border border-auth-border/60 bg-auth-card px-3 py-1.5 text-xs font-medium text-gold">
            <span className="size-1.5 shrink-0 rounded-full bg-gold" aria-hidden="true" />
            <span className="truncate">{t("interactiveDemo", lang)}</span>
          </span>
        </div>
        <label className="relative flex shrink-0 items-center gap-2 rounded-lg border border-auth-border/70 bg-auth-card px-3 py-2 text-sm text-auth-foreground focus-within:ring-2 focus-within:ring-gold/70">
          <Globe2 className="size-4 shrink-0 text-gold" aria-hidden="true" />
          <span className="sr-only">{t("language", lang)}</span>
          <select
            aria-label={t("language", lang)}
            value={lang}
            onChange={(event) => onLangChange(event.target.value as Lang)}
            className="cursor-pointer appearance-none bg-transparent pe-5 text-sm font-medium outline-none"
          >
            <option value="en" className="bg-auth text-auth-foreground">
              {t("english", lang)}
            </option>
            <option value="ar" className="bg-auth text-auth-foreground">
              {t("arabic", lang)}
            </option>
          </select>
          <ChevronDown
            className="pointer-events-none absolute end-3 size-3.5 text-auth-muted"
            aria-hidden="true"
          />
        </label>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-7xl gap-8 px-5 pb-10 pt-2 sm:px-8 lg:min-h-[calc(100svh-5rem)] lg:grid-cols-[minmax(0,1.08fr)_minmax(22rem,0.92fr)] lg:items-center lg:gap-12 lg:px-12 lg:pb-16 lg:pt-0">
        <section className="min-w-0 text-center lg:text-start" aria-labelledby="brand-wordmark">
          <img
            src={globeAsset.url}
            alt=""
            width="470"
            height="405"
            fetchPriority="high"
            className="auth-globe mx-auto aspect-[470/405] w-full max-w-64 object-contain sm:max-w-80 lg:max-w-[30rem]"
          />
          <div className="mx-auto max-w-xl lg:mx-0">
            <p className="mb-2 text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-auth-muted sm:text-xs">
              {t("release", lang)}
            </p>
            <h1 id="brand-wordmark" dir="ltr" className="font-sans leading-none tracking-tight">
              <span className="block text-5xl font-black italic text-gold sm:text-6xl lg:text-7xl">
                BMK
              </span>
              <span className="mt-2 block text-xl font-semibold tracking-[0.22em] text-auth-foreground sm:text-2xl lg:text-3xl">
                Nexus
              </span>
            </h1>
            <p className="mt-4 text-[0.65rem] font-medium uppercase tracking-[0.18em] text-auth-muted sm:text-xs">
              {t("brandTagline", lang)}
            </p>
            <p className="mx-auto mt-5 max-w-md text-sm leading-6 text-auth-muted lg:mx-0">
              {t("brandIntro", lang)}
            </p>
          </div>
        </section>

        <section
          className="min-w-0 w-full max-w-lg justify-self-center rounded-3xl border border-auth-border/70 bg-auth-card p-5 shadow-auth backdrop-blur-xl sm:p-7 lg:justify-self-end"
          aria-labelledby="access-title"
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold">
              {t("demoWorkspace", lang)}
            </p>
            <h2 id="access-title" className="mt-2 text-2xl font-bold sm:text-3xl">
              {t("accessTitle", lang)}
            </h2>
            <p className="mt-2 text-sm leading-6 text-auth-muted">{t("accessSubtitle", lang)}</p>
          </div>

          <form onSubmit={submit} className="mt-6">
            <fieldset>
              <legend className="text-sm font-semibold">{t("choosePersona", lang)}</legend>
              <div className="mt-3 grid gap-2.5">
                {personas.map((persona) => {
                  const isSelected = selectedId === persona.id;
                  return (
                    <label key={persona.id} className="relative block cursor-pointer">
                      <input
                        type="radio"
                        name="demo-persona"
                        value={persona.id}
                        checked={isSelected}
                        onChange={() => setSelectedId(persona.id)}
                        className="peer sr-only"
                      />
                      <span
                        className={cn(
                          "flex min-w-0 items-center gap-3 rounded-xl border border-auth-border/45 bg-auth/35 p-3 transition-colors peer-checked:border-gold peer-checked:bg-gold/10 peer-focus-visible:ring-2 peer-focus-visible:ring-gold/80 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-auth",
                        )}
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-auth-border/50 bg-auth-card text-gold">
                          <UserRound className="size-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">
                            {persona.session.displayName[lang]}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-auth-muted">
                            {t(`role_${persona.session.role}`, lang)} · {persona.note[lang]}
                          </span>
                        </span>
                        <Check
                          className={cn(
                            "size-4 shrink-0 text-gold",
                            isSelected ? "opacity-100" : "opacity-0",
                          )}
                          aria-hidden="true"
                        />
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Button
              type="submit"
              variant="gold"
              size="lg"
              className="mt-5 h-12 w-full text-base font-bold"
              disabled={!selected}
            >
              {t("continue", lang)}
              <ArrowRight className="rtl:-scale-x-100" aria-hidden="true" />
            </Button>
          </form>

          <p className="mt-4 border-t border-auth-border/40 pt-4 text-xs leading-5 text-auth-muted">
            {t("demoAccessNote", lang)}
          </p>
        </section>
      </main>
    </div>
  );
}
