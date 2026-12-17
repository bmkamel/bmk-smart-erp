# Wave 0 — Blueprint consistency notes (2026‑12‑17)

Docs‑only, additive. Closes the low‑risk consistency items from the readiness review
(`BLUEPRINT_COMPLETION_REVIEW_CLAUDE_2026-12-17.md`). No schema, no CI gate, no canonical
decision‑register change; `check_blueprint.py` unaffected. Not consensus or acceptance.

## Done in this PR
- **C1 — Theme count unified to 24.** Fixed stale "21 themes" in `docs/references/README.md`,
  `docs/references/RECOVERY_PLAN.md` (×2), `docs/references/GLOBAL_REFERENCE_REGISTRY.json`,
  `docs/architecture/NEXUS_MASTER_BLUEPRINT.md` (×3), `docs/architecture/APPROVED_ENTERPRISE_JOURNEY.md`.
  Ground truth = `src/lib/themes.ts` (24 IDs). Canonical list published in `docs/blueprint/THEME_IDS.md`.
  Verify: `grep -rn "21 themes" docs/` returns only historical/quoted context, not a live count.
- **C3 — Master baseline staleness flagged.** `NEXUS_MASTER_BLUEPRINT.md` is v0.1 at baseline `4c1c5306`;
  its §2 evidence table predates migrations 0055–0065, the P0 finance hardening, and the
  `bank_statement_lines` live finding. It is superseded for current state by
  `FINAL_BLUEPRINT_AR_EN.md` v2.0 + current `PROJECT_STATE` (main `1a86b20`). (Note only; the v0.1
  body is preserved as dated history per reviewer caution — no retroactive rewrite here.)

## Deferred — owner decision / hot‑file claim (NOT changed unilaterally)
Per Baz + ChatGPT reviews, these are not safe for an independent docs PR:

- **C2 — Collaboration & Communications (DEC‑V2‑181–190: internal mail/calendar/meetings).**
  It has owner design approval but no home in the catalog. Whether it becomes a **31st functional
  family** or is **folded into existing families/engines** (e.g., Shared services + Notifications/Tasks),
  and whether the "24 shared engines" list changes, is an **owner decision**. Recommended: add screen
  group `COL-*` (mail, calendar, meetings, notifications) + RTM rows under a new `COL` domain, mapped to
  DEC‑V2‑181–190, once the owner picks family‑vs‑fold‑in. Changing `FINAL_BLUEPRINT`'s family table and
  the 190‑register is reserved for the ratification path.
- **C4 — Migration‑governance + docs‑only CI reporting.** Collapsing `AGENTS.md`/`CLAUDE.md` wording to
  the single Lovable‑managed path, and making required checks (`verify`/`static-and-migrations`/
  `db-reproducibility`) **report** on docs‑only paths **without bypassing any substantive gate**, touch
  governance docs and `.github/workflows/*` — hot files (single‑writer, explicit claim per
  `AI_COORDINATION.md`). Recommended owner/Baz‑claimed task: one governance statement + a neutral
  "checks‑reported" status on docs paths (not a blind no‑op green). Left for a claimed CI task.

## Not in scope here
Wave 1 contracts (data dictionary, RPC‑schema extension, module catalog, seed content) and the A1/A2/A7
ADRs are separate PRs. Status stays `review_candidate`.
