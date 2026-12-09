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

## Blockers / dependencies
- Migrations apply to the live DB only when **Lovable syncs/deploys** the merged
  branches. PRs #3 (merged), #4 and this one must be merged, then a Lovable sync run.
- Recommend a Lovable restore point before the first large sync.

## Superseded
- Earlier Supabase-`bmk` wiring (PR #1/#2) — not the data path. Can be closed.

## Last verified commit
`feat/app-foundation` — migration 0022 + memory files (see git log).
