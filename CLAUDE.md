# CLAUDE.md — BMK Smart ERP working rules

Read `PROJECT_VISION.md` (permanent vision) and `PROJECT_STATE.md` (current state) at
the start of a session. Keep `PROJECT_STATE.md` updated after each batch.

## What this is
Enterprise, multi-tenant ERP. **Accounting is the backbone.** Build real, tested
features — not documentation.

## Data path — canonical schema is `bmk` (decision A, 2026-12-10)
- The live enterprise backend is the **`bmk` schema** on the Lovable-managed database, exposed to the app through SECURITY DEFINER
  `public.bmk_*` RPCs: `bmk_session`, `bmk_journal_workspace`, `bmk_trial_balance`,
  `bmk_general_ledger`, `bmk_create_journal` (idempotent), `bmk_transition_journal`
  (submit→approve→post with separation of duties), `bmk_create_reversal`.
- The frontend already runs on this path (`src/routes/index.tsx` → `ManagedWorkspace`).
- **All new modules/RPCs target the `bmk` schema.** The earlier `public`-schema
  module migrations (`0002`–`0022`) were retired (not synced) in favor of `bmk`.
- `public` still holds the pre-existing `0000`/`0001` demo foundation + the `bmk_*`
  wrapper functions; do not extend `public` with new ERP modules.

## How schema changes ship
- Author reviewed, additive **Drizzle SQL migrations** in `drizzle/migrations/` (schema.ts is blank),
  targeting the `bmk` schema (`CREATE TABLE bmk.<name> …`). **Merging a migration file does not apply it live.** Live application is only through the owner-approved Lovable managed migration path after backup/registry checks; no manual SQL, direct DDL, or sync/deploy assumption.
- Ship via **GitHub branches + PRs**. Do **not** use Lovable's AI agent
  (`send_message`) — it costs credits. Use Lovable tools for read/deploy only.
- Additive only (no DROP/TRUNCATE). Validate the full chain on a local Postgres
  before opening a PR. Read the live `bmk` structure (read-only `query_database`) to
  match its conventions before authoring.

## `bmk` conventions
- English-first identifiers; Arabic only for user-facing text.
- PKs `<entity>_id uuid`; scope columns `tenant_id` + `company_id` (+ `branch_id`);
  money `numeric`/decimal (no floats); audit via `bmk.audit_events`.
- RLS uses the `private.has_*` authorization helpers (has_permission,
  has_company_access, has_branch_access, has_group_access). Posting enforces
  balance, open period, currency precision, and separation of duties server-side.

## Autonomy
Proceed through tasks without asking for routine engineering approval. Ask only for
destructive/irreversible actions, unapproved cost, fundamental DB/hosting/vision
change, moving sensitive data out, or high-risk production deploys.

## Reporting
Terse per batch: **Completed / Verified / Current / Next / Blockers.**

## Mandatory shared reference workflow (2026-12-11)
At session start read `docs/references/README.md` and `docs/references/GLOBAL_REFERENCE_REGISTRY.json` alongside `PROJECT_VISION.md` and `PROJECT_STATE.md`. The canonical private repository is bmkamel/bmk-smart-erp, main branch. Use pinned source revisions for relevant business capabilities and verify licenses before reuse. SAP/Oracle/Microsoft references provide enterprise behavior; open ERP references provide implementation evidence. Inspect existing BMK code and record reference, gap and acceptance evidence in RTM; implement tested business workflows, not documentation alone. Read public upstream directly when no fork exists. Never import third-party runtime code wholesale or transmit confidential uploads. Existing accounting/security/appearance rules and no-unapproved-cost policy remain binding.
