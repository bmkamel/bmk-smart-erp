# Presentation checkpoint — 2026-12-18

Logo artwork now has a transparent background with white placement plates removed. Browser checks passed at 1280×1800 and 631×628; build OK. No database, authentication or publication changes.

# Current checkpoint — 2026-12-17 evening (Asia/Dubai)

This checkpoint supersedes the migration counts below. Live counts are as
reported on 2026-12-17 after the #270 closure; they were not re-queried for
this docs update. No commit/push or Lovable credits were used for it.

- **Migration boundary:** repository journal has **68 entries, idx 0–67**
  (through `0067_apply_pending_bank_statement_lines_isolation`), with prefix
  **0056 absent** (0055 at idx 56, 0057 at idx 57) and prefix **0030
  duplicated** (idx 30–31). Live Lovable Cloud registry has **69 rows**
  after 0066/0067 — exactly one live row with no repository file: the former
  tail row 67, a morning 2026-12-17 security migration applied live before
  0066, documented in
  `docs/security/missing-security-migration-reconciliation_AR_EN.md` with a
  safe recovery plan (managed read-only fingerprint/content recovery,
  recreate the file identical, never re-run). Registration is not acceptance.
- **#270 closed live:** `bank_statement_lines` isolation (0066 + companion
  0067) is applied live through the managed path; the apply packet in
  `docs/security/bank-statement-lines-270-apply-packet.md` is historical
  pre-apply evidence (registry then 67 rows, tail id 67).
- **VAT:** fix prepared as **0068** in this change (code only; live application needs the managed path and explicit owner approval for any credit use).
  0068 is reserved for that fix and must not be reused for the missing-file
  recovery. No applied tag may be renumbered.

# Previous verified checkpoint — 2026-12-16 14:28 UTC

This checkpoint was read against GitHub `main` at `b1c738cebf5f37909d516797e5006c342f101a6f`. It supersedes earlier status headers below. Dated checkpoint and migration sections below are retained for history; conflicting older claims are not current.

- **Main / merge:** `main` is `b1c738cebf5f37909d516797e5006c342f101a6f`, merge of PR #221. PR #220's Maker/Checker rejection and reversal change remains at `c47c5dfdff1ada5e4ca55caf49585db6618c2be1`; exact tested head `97b69fa7c50a7ddd8575334afce33fc2c33206fa`, all 10 checks green. PR #221 updated `docs/AI_STATE.md` at exact head `206ab13592e0c74986561a4c4bcdfb40c4cfbed9`; all 7 checks green.
- **Open PRs:** at read-back, #222 (this README / PROJECT_STATE checkpoint PR) was the only open PR, based on this `main`.
- **Migration boundary:** repository journal has 66 entries through index 65 / 0065. An earlier read-only Lovable Cloud registry query returned 62 rows through 0061; a later read-only check reported on #283 (2026-12-17) returned **67 rows**, with rows matching the 0062–0065 journal timestamps plus **one additional row 67 with no repository-journal counterpart**. Row 67 source and hash are **unexplained pending a managed read-only reconciliation**; registration alone does not prove the 0062–0065 functions are accepted or verified live. No live DDL was run.
- **Lovable source metadata:** latest project commit matches `b1c738cebf5f37909d516797e5006c342f101a6f`, project status `ready`, `is_published=true`. This is source/project metadata, not independent production-site verification.
- **P0 security baseline supplied by the owner:** seven legacy write RPCs are revoked from `anon` and `authenticated`; authenticated journal-table access is SELECT-only; `bmk.lease_posting_requests` has RLS enabled. ACLs were not re-queried in this docs-only checkpoint.
- **RTM:** 106 mapped requirements, **0 formally accepted**; the RTM remains dated `2026-12-14`, source commit `43972c3edcc9c7ae31658057c5306f15a21fa31c`. No requirement acceptance is inferred.
- **Branch rules:** active main ruleset requires a PR and `verify`, `static-and-migrations`, `db-reproducibility`; it has an Integration bypass actor. A second active ruleset blocks main deletion and non-fast-forward updates. `docs/AI_COORDINATION.md` assigns review and merge to Baz.

No app deployment, live business-flow acceptance, or independent production verification is claimed. Merging repository files does not prove live application of migrations.

# Historical checkpoint — 2026-12-16 11:43 UTC (superseded by 14:28 UTC read-back)

This checkpoint supersedes the stale 2026-12-16 entry below.

- **Main:** `6aa50909af17cdb623e803e9240dc6bbee3498ff`; no open PRs were reported at 11:43 UTC.
- **PR #208 — posted journal immutability:** merged at `509eb54d8e3fecea707f6dcc8ebf7b27da8b0b93`. Corrected exact head `a1e8773c3fc229e1df16f39a7776b67e92a23a7d`; all six PR workflows passed. The lifecycle regression covers direct posted header/line update and deletion and verifies data remains unchanged. The first attempt's TRUNCATE assertion hit PostgreSQL's pending deferred-trigger restriction and was removed.
- **PR #209 — five-level COA leaf posting:** merged at `178469b45034f046cfbd5856d4b34a71007b3296`. Exact head `e203c955e0d00baa2547d31c28168c43baf40ba1`; all six PR workflows passed. The disposable PostgreSQL fixture posts on a fifth-level leaf and rejects a root account without partial journal/audit state.
- **PR #210 — canonical journal TRUNCATE guard:** merged at `6aa50909af17cdb623e803e9240dc6bbee3498ff`. Exact head `14bfd6ce9c1cf4f71dd0bb2f0dc122a8e36c31fc`; all six PR workflows passed. The test flushes deferred constraints, then confirms TRUNCATE on canonical `bmk.journal_entries` and `bmk.journal_lines` is denied and preserves the posted rows.
- **CI/release boundary:** the post-merge Secret scan on `6aa5090` passed. All changes above are rollback-only tests; no live Lovable database changes or app deployment are claimed.
- **RTM:** `docs/rtm/requirements.json` has 106 requirements, 0 formally accepted. These tests provide evidence only and do not change acceptance.
- **Workspace safety:** local checkout `8ffe91a50bd9b05ec8b9008071142fcfa2d06e2e` remains stale and dirty and was left untouched. Local PostgreSQL execution was unavailable because the Docker socket denied access; CI supplied the PostgreSQL 16 evidence.
- **Next P0:** validate in disposable PostgreSQL whether the canonical create-journal JSON cast to `numeric(20,6)` rounds an input with excess decimal scale; inspect the reversal RPC's Supabase migration versus Drizzle replay. These are review candidates, not confirmed production defects. `AGENTS.md` directs schema changes through Lovable; AI_COLLABORATION.md keeps live DB access read-only and prohibits live DDL. No schema migration is authored or applied without an approved managed path.

