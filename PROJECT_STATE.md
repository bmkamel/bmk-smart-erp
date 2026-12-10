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

## Completed (bmk port)
- **Onboarding/provisioning on `bmk`** (PR #8, migration `0002_bmk_provisioning`):
  `bmk_provision_company`, `bmk_seed_accounts`, `bmk_setup_fiscal_year` RPCs +
  `ManagedWorkspace` onboarding form. Validated on a local `bmk` mirror
  (`/home/claude/pgcheck/bmk_harness.sql`). A new user can now sign up → create a
  company → COA → fiscal year → run the journal workspace.

## Current
Financial backbone COMPLETE on `bmk` + first operational module (Inventory):
- Masterdata (PR #9, `0003`), Partners (PR #10, `0004`), AR (PR #11, `0005`),
  AP (PR #12, `0006`), Treasury/receipts+payments (PR #13, `0007`),
  Inventory/moving-average (PR #14, `0008`). Each: bmk tables + `bmk_*` RPCs
  authorized via `journal_actor` + audited, UI view in `ManagedWorkspace`, validated
  on the local bmk harness, shipped via PR. Merge order: #11→#12→#13→#14.
**SaaS control plane** (PR #15, `0009`): platform-owner tier + subscriptions (renewable
windows + status) + module entitlements (group) + per-company activation + admin invites +
Platform console UI + entitlement-gated module tabs. Access = subscription window AND group
entitlement AND company activation; unmanaged tenants (no subscription row) unchanged.
Auth/passwords remain in the Supabase auth layer (invite claimed on first sign-in).
Continue the `bmk` port module by module, each validated on the harness and shipped via PR.

## Next (priority)
1. Procurement (P2P): purchase orders → goods receipt (into inventory via stock RECEIPT)
   → AP invoice matching. Reuses items/warehouses/suppliers.
2. Sales (O2C): sales orders → delivery (stock ISSUE at moving avg → COGS) → AR invoice.
3. Fixed assets (register + depreciation schedules posting to GL).
4. Then HR/payroll, projects, manufacturing, consolidation, CRM, POS.
Pattern per module: `bmk.<tables>` + SECURITY DEFINER `bmk_<module>_(list|save|…)` RPCs
that authorize via `bmk.journal_actor(t,c,b,'<perm>')` and write `bmk.audit_events`;
add permission codes to `bmk.permissions`/`role_permissions` as needed.

## Live `bmk` internals (read-only, 2026-12-10) — SHAPES THE PORT
The live Lovable `bmk` is a **lighter/different** implementation than the dossier's
bmk (which was the paused `sikkyanfesooqbapvrrv` project):
- 24 tables: audit_events, branches, business_groups, chart_of_accounts, companies,
  cost_centers, currencies, departments, fiscal_periods, fiscal_years,
  journal_entries, journal_lines, languages, permissions, profit_centers,
  role_assignments, role_permissions, roles, tenant_currencies, tenant_languages,
  tenant_memberships, tenants, user_identities, users.
- Conventions: PK `id uuid` (not `<entity>_id`); single `name` (not name_en/ar);
  `active` (not is_active); scope `tenant_id` + `company_id`. e.g.
  `chart_of_accounts(tenant_id, company_id, id, parent_id, code, name, active)`;
  `currencies(code, decimals)`.
- **No `private` schema.** Authorization is `bmk.journal_actor(t,c,b,permission)` +
  `roles`/`role_permissions`/`permissions`/`role_assignments`. Audit is written
  explicitly inside RPCs to `bmk.audit_events` (not per-table triggers).
- **Client access is via `bmk_*` RPCs only** — the frontend never reads `bmk.*`
  tables directly. So each module = bmk tables + its own SECURITY DEFINER RPCs
  (list/create/transition) that enforce authz via `journal_actor` and write audit.
- TODO before authoring module RPCs: read `bmk.journal_actor` body + the
  `bmk.permissions` catalog to reuse the right permission codes.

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
