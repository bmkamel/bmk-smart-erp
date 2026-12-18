# BMK Nexus — Canonical appearance themes (25)

Single source of truth for the theme count and stable IDs. **Count = 25.**
Derived from `src/lib/themes.ts` (ground truth); all docs must say 25.

- **Approved main theme (owner, 2026-12-18):** Nexus navy & gold.
  `bmk` is the light main theme and the default; `midnight-executive`
  is recolored as its dark counterpart. Palette: navy `#0A234E`,
  light navy `#1B3A6B`, gold `#C9A227`, soft gold `#E8C96A`,
  comfortable background `#F6F8FC`. Logo symbol unchanged; animated
  logo pending owner approval later. No other proposed theme is
  applied as the main theme.

- **Default:** `bmk` (Nexus Navy & Gold, light) for missing/invalid
  saved choices, including the no-JavaScript CSS fallback
  (`:root:not([data-theme])`).

- **Future login preview (owner, 2026-12-18):** `nexus-future-login`
  implements the approved expected sign-in mockup (navy brand panel,
  white sign-in side, gold accents, smaller logo) as a selectable
  theme only. It is **not** the default now; the owner may promote it
  to the default interface in the future.

- **Enterprise picker:** `bmk`, `nexus-future-login`,
  `midnight-executive`, `clean-slate`
  (`ENTERPRISE_THEMES`).

- A valid saved choice takes precedence, survives reload and sign-in/out
  on the same browser (`bmk-appearance` storage key), and never affects
  data, permissions or accounting. All other presets remain selectable;
  none is forced.

## Stable theme IDs (25)

| # | ID | # | ID |
|---|---|---|---|
| 1 | `bmk` | 13 | `cobalt` |
| 2 | `onyx` | 14 | `amber` |
| 3 | `sapphire` | 15 | `graphite` |
| 4 | `emerald` | 16 | `steel` |
| 5 | `platinum` | 17 | `burgundy` |
| 6 | `amethyst` | 18 | `bronze` |
| 7 | `navy` | 19 | `sunset` |
| 8 | `sand` | 20 | `carbon` |
| 9 | `nordic` | 21 | `pearl` |
| 10 | `crimson` | 22 | `clean-slate` |
| 11 | `titanium` | 23 | `midnight-executive` |
| 12 | `forest` | 24 | `warm-redwood` |
| 25 | `nexus-future-login` | | |

Authority: owner decision 2026-12-18 (approved logo + main navy & gold
theme, PR #324), `src/lib/themes.ts`. If `themes.ts` changes, update
this file and keep docs in step.