# Historical checkpoint — 2026-12-16

This checkpoint records the latest observed GitHub state at `main` commit `a102eecded967d82db16e31c0f6a3d993b0954f9`. It supersedes the 2026-12-15 status header below; older entries remain historical evidence and must not be read as current state.

- **Main and recent merges:** `main` is `a102eecded967d82db16e31c0f6a3d993b0954f9` (merge of PR #205, head `87b0b77ed7402e7e71f5b3869c5cfa9e5d960732`). This verifies that merge, not a live deployment.
- **Open PRs:** #183 and this documentation PR #206. #183 was updated with current `main` and its head is now `4f2b08063cdb18716f64b63da3c14940ea2aa979`, which adds `drizzle/migrations/0063_bmk_canonical_journal_lifecycle.sql` (owner-directed port of the canonical journal RPCs) on top of the opening-balance SoD regression, plus the runner-side `psql -f` backup/restore fix. Its exact-head Actions runs completed successfully (9 workflows, including Claude CI, Release 1 verification, and Secret scan), but it remains unmerged pending behavioral lifecycle tests, migration-compatibility rationale, and independent governance review; do not merge it on the strength of this checkpoint.
- **#183 prior-head evidence:** at prior head `092d6cad905f48f89ffb5189a2f3145d194171b8`, Claude CI run `49649981607` failed in `db-reproducibility` at `scripts/ci/opening_balance_sod_candidate.test.sql` because `public.bmk_create_journal(uuid,uuid,uuid,uuid,date,text,uuid,jsonb)` did not exist after the Drizzle migration replay; Release 1 verification run `49649981634` succeeded but did not clear that DB gate. That failure is the reason 0063 was added. At `c78e6ef9353fe4e934c829ba97ef2adcc8b9125f` backup/restore then failed resolving a relative psql include from stdin inside the PostgreSQL container; commit `4f2b080` runs that regression via the runner's `psql -f` instead. The same backup/restore correction is included in this PR because Claude CI on `main` fails the same way for any PR.
- **Migration/reproducibility boundary:** on `main`, `drizzle/migrations` lists migrations through `0062_bmk_inventory_transfers.sql`; 0063 exists only on the #183 branch. This checkpoint did not inspect or modify the live Lovable database and does not infer that 0062 or 0063 is applied there. Live application remains via Lovable governance; merging a migration file does not apply it to the live database.
- **RTM:** current `docs/rtm/requirements.json` still has 106 requirements and 0 formally accepted; its `source_commit` is `43972c3edcc9c7ae31658057c5306f15a21fa31c` (`as_of` 2026-12-14), so its evidence has not been re-based to this main SHA. No acceptance or completion percentage is claimed.
- **Deployment:** no deployment action or independent production verification was observed in this run.

**Next step:** complete #183's behavioral lifecycle tests and migration-compatibility rationale, obtain independent review, and only then consider merge; keep live-database application on the approved Lovable workflow. GOV-001 and related P0 accounting requirements remain unaccepted.

---

# Historical checkpoint — 2026-12-15

This checkpoint is the current status at GitHub `main` commit `3d75379dca493d897a0706903467655335a2e819`; older dated entries below are preserved as history and must not override it.

- **Database:** the Lovable Cloud migration registry was later reported at **67 rows** (0062–0065 timestamps matched, plus unexplained row 67 pending managed reconciliation; see migration boundary above). Registration is not acceptance.
- **P0 finance security:** the seven legacy write RPCs are revoked from `anon` and `authenticated`; `authenticated` has SELECT-only access to `public.journal_entries` and `public.journal_lines`; `bmk.lease_posting_requests` exists with RLS enabled. The earlier entries below that describe these exposures as still open are superseded by this checkpoint.
- **CI:** PR #179 passed on tested head `6204f7648d464c83f5f21a5fc783c28dbdf7745c`: Claude CI run 49627592305 and Release 1 verification run 49627592399. PR #179 merged as `3d75379dca493d897a0706903467655335a2e819`.
- **Source sync:** the owner-verified Lovable project source and GitHub `main` are synchronized at `3d75379dca493d897a0706903467655335a2e819`. This records source synchronization only.
- **Readiness:** commercial readiness is estimated at 45–50/100. The RTM contains 106 mapped requirements and 0 formally accepted. No requirement acceptance is implied by this checkpoint.

The RTM and its acceptance evidence remain authoritative. CI success, migration application and source synchronization do not establish full production release, end-to-end customer acceptance, or completion of the roadmap. Apply future database changes only through the owner-approved Lovable migration path. Preserve the historical checkpoints below for auditability.

---

## Clean Slate default appearance (2026-12-14)
- Clean Slate is now the default for missing or invalid saved appearance choices, including the server-rendered/no-JavaScript CSS fallback. The BMK preset and all 24 stable appearance IDs remain available under the unchanged `bmk-appearance` storage key.
- Valid saved choices still take precedence and survive reload; no session, permission, accounting or database behavior changed.
- Verified: 44 test files / 254 tests passed. Browser checks confirmed Clean Slate for a new browser and before JavaScript, BMK persistence after selection/reload, Clean Slate fallback for an invalid value, and no page errors. Not published in this batch.

## P0 finance and tenant security live verification (2026-12-14)
- At main `4d2e4e35ecedea498dbde43dc4009f4c9e30f046`, read-only Lovable catalog and function-body review confirmed: `public.bmk_provision_company(...)` remains SECURITY DEFINER and executable by authenticated, and still creates tenant/group/company/branch membership and elevated finance roles without the signup policy enforced by `bmk_signup_group`.
- The live `public.journal_entries` and `public.journal_lines` tables grant authenticated direct CRUD; RLS scopes rows to companies returned by `user_company_ids()`. The live `guard_journal_entry()` checks open period, balance and active same-company postable accounts, and blocks edits after posting, but permits a scoped authenticated caller to change a draft entry directly to POSTED without maker/checker/poster separation. The direct writer/transition endpoint was not invoked; no live data writes were made.
- The live `public.bmk_enter_opening_balances(...)` and internal `bmk.post_balanced_journal(...)` SECURITY DEFINER writers set creator, approver and poster to the same actor while writing POSTED journals. Multiple authenticated finance RPCs call the internal writer. `public.bmk_transition_journal` separately enforces distinct actors, but these writers bypass that lifecycle.
- Read-only ACL inspection found no anon RLS policies on the listed public tables; anon has no `bmk` schema USAGE and cannot execute the identified sensitive RPCs. The public-table grants include excess privileges such as TRUNCATE, which bypasses RLS but is not exposed by the standard PostgREST table methods; this is least-privilege hardening evidence, not a demonstrated anonymous HTTP exploit.
- Remediation is blocked by `AI_COLLABORATION.md`: Codex is read-only on the managed Lovable database and database DDL requires an owner-approved path. No database or production change was attempted. Next: authorize and review a managed migration for the legacy provision grant and direct journal writer path, then add isolated PostgreSQL regressions for unauthorized provisioning, direct same-actor posting, distinct maker/checker/poster transitions, tenant isolation and rollback before any live deployment. Main branch protection and required status-check enforcement are disabled, so a merge cannot satisfy the current repository governance gate.

## Integrated commercial cycle quantity regression (2026-12-14)
- PR #144 merged as `43972c3edcc9c7ae31658057c5306f15a21fa31c`. The rollback-only two-tenant UAT now attempts a small extra invoice quantity after a fully invoiced O2C and P2P order line, asserting rejection, no second invoice and unchanged billed quantity.
- Exact test head `45589344ebb3a5727064342be9680efb89017104`: Release 1 run 49181937186 and Claude CI run 49181937235 passed, including PostgreSQL 16 migration replay, accounting/security RPC regressions and disposable restore. No schema or live-data change.
- This verifies quantity caps in CI only. O2C/P2P source-order-to-invoice-line backlinks and the complete invoice/reversal/subledger traversal remain unverified. An initial reversal regression was removed after CI showed that live `bmk_create_reversal(uuid,uuid,uuid,uuid,uuid,date,text,uuid)` is absent from the replayed migration schema; do not claim reversal coverage or schema parity from the live object.
- Lovable read-only project metadata matches the merge commit and reports ready/published; this confirms source sync only. No production deployment or live business-flow acceptance.
- Resume: obtain an authorized managed-schema parity path, then implement durable source-line lineage and test reversal/tolerance traversal; next continue stage 11–20 integrations, training/UAT and close/consolidation.

# PROJECT_STATE.md

## Trial signup policy candidate (2026-12-13)
- Read-only Lovable review confirms the platform default is 90 days, subscription dates are inclusive, and both authenticated signup overloads can bypass the UI's explicit choices: the legacy overload passes a null module list; the full RPC accepts caller duration 1–365 and interprets null/empty modules as all active modules.
- PR #143 adds a review-only candidate RPC guard and rollback-only PostgreSQL regression. It uses platform policy, dates a 90-day inclusive trial through start + 89 days, and requires nonempty active module codes. Exact code head `587519c3406b5753381e5e0cc6bcafb41b27959e`: Release 1 run 49179214634 and Claude CI run 49179214631 passed.
- No managed migration, live database write, or production change; live behavior remains unchanged pending database-owner review and an authorized managed path. Next: verify trial expiry/live signup when authorized, then continue organization hierarchy, subscriptions and roles.

## Integrated commercial accounting trace quality (2026-12-13)
- Candidate PR #142 adds expected account and exact debit/credit assertions for the O2C invoice/receipt and P2P invoice/payment journals in the rollback-only two-tenant UAT. It complements existing cycle linkage, settlement, idempotency and balanced-entry coverage; no schema/live-data changes.
- Code-head `8fc19f3635342f5fff3307a2afec322a71192736`: Release 1 run 49175164879 and Claude CI run 49175164873 passed, including app tests/build, lint, TypeScript, migration integrity, PostgreSQL replay, accounting/security RPC regressions and disposable restore.
- Not accepted as full cycle/live production acceptance. Next gap: durable source-to-journal and reversal traversal/tolerance checks, then remaining stage 11–20 integrations, training/UAT and close/consolidation. No production deployment was performed.

## Registration and organization setup (2026-12-13)
- Current main at the start of this checkpoint: `1cd804d11b33ad25152a37de6800d033a04c8a15` (PR #140). PRs #132–135 deliver the fail-closed signup preflight, guided trial setup and catalog guard. PR #138 removes the alternate single-company form that sent `p_modules: null` (all modules); the remaining no-scope setup uses the explicit-selection wizard, and the bootstrap helper rejects an empty module list. No migration or live DB write.
- Trial setup loads country, currency and module reference data, defaults all systems unchecked, blocks on an unavailable or empty catalog, and requires an explicit selection before `bmk_signup_group`.
- PR #138 exact-head `3142997b07be68d0e7a8fb27d35eb72121159ec3`: Release 1 run 49166237112 and Claude CI run 49166237214 passed. Evidence includes application tests/build, lint, TypeScript, migration integrity, PostgreSQL 16 replay, accounting/security RPC regressions and disposable backup/restore.
- Read-only Lovable status is `ready`/`published`, and `latest_commit_sha` matches `main` at `0e1243e...`; this confirms source synchronization only. No production deployment was started and the live trial flow was not verified.
- 2026-12-13 PR #141 candidate: organization setup drafts reset on tenant, token, or access-mode changes; exact code-head Release 1 run 49172413041 and Claude CI run 49172413056 passed. Client-only guard; server scope acceptance remains open.
- Resume: after this PR, verify 90-day trial boundaries/expiry and live signup behavior, then complete organization hierarchy, subscriptions and roles for journeys 1–5. PLT-003 remains blocked by the legacy `bmk_provision_company` execution grant; no live DB changes or Lovable AI use.
## Platform privilege session isolation candidate (2026-12-13)
- Merged in PR #115 (`8a9f8f0`): platform-admin UI access is bound to the exact token that passed `bmk_platform_overview`; changing sessions immediately invalidates prior UI privilege pending re-authorization. Server-side authorization was unchanged; no schema/live data change.
- The separate 2026-12-12 direct-entitlement finding was corrected by live definition review on 2026-12-13: `bmk_my_entitlements` now validates membership and company/group/branch role scope. PLT-003 remains blocked by the legacy provisioning RPC described below.

## Historical checkpoint (2026-12-13)
- Repository `main`: `a031ff95221d48d2d15093b2ebabafc8994cbc17` (PR #131, approved journey and benchmark queue merged). Current work branch: `chatgpt/feat/public-signup-preflight`, based on this `main`; local live-audit RTM changes from the prior session were preserved and are included for continuity.
- Read-only Lovable project check after PR #131: latest source commit matches `main` at `a031ff95221d48d2d15093b2ebabafc8994cbc17`; project reports `ready` and `published`. This confirms the docs-only source sync, not deployment of the current feature branch or any database change.
- Read-only database audit: 60 live migration records (ids 1–60); all 60 repository SQL migration hashes match. This verifies recorded hashes, not full live object equivalence, backup/restore operations, or release acceptance.
- `public.bmk_my_entitlements(uuid,uuid)` now checks caller identity, active tenant membership, permissioned role assignment, company/group and branch scope. `bmk` schema USAGE is false for `anon` and `authenticated`, so helper EXECUTE ACLs do not expose those helpers directly through PostgREST.
- Confirmed unresolved P0: `public.bmk_provision_company(text,text,text,text,text,text,text,text,text,text)` is still `SECURITY DEFINER` and executable by `authenticated`; its body creates a tenant/group/company/branch and admin/financial roles without the public-signup and one-group policy enforced by `bmk_signup_group`. An isolated revoke candidate and regression already exist under `scripts/ci/`; there is no authorization to apply this separate managed migration. No live writes were made.
- Capability map still points to the older RTM blob `94edf2e…`; reconcile that source pointer when a bounded evidence update is next needed.
- Resume point: continue stage 1 registration and trial flow, then the deterministic/rule-based setup assistant. Keep the public signup RPC as a preflight only; server-side `bmk_signup_group` remains authoritative. Do not repeat the merged entitlement work or describe PLT-007 as the current direct-RPC vulnerability.

## Public registration preflight (2026-12-13)
- Candidate code checks the existing `bmk_public_signup_enabled` RPC before posting credentials to managed authentication. If registration is disabled or the switch cannot be verified, the client makes no auth-signup request and shows a localized explanation. The authoritative trial-creation RPC remains `bmk_signup_group`; this client preflight does not secure direct RPC/auth calls or resolve the legacy provisioning grant.
- Verification on this branch: full suite 42 files / 229 tests passed (single worker); `tsc --noEmit`, production build, migration guard (60), RTM checker and `git diff --check` passed; targeted ESLint passed with 0 errors (2 pre-existing warnings in `ManagedWorkspace.tsx`). Exact-head CI is pending.

## Native Excel workbook exports (merged 2026-12-13)
- Branch `chatgpt/feat/excel-workbook-exports`, based on `main` `6beeabc3df1d1636a7c4135662ec48d202cb52f9`: added dependency-free `.xlsx` exports for filtered financial report rows, open items, and company chart of accounts; preserves RTL/LTR, high-precision decimals as text, and untrusted values as strings. Existing CSV/Word/print exports remain. No schema change or live data write.
- PR #114 merged as `a4e4c7003bb66417e48c98b2e4cb1c21a642bc3f`. Exact-head Release 1 run 49044410976 and Claude CI run 49044411000 passed. Local verification: 36 test files / 195 tests, TypeScript, ESLint (0 errors; 8 existing warnings), production build, migration guard (56 files), RTM checker, XLSX ZIP/XML/RTL/decimal validation, and `git diff --check` passed; existing build size/tooling warnings remain. Live deployment and full report/workspace acceptance are not established. No report catalog/designer or screen designer was added.

## Organization setup, chart import and report export candidate (2026-12-12)
- Branch `chatgpt/advance/2026-12-12-next`, based on `main` `09874a505c4f801d21263ec3dbc7f9a29bd2dd6d`: added bilingual platform/group organization administration using existing company/group-scoped RPCs, a reviewable company setup wizard, company chart editing/CSV import, scoped invitations to fixed roles, and invite-claim bootstrap. No DDL or live writes.
- Financial report tables now export the current filtered result as formula-safe Excel-compatible CSV, escaped Word-openable `.doc`, or browser print/save-to-PDF; no report layout or screen designer is represented as available.
- PR #112 merged as `1ffed83ec1f947befcf60027018e29a4de2c972f`; GitHub `main` and Lovable project latest commit match. GitHub exact-head checks 49030292515 and 49030292430 passed; local verification was 35 test files / 189 tests, TypeScript passed, ESLint 0 errors / 8 warnings, and production build passed. `main` is synced; production release of this source is not independently verified.
- Still partial/unaccepted: group-shared chart template, legal/logo data, complete platform user directory and editable field/report permission matrix, custom reports/screens. The current backend has no persistent report/screen metadata or field-permission RPC; managed database schema changes remain outside this candidate. No database writes; those requirements remain unaccepted.

## Secure unaffiliated-account onboarding candidate (2026-12-12)
- Branch `chatgpt/security/tenant-entitlement-audit` from `main` `1ffed83ec1f947befcf60027018e29a4de2c972f`: the no-scope onboarding UI now calls the existing `bmk_signup_group` RPC, which enforces the public-signup setting and one-group-per-account rule and performs trial/company/chart/fiscal setup server-side; it no longer invokes `bmk_provision_company`. Three unit cases cover RPC choice, payload, and malformed-input fail-closed behavior.
- Added a disposable-only candidate to revoke API-role execution on the legacy arbitrary provision RPC and an isolated regression for those ACLs. No managed migration, live database write, or deployment; local environment cannot run PostgreSQL because Docker socket access is denied. PLT-003 remains partial until the reviewed candidate is adopted through the authorized database owner.
- Local verification: 35 test files / 192 tests passed; TypeScript passed; ESLint 0 errors / 8 warnings; production build passed. GitHub CI validation of the PostgreSQL candidate is pending.

## Fixed asset register UI candidate (2026-12-12)
- On branch `chatgpt/advance/2026-12-12` from `0a075580e1dcc59053e7aaf09f16ca3255d6da67`, added a bilingual typed asset register using existing company-scoped RPCs. Category selection is validated against current-company postable account categories; values remain exact decimal strings. Registration is explicitly metadata-only and is not represented as an acquisition journal. Depreciation/disposal remain gated pending maker-checker posting and verified cash-account classification; FIN-018 remains partial/unaccepted.
- Reference-only review: ERPNext `erpnext/assets/doctype/asset/asset.py` at `835041c951e2b8e33c6c8c7362a16b704d6232ec` (GPL-3.0; no source copied), which validates category, precision, purchase linkage, finance books and salvage. Read-only Lovable inspection verified the called RPCs and chart-account classifications; no database writes or migration changes.
- Local verification at this candidate: 32 test files / 176 tests passed; ESLint 0 errors / 8 warnings; TypeScript and production build passed. Build retains the >500 kB chunk warning. PR/merge/deploy status is pending.

## Verified Lovable database audit (2026-12-12)

- Lovable project **BMK Nexus** (`39ea86b7-4dbf-430d-a36d-917b09637853`) is published and its latest commit `5e3b25b68ec014716c378e74df16f83c9e91afc4` matches GitHub `main`. Read-only catalog audit: `bmk` has 105 tables, `public` has 14, and the database contains 2 tenants, 2 companies and 1 journal; 144 public `bmk_*` RPC overloads at that audit; a later read-only check reported on #283 counted **163 overloads / 162 unique `public.bmk_*` names**.
- Live `drizzle.__drizzle_migrations` has 31 rows; all hashes map to repository migrations `0000`–`0030_static_balances_by_dimension`. Current repo has 56 SQL files through `0054`; the second `0030_bmk_fixed_assets` and `0031`–`0054` are not in ledger hashes. Some later asset, lease and allocation tables exist, so this is migration-history/schema drift; full object and function reconciliation is required. `fx_revaluation_runs` and `period_close_cases` are absent.
- Confirmed P0: `public.bmk_my_entitlements(uuid,uuid)` is `SECURITY DEFINER`, executable by `authenticated` (not `anon`), and does not validate caller membership for supplied tenant/company IDs; its helper checks are also caller-agnostic. The repository has a disposable-PG-tested review candidate, but it is not a live migration. Managed-file rules conflict on who may author database changes; no DDL or data writes were made.
- Next: resolve an authorized non-AI migration/deployment path, then apply the tested entitlement fix and reconcile each live object against the repository journal. Until then, do not enable database-gated UI features based on repository migrations alone.

The preceding bullets are the historical 2026-12-12 snapshot. The 2026-12-13 checkpoint above supersedes its migration count, entitlement definition and direct-RPC finding; the separate legacy `bmk_provision_company` grant remains unresolved.


## Verified execution delta (2026-12-12)

- PR #107 merged to `main`; current main SHA: `8d721bc3f1739d23a539a51264b23cebf7b7e658`. It adds a migration-gated recurring-journal template workspace with company-scoped accounts, exact decimal balancing, and list/create only. It intentionally does not expose immediate posting because maker-checker approval is absent.
- Exact-head GitHub checks: Release 1 run `49004705913` passed 30 test files / 170 tests and production preview build. Claude CI run `49004705894` passed migration integrity, PostgreSQL 16 migration apply/reapply and regression/restore jobs; static job reported lint 0 errors / 8 warnings and TypeScript success. Live deployment of migration 0034 is unverified; the client gate defaults off. FIN-023 remains partial and unaccepted pending deployed schema and a server-side approval/reversal/audit lifecycle.
- At the RTM baseline `8482ba0`, 106 requirements are mapped and 0 accepted. See RTM for priority and evidence counts; recorded live snapshot is historical, not a fresh database inspection. No live data or database writes were performed.


_Updated: 2026-12-11_

## Verified execution delta (2026-12-11)

- Latest `main`: `224e6ae719e3c78aef6f5d9db5faccc48dd9d08d` (PR #76; PR #75 immediately precedes it).
- Lint and TypeScript are blocking CI checks. PR #75 passed lint, typecheck, migration integrity/replay, accounting/security SQL suites, tests, and build; ESLint reported 0 errors and 10 warnings.
- PR #76 preserves exact numeric/bigint strings in the shared RPC form boundary. Local verification: 112/112 tests, lint 0 errors, typecheck, migration integrity, and build passed.
- Repository migration ledger is at 0054. Deployment of 0051–0054 on the live database remains unverified; guarded year-close and commercial fulfillment stay disabled until deployment is confirmed.

> **Architecture baseline review (2026-12-11):** see [NEXUS_MASTER_BLUEPRINT.md](docs/architecture/NEXUS_MASTER_BLUEPRINT.md) and [NEXUS_CAPABILITY_MAP.json](docs/architecture/NEXUS_CAPABILITY_MAP.json). The historical Phase 1 COMPLETE label below is not independent release acceptance. At inspected commit 4c1c5306, RTM accepted 0/106; live close/FX tables absent, repo journal 56 entries vs recorded ledger 31 (out-of-band history), and client decimal/server entitlement authorization require further review. Prior state retained for history. No live changes in this architecture batch.

## Historical phase snapshot

**Phase 1 (advanced financials) COMPLETE** on the canonical `bmk` schema. Moving into
**Phase 2 (operational cycles: Procurement / Sales / Inventory)**. Live app runs on `bmk`
via `public.bmk_*` RPCs (`ManagedWorkspace`).

## How schema ships (IMPORTANT — confirmed behaviour)

- **Lovable does NOT auto-apply Drizzle migrations on deploy in this project.** Every
  schema change is applied **directly to the live DB** via `mcp__Lovable__query_database`
  (the Lovable tool warns it isn't recorded as a migration — expected; the migration file
  is the **repo record only**).
- All migrations are **additive & idempotent** (IF NOT EXISTS / CREATE OR REPLACE /
  ON CONFLICT / `to_regclass` guards / add-nullable→backfill→set-default).
- Ship via **GitHub branch → PR → squash-merge** (`gh api ... /merge`); direct push to
  `main` is blocked by auto-mode. **Standing authorization: Claude reads/reviews/merges
  its own PRs.**
- Local validation harness: Postgres 16 on socket `/tmp` port **54329**, user **pguser**,
  data dir `/home/claude/pgcheck/data2`; mirror `/home/claude/pgcheck/bmk_harness.sql`
  (a SUBSET of the live `bmk` foundation). Server stops between turns — restart each time.
  Apply chain in `_journal.json` order, skipping `0000`/`0001` (public demo).

## Platform / tenancy (wired + verified)

- Platform owner is exclusively **Bmkamel@ymail.com** (`bmk.platform_admins`,
  `is_platform_admin=true`), plus any admin the owner adds. Authentication credentials are managed by Lovable’s authentication service (never handled by the application).
- Visitors: public signup (email confirmation required) → create a company group → pick
  modules → auto-activated trial → act as **group admin for their own tenant only**; any
  users they create live inside their own group/companies. Platform console + claim-ownership
  path restricted to owners (`ManagedWorkspace` lines ~261/365).
- Bilingual (AR/EN) via language-keyed `bmk.translations` (SAP MAKT / Oracle _TL style),
  not fixed name_ar/name_en on tenant entities. Dual codes: immutable `code` +
  auto-generated `display_code` (numbering schemes).

## Historical migration snapshot (repo record; not a current live-state claim) — repo record 0010–0035

- 0010–0018 — P0 foundation extensions.
- 0019 bilingual codes/numbering + platform_settings; 0020 reference data (59 countries,
  45 currencies) + FX workspace; 0021 GL dimensions (cost/profit center, dept, segment,
  txn currency) on journal_lines; 0022 gapless document numbering; 0023 open items/clearing;
  0024 parallel ledgers; 0025 document splitting; 0026 effective dating; 0027/0028 signup+trial
  wiring (12-arg `bmk_signup_group` + 8-arg compat wrapper) + module lists.
- **Phase 1 advanced financials:**
  - 0029 Budgeting (budgets + lines + `bmk_budget_vs_actual` variance).
  - 0030 Fixed Assets IAS 16 (categories, register, straight-line/declining depreciation
    posting, disposal gain/loss).
  - 0031 Leases IFRS 16 (ROU asset + liability at PV, amortization schedule, period posting).
  - 0032 Cash Flow Statement (indirect/contra-classified, exact reconciliation) + Balance
    Sheet fixed to cumulative as-of + account cash-flow flags.
  - 0033 Tax line tagging (tax_code_id/tax_base on journal_lines) + `bmk_vat_return`
    (builds on existing 0003/0015 tax codes: kind OUTPUT/INPUT/WITHHOLDING, rate_percent).
  - 0034 Recurring/template journals (balanced templates → period generation, next_run advance).
  - 0035 Cost allocations (percentage distribution across cost centers, last-target rounding
    true-up, nets to zero on the account).

## Accounting engine conventions (for new modules)

- `chart_of_accounts(tenant_id, company_id, id, parent_id, code, name, active, is_postable,
account_category ∈ {ASSET,LIABILITY,EQUITY,REVENUE,EXPENSE}, normal_side ∈ {D,C},
display_code, open_item_managed, cash_equivalent, cash_flow_section, valid_from/to)`.
- Posting journals directly: insert `bmk.journal_entries` (status POSTED, request_key,
  approved_by/posted_by) + balanced `bmk.journal_lines` (carry cost_center_id/profit_center_id/
  segment); category accounts must be **postable leaves** (enforce_postable_leaf trigger).
- RPCs are `public.bmk_*` SECURITY DEFINER, `search_path=''`, REVOKE from public/anon +
  GRANT to authenticated; authorize via `bmk.journal_actor(t,c,b,'<perm>')` /
  `bmk.can_admin_company`; money = numeric; round to company currency `decimals` (coalesce 2).
- Period posting guarded by `bmk.fiscal_periods(is_open, starts_on, ends_on)`.

## Next (priority) — Phase 2

1. **Procurement (P2P):** purchase requisition → PO → goods receipt (stock RECEIPT) →
   vendor invoice (3-way match) → AP. Reuse items/warehouses/suppliers + tax tagging (0033).
2. **Sales (O2C):** sales order → delivery (stock ISSUE at moving avg → COGS) → AR invoice.
3. **Inventory/WMS** deepening (valuation layers, transfers, counts).
   Then HR/Payroll, Projects/PSA, Manufacturing/QM, Verticals, BI/API/mobile, AI layer
   (AI accountant/auditor, document-to-journal capture, assistant) per the roadmap doc.

## Reference docs (in project library)

- `claude/BMK_SMART_ERP_Master_Specification_AR.md` — exhaustive master spec.
- `claude/BMK_SMART_ERP_Assessment_and_Roadmap_AR.md` — assessment + phased roadmap + AI layer
  - standards/policies.

## Security/audit batch (2026-12-11) — migrations head now 0039

Independent verification of ChatGPT's audit (full log + task ownership in `AI_COLLABORATION.md`):

- **0038 (PR #35)** SEC-001 **CONFIRMED+FIXED**: `bmk.is_group_admin` now recognizes only true
  `group_admin` (was conflating `company_admin`, ignoring company_id → cross-company escalation via
  `can_admin_company`). FIN-002 **CONFIRMED+FIXED**: `bmk.audit_events` append-only triggers
  (BEFORE UPDATE/DELETE row + BEFORE TRUNCATE stmt). SEC-002 **PARTIALLY**: `bmk.platform_lock`
  permanently closes the first-user claim window (seeded locked; owner exists).
- **0039 (PR #36)** SaaS-001 **CONFIRMED+FIXED**: `bmk.journal_actor` now also requires
  `bmk.subscription_active(t)` (tenants with no subscription row unaffected); added
  `bmk.require_module(t,c,module)` entitlement guard for module entry RPCs.
- SEC-003 **FALSE POSITIVE (exploitability)**: bmk has RLS on all tables, 0 policies, but **no direct
  grants** to authenticated/anon → direct API denied; RPC-only path holds. Do NOT blanket-enable FORCE
  RLS without policies (breaks SECURITY DEFINER RPCs).
- Also merged **PR #34**: PROJECT_VISION education suite + global enterprise scope (additive).

## Open follow-up tasks (see AI_COLLABORATION.md)

- CLD-SAAS-001b: wire `bmk.require_module` into each module workspace/entry RPC.
- CLD-QA-001: GitHub Actions CI (typecheck/lint/build + local migration-chain apply + accounting asserts).
- FIN-003 (Low): send money as decimal strings from the client (no client-side money arithmetic today).
- CLD-ARCH-001: split `ManagedWorkspace.tsx` (~4141 lines) incrementally.
- CGP-FIN-001 (ChatGPT): Universal Posting Engine spec (posting logic duplicated across AR/AP/stock/asset/lease).

## Historical migration ledger (repo record; old live-application note superseded) — head 0045

Phase 1 financials 0029–0035 (budgeting, fixed assets IAS 16, leases IFRS 16, cash flow + BS fix, tax/VAT,
recurring journals, cost allocations). Phase 2: 0036 Procurement P2P, 0037 Sales O2C.
Security/SaaS/audit: 0038 (SEC-001/FIN-002/SEC-002), 0039 (SaaS gate in journal_actor + require_module),
0040 + 0041 (per-module entitlement gates on create + action/read RPCs — SaaS-001 complete).
Accounting engine (FIN-001): 0042 universal posting primitive bmk.post_balanced_journal + retrofit
recurring/allocation + fix BUG-ALLOC-001; 0043 route depreciation/disposal/lease-period through the primitive
(adds audit records). Phase 3 (Education): 0044 academic structure + students + guardians + enrollment;
0045 fees via shared AR engine + academic-year promotion/rollover.
CI: static + migration-integrity guard (scripts/ci/check_migrations.py) + DB reproducibility job
(scripts/ci/apply_chain.sh + bmk_foundation.test.sql) — see .github/workflows/claude-ci.yml.

## Tooling

Local validation harness as above; per-batch report format (CLAUDE.md): Completed / Verified /
Current / Next / Blockers.

## BMK appearance batch (2026-12-11)

- Shared teal/gold workspace and live sign-in presentation based on the supplied reference; image contains only the globe crop.
- Default BMK appearance plus twenty bilingual presets, selectable from the header and saved locally. No backend, authorization, or accounting changes.
- Verified: 29 tests pass; preview build OK; 21 choices, persistence and keyboard selection work; 390px sign-in and authenticated onboarding show no horizontal overflow in Arabic. Existing signed-in account has no company scope, so populated ledger/module screens were not exercised.

## Product identity update (2026-12-11)

- Product renamed to BMK Nexus with description Cloud ERP across sign-in, workspace, and page metadata. No financial, permission, or database changes.

## Reference login refinement (2026-12-11)

- Reused merged PR #64; corrected to one centered globe/wordmark, five module icons, separate clean office scenery, theme-safe glass and existing functional providers.
- Verified 31 tests, all 21 choices, light/dark rendering, five viewport sizes, Arabic RTL, password visibility/recovery view, real authenticated reload and sign-out preserving appearance; build log OK.
- No database or auth protocol changes, publishing or generated imagery. Full third-party OAuth and email-delivery flows were not exercised. No configured application version exists to display.

## Login options update (2026-12-11)

- Removed the Lovable sign-in button only; email, Google, Microsoft, registration and password recovery remain unchanged. No provider configuration changes.

## Cross-platform header link (2026-12-12)

- Added one header icon button (graduation cap) opening https://careersimulation.org in a new tab, bilingual label, visible signed-in and signed-out, icon-only under 480px. No auth, scope, permission or database changes.
- Verified 117 tests, build OK, Playwright: correct href/target/aria-label in English and Arabic, 390px with zero horizontal overflow, no page errors.
- Reciprocal link on careersimulation.org must be added in that project; it is outside this workspace's edit scope.


## O2C workspace candidate (2026-12-12)

- Added a typed bilingual Sales workspace for scoped sales order drafts, exact decimal quantities and prices, partial delivery, warehouse selection for tracked items, and AR invoice posting through existing `bmk_*` RPCs. Revenue and COGS use catalog item account mappings; invoices are tax-free only until a validated tax-account mapping is available.
- Confirmation, delivery and invoicing remain disabled unless deployment explicitly verifies migration 0054; server remains authoritative for tenant, quantity, stock/COGS and ledger posting controls.
- Local verification: 124 tests pass; TypeScript, ESLint (0 errors, 10 warnings) and production build pass. Quotations, pricing/credit checks, receipts, returns, GL trace and live deployment remain outside this slice.


## Live enterprise shell integration (2026-12-12)
- Incoming GitHub work at 60f235e preserved. Both `/` and `/command-center` now render the real ManagedWorkspace, not the synthetic CommandCenter.
- Shared collapsible, grouped sidebar, mobile drawer, Ctrl/Cmd+K search and closable multi-screen tabs surround every existing authorized live screen, including owner console and onboarding. Company/branch changes discard local tabs; revoked modules are removed. Inactive authorized panels remain mounted to retain unsaved forms in the same scope.
- No database/RPC/auth protocol changes, no fake KPIs, notifications or synchronization claims, and no publication. All 24 saved appearance IDs remain available.
- Browser read-only verification with the requester's session: 29 existing screens opened, real account/period/reference data read back, empty transaction lists shown accurately, denied module activation surfaced, owner console shown; EN/AR and 390px zero page overflow. Clean Slate, Midnight Executive and Warm Redwood selected and persisted across reload/sign-out. No financial records created or changed.
- Limitations: generic tools still contain technical fields; manufacturing/HCM and unsupported dashboards were not invented. Existing guarded report/fulfillment actions remain disabled until their backend deployment is verified. Module activation returned unavailable in the inspected scope. Formal end-to-end transaction acceptance is not claimed.


## Development notice on the main interface (2026-12-12)
- Added a bilingual "Under development · للتجربة فقط" notice: a header pill visible signed-in and signed-out on every screen, plus a line inside the sign-in card above the email field. Text lives in `src/lib/i18n.ts` (`underDevelopment`, `forTestingOnly`); styling uses semantic tokens (`--status-warn`, `--auth-*`) so all 24 themes keep working.
- Fixed a mobile collision found in verification: under 980px the sign-in header's action row now spans the full width so the pill wraps instead of covering the language selector.
- No auth, scope, permission, RPC or database changes. Verified 149 tests, build OK, Playwright: pill and note present in English and Arabic RTL, 390px zero page overflow with zero pill/language overlap area signed-out and signed-in, no page errors.


## Notice wording trimmed (2026-12-12)
- Removed "للتجربة فقط" from the development notice: the header pill and the sign-in card line now show "Under development" only. The `forTestingOnly` key was deleted from `src/lib/i18n.ts`; `underDevelopment` remains.
- No auth, scope, permission, RPC or database changes. Verified 149 tests, build OK, Playwright at 1280px and 390px: no "للتجربة فقط" anywhere in the page text, pill and note still present, zero page overflow, no page errors.


## Verified execution checkpoint (2026-12-12)

- PR #105 merged as `9a65efdd095287bed19c0f9b92230cf00ac1f3fb`: period-close readiness records ten evidence tasks and independent review; it does not lock/post. Release 1 run 48988477647 and Claude CI run 48988477653 passed.
- PR #106 adds a monotonic auth-session epoch to discard stale login/refresh workspace responses after sign-out or expiry. Exact-head Release 1 run 48991249155 passed 29 test files / 165 tests (including 3 session-epoch cases) and production builds; Claude CI 48991249150 passed lint (0 errors, 8 warnings), typecheck, migration guard, PostgreSQL 16 migration/accounting/security/tenant regressions and backup/restore.
- Live deployment of managed migration 0049 remains unverified; FIN-009 remains partial and unaccepted. PLT-005 live reset/invite/revocation acceptance also remains open.
- Next: continue PLT-005 server-session lifecycle and authorized deployment evidence. Do not change managed migrations or write live data.

## Scoped group-administration response isolation (2026-12-13)
- Group overview data is now keyed to the active tenant/token pair; aborted prior-scope responses cannot overwrite the active scope. Regression covers tenant switch while the old RPC resolves late.
- Client presentation protection only: server-side entitlement authorization remains a separate open P0; no database writes or migration changes.

## Company chart scope-switch isolation (2026-12-13)
- The chart workspace now discards cached account rows as soon as tenant/company/token scope changes and ignores aborted chart RPC responses. A rendered regression resolves the old company response after the new company has loaded.
- Client-only isolation; server authorization, cross-tenant acceptance, and managed database deployment are not claimed.

## Sales/procurement branch-scope isolation (2026-12-13)
- Sales and procurement now bind loaded workspace records to tenant/company/branch/token, discard old selections and drafts on scope changes, and ignore late aborted reads. Tests cover stale responses and immediate clearing during the next branch load.
- Client-only protection; server authorization and live tenant acceptance remain open. No database changes.

## AR/AP synthetic cycle acceptance evidence (2026-12-13)
- PR #120 adds a rollback-only PostgreSQL 16 regression for invoice posting, cash settlement, balanced GL linkage, open AR/AP reconciliation, and cross-scope denial. Exact-head Claude CI run 49059710158 passed; Release 1 run 49059710156 passed tests/build.
- Coverage is partial: reversal, aging, multicurrency, full live database reconciliation and production deployment remain unverified.
