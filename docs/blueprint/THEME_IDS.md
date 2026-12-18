# BMK Nexus — Canonical appearance themes (25)

Single source of truth for the theme count and stable IDs. **Count = 25.**
Derived from `src/lib/themes.ts` (ground truth).

- **Approved main theme (owner, 2026-12-18):** BMK navy & gold —
  `bmk-light` (default, light) and `bmk-dark` (dark). Palette: navy
  `#0A234E`, light navy `#1B3A6B`, gold `#C9A227`, soft gold `#E8C96A`,
  comfortable background `#F6F8FC`. Logo symbol unchanged. No other
  proposed theme is applied as the main theme.

- **Default:** `bmk-light` for missing/invalid saved choices, including
  the no-JavaScript CSS fallback (`:root:not([data-theme])`).

- **Legacy alias:** the former single `bmk` preset (dark) resolves to
  `bmk-dark`, so a saved `bmk` choice keeps working.

- A valid saved choice takes precedence, survives reload and sign-in/out
  on the same browser (`bmk-appearance` storage key), and never affects
  data, permissions or accounting. All other presets remain available;
  none is forced.

## Stable theme IDs (25)

| # | ID | # | ID |
|---|---|---|---|
| 1 | `bmk-light` | 14 | `cobalt` |
| 2 | `bmk-dark` | 15 | `amber` |
| 3 | `onyx` | 16 | `graphite` |
| 4 | `sapphire` | 17 | `steel` |
| 5 | `emerald` | 18 | `burgundy` |
| 6 | `platinum` | 19 | `bronze` |
| 7 | `amethyst` | 20 | `sunset` |
| 8 | `navy` | 21 | `carbon` |
| 9 | `sand` | 22 | `pearl` |
| 10 | `nordic` | 23 | `clean-slate` |
| 11 | `crimson` | 24 | `midnight-executive` |
| 12 | `titanium` | 25 | `warm-redwood` |
| 13 | `forest` | | |

Authority: owner decision 2026-12-18 (main navy & gold theme, light and
dark), `src/lib/themes.ts`. If `themes.ts` changes, update this file and
keep docs in step.
