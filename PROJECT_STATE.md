# PROJECT_STATE.md

_Updated: 2026-12-09_

## Current phase
Phase 1–2 (Enterprise + Financial Foundation) — moving the app from demo onto the live
Lovable DB.

## Completed
- Full ERP schema on Lovable DB (`public`), additive Drizzle migrations:
  - `0000`–`0001` (pre-existing): org, access, GL, cash.
  - `0002`–`0013` (**merged to main**, PR #3): reference/dimensions/tax, partners,
    inventory, P2P, O2C, HR/payroll, fixed assets, projects, consolidation, CRM,
    manufacturing, workflow/documents.
  - `0014`–`0021` (**PR #4 open**): extensibility (custom fields/settings/geo),
    budgeting, POS, subscriptions/contracts, service/EAM, real estate, logistics/QC,
    warranty/non-profit.
  - `0022` (this branch `feat/app-foundation`): provisioning + posting engine RPCs
    (`provision_company`, `seed_default_accounts`, `create_journal_entry`,
    `post_journal_entry`, `reverse_journal_entry`).
- Schema totals (validated local Postgres): 155 tables, 461 FKs, 1,239 checks, 585 RLS
  policies, RLS on every table.

## Verified
- Full migration chain `0000`→`0022` applies cleanly on local Postgres 16.
- Accounting cycle (real logic): provision → seed COA → create balanced entry → post →
  trial balance balanced → reverse → audit trail. Negatives blocked: unbalanced,
  closed period, posted-immutable.

## Current
Wire the frontend to the live Lovable DB: real Supabase Auth, onboarding
(`provision_company`), live org/company/branch scope context, and Financial Core
(COA + journal entry create/post/reverse + trial balance) on Cloud tables, replacing
the demo `SessionProvider` and demo books.

## Next (priority order)
1. Real auth provider + onboarding + live scope context (replace demo).
2. Live Financial Core UI (COA list, journal posting, trial balance) via RPCs.
3. AR/AP + banking basic flows tied to GL.
4. Shared engines surfacing (number sequences, tax, approvals) in UI.

## CRITICAL FINDING — two parallel schemas on the Lovable DB
Read-only inspection of the live Lovable DB (project `39ea86b7…`) shows **two
foundations**:
1. **`public`** (14 tables live: tenants/groups/companies/branches/accounts/
   journal_entries/… + cash). My migrations `0002`–`0022` extend THIS schema but are
   **not applied live yet** (Lovable hasn't synced them).
2. **`bmk`** (the enterprise 28-table foundation from the dossier) **plus live
   `bmk_*` SECURITY DEFINER RPCs** in `public`: `bmk_session`, `bmk_journal_workspace`
   (returns accounts+periods+entries+permissions), `bmk_trial_balance`,
   `bmk_general_ledger`, `bmk_create_journal` (idempotent), `bmk_transition_journal`
   (submit→approve→post with **separation of duties**), `bmk_create_reversal`.
   The live app (`index.tsx` → `ManagedWorkspace`) already uses this `bmk` path.

**The `bmk` schema + `bmk_*` API is the real, enterprise-grade live backend.** The
frontend is already built on it (`ManagedWorkspace`). My `public`-schema migrations
are a simpler parallel.

## DECISION NEEDED (schema canonicalization)
Choose the system of record:
- **(A, recommended) Standardize on `bmk`** — build all further modules/RPCs on the
  `bmk` schema (matches the live app + RBAC/SoD governance). Then the `0002`–`0022`
  `public` modules should be re-expressed as `bmk` migrations (or retired), not
  applied to `public`.
- **(B) Standardize on `public`** — continue the `0002`–`0022` path and migrate the
  frontend/`bmk_*` logic onto `public` (loses the existing SoD/RBAC machinery).

Until decided, do NOT sync the `public` `0002`–`0022` migrations to the live DB
(avoids entrenching a parallel schema).

## Blockers / dependencies
- `public` migrations apply to the live DB only on a **Lovable sync/deploy** — hold
  per the decision above.
- Recommend a Lovable restore point before any large sync.

## Done this session (frontend)
- Fixed `ManagedWorkspace.tsx` strict typecheck/lint (PR #5) → app build green; live
  financial workspace (auth + `bmk_*`) compiles and builds.

## Superseded
- Earlier Supabase-`bmk` wiring (PR #1/#2) — not the data path. Can be closed.

## Last verified commit
`feat/app-foundation` — migration 0022 + memory files (see git log).
