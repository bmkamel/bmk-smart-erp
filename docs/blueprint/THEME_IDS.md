# BMK Nexus — Canonical appearance themes (24)

Single source of truth for the theme count and stable IDs. **Count = 24.** Derived from `src/lib/themes.ts` (ground truth); all docs must say 24, never 21.

- **Default:** `clean-slate` (Clean Slate) for missing/invalid saved choices, including the no‑JavaScript CSS fallback.
- **BMK preset:** `bmk` (globe + teal/gold sign‑in), available but not forced.
- A valid saved choice takes precedence, survives reload and sign‑in/out on the same browser (`bmk-appearance` storage key), and never affects data, permissions or accounting.

## Stable theme IDs (24)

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

Authority: `PROJECT_VISION.md` ("Preserve all 24 appearance presets"), `PROJECT_STATE` (2026‑12‑14, "24 stable appearance IDs"), `src/lib/themes.ts`. If `themes.ts` changes, update this file and keep docs in step.
