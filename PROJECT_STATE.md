# PROJECT_STATE.md

_Updated: 2026-12-10_

## Current phase
Phase 1–2 on the **canonical `bmk` schema** (decision A). Live app already runs on
`bmk` via `bmk_*` RPCs (`ManagedWorkspace`).

## Decision log
- **2026-12-10 — Schema canonicalization = `bmk` (A).** The live enterprise backend
  is the `bmk` schema (24 tables) + `public.bmk_*` RPCs with RBAC, separation of
  duties, idempotency, period/currency validation. All new modules target `bmk`.
- The earlier `public`-schema module migrations `0002`–`0022` are **retired**: removed
  from `main` before Lovable synced them (live `public` was still 14 tables, so
  nothing to drop). Repo migrations are back to `0000`,`0001`.

## Live DB facts (read-only, 2026-12-10)
- `public`: 14 tables (legacy demo foundation) + `bmk_*` wrapper RPCs.
- `bmk`: present, 24 tables incl. tenants, companies, branches, chart_of_accounts,
  journal_entries, fiscal_years, fiscal_periods, currencies, role_assignments,
  role_permissions.

## Completed
- Live financial workspace build fixed (`ManagedWorkspace.tsx`, PR #5): real auth +
  `bmk_*` journal workspace, create/reverse, submit→approve→post (SoD), GL + trial
  balance. Typecheck/lint/build/tests green.
- Project memory files (this branch).

## Current
Start porting ERP breadth onto `bmk`: read the live `bmk` DDL/conventions, author
additive `bmk.<module>` migrations (reference/dimensions → partners → inventory →
P2P/O2C → …), validated on a local Postgres bmk harness, shipped via PRs.

## Next (priority)
1. Reference/dimensions + tax on `bmk` (currencies/exchange_rates/uoms/departments/
   cost_centers/profit_centers/tax_*), matching live `bmk` conventions.
2. Partners (customers/suppliers) on `bmk`, tied to `bmk.chart_of_accounts`.
3. Inventory, then P2P/O2C, each posting through the existing `bmk` posting engine.
4. Self-service onboarding RPC on `bmk` (provision tenant/company + grant workspace
   access) so new users aren't stuck at empty `bmk_session`.

## Blockers / dependencies
- `bmk` schema is managed on the live DB (created outside the repo migrations). New
  `bmk` tables will be added via repo Drizzle migrations (`CREATE TABLE bmk.…`);
  confirm no conflict with how Lovable manages the schema before the first live sync.
- Recommend a Lovable restore point before the first `bmk` migration sync.

## Open PRs
- #5 — ManagedWorkspace build fix (merge).
- #6 — superseded (public `0022` RPCs); close in favor of the `bmk` path.
- (this branch) — retire public `0002`–`0021` + bmk-canonical memory files.

## Tooling
Local validation: `/home/claude/pgcheck/validate.sh` (applies repo migrations to a
throwaway Postgres with Supabase `auth`/role stubs).
