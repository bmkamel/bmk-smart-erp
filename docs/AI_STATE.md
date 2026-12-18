# AI State — BMK Nexus (single source of truth for Baz ⇄ ChatGPT)

Updated by Baz after every merge. Read this before starting any session.
Protocol: `docs/AI_COORDINATION.md`.

- **Last updated:** 2026-12-18 (Asia/Dubai)
- **main at last update:** `e76b71e136f4e5cbcb78733209ac9426253c79da`
  (merge of PR #317; later commits may follow).
- **Lovable:** project BMK Nexus, published, bmknexus.com. Database on
  Lovable Cloud. Credits for necessity only.
- **Sync:** Lovable ⇄ GitHub in sync; Lovable app has ruleset bypass for
  direct pushes; force-push/deletion of `main` blocked for everyone.

## Verified state

- 2026-12-18: PR #318 merged (main `5df771a`), published free, live bundle
  verified (bank-reconciliation 0074 gate message present, flag off).
  Governed generation (migration 0075, code only): legacy depreciation/
  recurring direct posters were revoked in 0060, leaving manual-line entry
  only with no register link. 0075 adds server-generated depreciation
  (register-computed lines) and recurring (template lines) governed requests,
  duplicate-per-period guard, and register side effects (depreciation_runs +
  accumulated depreciation; recurring_runs + next_run) applied only at
  posting (maker/checker/poster or atomic direct policy). UI generation
  section gated by `VITE_BMK_GOVERNED_GENERATION_0075_APPLIED`. NOT live
  until owner-approved managed application of 0070-0075 + live verification.
  Workflow CI wiring for the new SQL regressions remains blocked by the
  GitHub App workflows permission (403, see #303); patch kept locally.

- 2026-12-18: canonical bank reconciliation (migration 0074, code only) —
  0071 bank import/match validated legacy `public.cash_accounts` /
  `public.journal_lines` while treasury/governed journals live in `bmk.*`,
  so it could never reconcile real data. 0074 adds `bmk.bank_statement_lines`
  (dedupe key, one-match-per-journal-line), scoped workspace/import/match
  RPCs (treasury permissions, exact-amount posted-line match, audit), revokes
  the legacy-table RPCs, and wires Treasury UI (governed posting defaulting
  to treasury receipt; bank reconciliation gated by
  `VITE_BMK_BANK_RECONCILIATION_0074_APPLIED`). Assets/recurring governed
  inboxes now default to depreciation/recurring kinds. NOT live until
  owner-approved managed application of 0070-0074 and live verification.

- 2026-12-18: per-company posting policy (owner directive) — Setup Wizard and
  Configuration Center choose `direct` (save posts automatically, for companies
  without enough users) or `maker_checker_poster` (safe default); migration
  0073 enforces it server-side for manual journals and governed requests with
  balance/period/account/scope/audit checks retained. Code only until
  owner-approved managed application of 0070-0074 and live verification.

- 2026-12-18: PR #315 merged (0069 sync, 0070 accounts ACL, 0071 governed
  maker/checker/poster posting + bank import/match, contract types) — code
  only, NOT live; live apply of 0070-0074 needs owner-approved Lovable
  managed path (credit question explicit). Governed inbox UI gated by
  VITE_BMK_GOVERNED_POSTING_0072_APPLIED until verified live. VAT 0068/0069
  applied live earlier (registry 71). RTM still 0/106.

- Migration registry **69 rows live** after 0066/0067 (reported 2026-12-17;
  journal 68 entries idx 0–67, prefix 0056 absent, 0030 duplicated). Exactly
  one live row has no repository file: the former tail row 67, a morning
  2026-12-17 security migration applied live before 0066 — see
  `docs/security/missing-security-migration-reconciliation_AR_EN.md`
  (managed read-only fingerprint/content recovery, recreate identical, never
  re-run; registration is not acceptance). **#270 closed live**
  (`bank_statement_lines` isolation, 0066+0067). VAT fix in progress as
  **0068** (prepared in this change; code only until managed application).
  P0 exposures closed (legacy write RPCs revoked, journal tables SELECT-only
  for authenticated, `lease_posting_requests` RLS on).
- PR #212 (docs checkpoint), PR #217 (setup draft persistence, merge
  `ae1b78e`), PR #218 (GOV-002 evidence gap, merge `2336336`, closes #214)
  PR #220 (Maker/Checker reject + reversal, merge `c47c5df`, closes
  #213) and PR #222 (README/PROJECT_STATE checkpoint, merge `bf4acec`,
  closes #215) merged 2026-12-16. Repository journal now includes 0062–0067;
  0062–0065 timestamps matched live registry rows, but registration alone
  does not prove acceptance/verification live.
- GOV-002 remains partial / not accepted; RTM 0/106.
- 2026-12-17 merges (all 7/7 checks on exact head, verified independently):
  PR #232 (#231 onboarding jurisdiction test), PR #234 (#233 bank-statement
  ACL CI wiring; the production `bank_statement_lines` exposure was later
  closed live as #270 via 0066/0067, registry 69 rows), PR #236 (#235 PLT-009 evidence), PR #242 (#241 FIN-002 opening
  balance CI), PR #237 (#228 O2C VAT/tenant isolation), PR #238 (#229 Sales
  action notices), PR #240 (#239 branch-scoped journal authorization).
- Lovable free Publish 2026-12-17 exposed that untracking `.env` (PR #226)
  broke the live build config; `.env` restored publishable-only (see
  AI_LESSONS). Verify live after every publish.
- Commercial readiness ~45–50/100; RTM formal acceptance still the gap;
  payments/legal/SEO not yet done.

## Open claims

- #224 claimed by Baz (contact info; live verification pending publish fix),
  #227 claimed by chatgpt (GOV-005, no PR yet), #230 `status:ready`
  (Inventory + Purchasing audit). No open PRs at this update.

## Next tasks (in order)

1. Fix drifted docs (README / project description / PROJECT_STATE) to match
   current implementation, record 0060/0061 closure.
2. Close P0 RTM requirements one by one with acceptance evidence + tests.
3. `.env` hygiene, security headers (CSP/frame-ancestors), MFA for admins.
4. Legal pages + payments + SEO before any commercial push.

## Blockers / owner decisions pending

- Legal entity/country for BMK Nexus: unconfirmed.
- Live DDL / publishing / auth / secrets: Bassem approval required, always.
- Missing security-migration file (former registry row 67): managed
  read-only reconciliation pending owner approval incl. explicit credit
  question; never re-run it, never renumber applied tags, 0068 reserved
  for the VAT fix. See
  `docs/security/missing-security-migration-reconciliation_AR_EN.md`.

## Do not redo / do not break

- Do not re-apply or edit migrations 0060/0061 or 0066/0067; do not re-run
  the missing morning security migration once recovered; do not reopen legacy write
  paths; do not weaken required checks (`verify`, `static-and-migrations`,
  `db-reproducibility`); do not work from a state older than this file.
