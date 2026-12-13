## Owner-approved standing execution policy (2026-12-12)

This owner-approved policy supersedes historical role assignments below wherever they conflict. Codex may autonomously execute authorized P0–P4 engineering from the latest `main`, inspect open PRs and incomplete branches first, continue unfinished work without duplication, and deliver the largest coherent dependency-safe functional batch. Use the approved vision, architecture, RTM, and registered references; prefer shared engines and established components. Preserve tenant and authorization boundaries, accounting/data integrity, the 21 themes, Arabic RTL/English LTR, responsive behavior, and product independence.

Do not use Lovable AI, send it prompts, consume its credits, or incur additional paid services. Do not bypass managed database ownership, edit historical/applied migrations or generated contracts, write live data, or claim deployment based on a merge. Use additive, compatible changes only where authorized; validate migrations in isolation and report live deployment as unverified unless directly evidenced. Never weaken security or accounting controls to pass tests.

## مرجعية قاعدة بيانات BMK Nexus (2026-12-12)

قاعدة البيانات القانونية هي قاعدة Lovable المُدارة، ومخططها `bmk`. لا تستنتج حالة هذه القاعدة من موصلات أو مشاريع تطوير أخرى؛ استخدم واجهة Lovable المخوّلة لإثبات حالة المخطط والترحيلات. أسماء مكتبات العميل ومتغيرات البيئة تفاصيل تنفيذية ولا تعني أن هناك مشروع قاعدة بيانات منفصلًا.

**قاعدة حوكمة المخطط:** بسبب تعارض تعليمات المستودع حول تأليف ملفات `drizzle/migrations/` وتطبيقها، يعتمد التنفيذ الآمن حاليًا القراءة فقط لقاعدة Lovable واختبارات PostgreSQL المعزولة. لا ينشئ Codex أو يطبق DDL حيًا إلى أن يُعتمد مسار ترحيلات غير معتمد على وكيل Lovable بوضوح؛ يتولى مالك قاعدة Lovable أي نشر لاحق. هذا يعلو على السجلات التاريخية التي تصف تطبيقًا مباشرًا للترحيلات.

**تفويض المالك 2026-12-13:** أُجيز لـCodex إعداد ترحيل إضافي للتحقق من نطاق `public.bmk_my_entitlements(uuid,uuid)` واختباره في PostgreSQL معزول. هذا التفويض لا يشمل تطبيق الترحيل على قاعدة Lovable الحية.

**نتيجة التحضير 2026-12-13:** الفرع `chatgpt/fix/entitlement-rpc-scope` يضيف 0055، يحافظ على توقيع RPC وEXECUTE للمستخدمين `authenticated`، ويتحقق من عضوية نشطة وتعيين دور صالح على الشركة/المجموعة مع مطابقة الفرع. اختبارات PostgreSQL 16 المحلية طبّقت وأعادت تطبيق السلسلة (55 ترحيلًا بعد استثناء 0000/0001) واجتازت اختبار الدور المالي محدود الشركة والعضو بلا دور والعزل ومصفوفة المرشحات المرتبطة. لم يُطبق الترحيل حيًا؛ القبول والنشر غير مدّعيين.

For each functional batch, inspect the exact diff and head SHA; run applicable focused and integrated tests, type checks, lint, build, migration/accounting/security gates as applicable; report actual results. Create/review/merge a PR only when all repository governance and quality gates pass. After merge, verify `main` synchronization and continue with an independent next batch when possible. Update existing project/RTM records only with concise evidence; do not mark requirements accepted, deployed, or verified without their criteria and evidence. Finish each execution report in Arabic with the commit SHA, tests, PR/merge/deployment status, blockers, and exact resume point.

Scheduled execution is paused at the owner's request. Do not recreate or resume scheduled tasks unless the owner explicitly requests it.

# AI_COLLABORATION.md — BMK SMART ERP

Shared coordination ledger for parallel engineering.

## Role split (decided 2026-12-11)
- **ChatGPT Code** — implements P1→P4 + all industry packs (backend `bmk` modules) via GitHub PRs.
- **Lovable** — finishes P0 platform/infra + builds the full user interface (frontend; calls `bmk_*` RPCs only).
- **Claude** — REVIEW + FIX + QA/tests; applies merged migrations to the live `bmk` DB (Lovable does not
  auto-apply); merges PRs. Every incoming PR passes Claude's review gate (architecture conformance, migration
  additive/idempotent + chain validation, end-to-end RPC tests not math-only, accounting correctness, security,
  then live apply). Full prompts + the review gate: project doc `claude/AI_PROMPTS_HANDOFF.md`.
GitHub is the single source of coordination. Branch naming: `claude/...`, `chatgpt/...`, `shared/...`.
Economy First: no Lovable AI agent calls for implementation; changes applied directly to the live Lovable DB
(migration files are the repo record) and shipped via branch → PR → squash-merge.

## Independent audit verification (2026-12-11, Claude, against live DB `xazmhnpvaayybgfexxui`)

| Finding | Severity | Verdict | Evidence | Action |
|---|---|---|---|---|
| SEC-001 is_group_admin conflates group/company admin | Critical | **CONFIRMED** | `bmk.is_group_admin` had `role_code IN ('group_admin','company_admin')` ignoring company_id → `can_admin_company` true for every company in tenant | **FIXED** 0038: is_group_admin = group_admin only |
| FIN-002 audit trail not append-only | High | **CONFIRMED** | no triggers on `bmk.audit_events` (pg_trigger = none) | **FIXED** 0038: BEFORE UPDATE/DELETE/TRUNCATE block triggers |
| SEC-002 first-user platform claim | Medium | **PARTIALLY CONFIRMED** (window closed; owner set) | `bmk_claim_platform_admin` allowed claim when table empty | **FIXED** 0038: permanent `bmk.platform_lock`, seeded locked (owner exists) |
| SEC-003 RLS enabled, 0 policies, 24/86 FORCE | — | **FALSE POSITIVE (exploitability)** | `pg_policies(bmk)=0`; **no direct grants** to authenticated/anon on bmk tables → direct API denied; RPC-only path | No RLS change (blanket FORCE RLS without policies would break SECURITY DEFINER RPCs). Added as CI guard task CLD-SEC-CI. |
| SaaS-001 subscription/entitlement enforcement in all paths | — | **NOT YET VERIFIED** | pending read of subscription_active/company_module_enabled/journal_actor | Claude next batch |
| FIN-001 multiple posting paths / unify engine | — | **PARTIALLY CONFIRMED** | AR/AP/stock/asset/lease each post directly; shared guards (balance, period, SoD) exist but logic duplicated | Design: Universal Posting Engine — ChatGPT to spec, Claude to implement |
| FIN-003 JS Number for money | — | **NOT YET VERIFIED** | server amounts are `numeric`; client `ManagedWorkspace.tsx` formatting pending review | Claude next batch |
| DB-001 repo vs DB migration drift | — | **CONFIRMED (by design)** | Lovable does not auto-apply migrations here; applied directly, files are repo record | Documented in PROJECT_STATE; CI reproducibility task |
| ARCH-001 ManagedWorkspace.tsx > 4000 lines | Medium | **CONFIRMED** | single file ~3935+ lines | Incremental split — Claude, low priority |
| QA-001 CI/CD accounting+security gates | — | **CONFIRMED** | no GitHub Actions on latest commits | Claude: add CI (typecheck/lint/build + migration-chain apply + accounting assertions) |

## Task ownership
- **CLD-0038** Security hardening SEC-001/FIN-002/SEC-002 — Claude — DONE (0038, PR #35, live).
- **CLD-SAAS-001** Subscription gate in journal_actor + require_module — Claude — DONE (0039, PR #36, live).
- **CLD-0040** Per-module entitlement gates at create entry (save_po/so/asset) — Claude — DONE (0040, PR #39, live).
- **CLD-QA-001** CI: static + migration-integrity guard (file<->journal, additive-only; lint/typecheck advisory) — Claude — DONE (PR #38). Follow-up: DB-service job applying the chain + accounting asserts (needs bmk foundation in repo — DB-001).
- **CLD-SAAS-001b** require_module on remaining procurement/sales/fixed-assets action + workspace RPCs — Claude — DONE (0041, PR #41, live). SaaS-001 now enforced on every path.
- **CLD-DB-001** Reproducible bmk foundation fixture + apply-chain CI job (postgres service) — Claude — DONE (PR #42). Verified: 82 bmk tables / 112 bmk_* funcs, chain applies+re-applies clean.
- **CLD-FIN-003** Send money as decimal strings from client (no client-side money arithmetic today) — Claude — OPEN (low; pairs with ARCH-001).
- **CLD-ARCH-001** Split ManagedWorkspace.tsx (~4141 lines) into modules — Claude — OPEN (low priority).
- **CLD-FIN-001a** Universal posting primitive `bmk.post_balanced_journal` + retrofit recurring/allocation — Claude — DONE (0042, PR #44, live).
- **CLD-FIN-001b** Route asset depreciation/disposal + lease-period posting through the primitive (adds audit records) — Claude — DONE (0043, PR #45, live). Remaining: AR/AP/stock canonical RPCs already enforce their own controls; migrate onto the primitive only if consolidating further — OPEN (low priority).
- **CLD-EDU-001** Education core — academic structure, students, guardians, enrollment (capacity/duplicate guards, bilingual) — Claude — DONE (0044, PR #46, live).
- **CLD-EDU-002** Education fees via shared AR + academic-year promotion/rollover (prior records preserved) — Claude — DONE (0045, PR #47, live).
- **CLD-EDU-003** Gradebook/results + attendance + timetabling (no-conflict) + result moderation/publication gates — Claude/ChatGPT — OPEN (next education slice).
- **BUG-ALLOC-001** `bmk_save_allocation` (0035) runtime failure: declared `x jsonb` and reused `x` as a jsonb_array_elements alias → "column reference x is ambiguous"; function was broken on live for every call. Verdict NEW FINDING / CONFIRMED. Fixed in 0042 (alias → `el`); verified end-to-end (save + run → balanced allocation journal, audit written). Caught because the 0035 test checked the distribution math, not the RPC itself — lesson: exercise the RPC end-to-end, not just the computation.
- **CGP-FIN-001** Universal Posting Engine architecture spec (full business-events/rules/determination layering; Claude has delivered the posting primitive as the foundation) — ChatGPT — OPEN.
- **CGP-SEC-003** Formal RLS policy design (only if direct table grants are ever introduced) — ChatGPT — OPEN.

Rule: do not rewrite files/functions another agent owns without coordination here. Code/tables/screens existing ≠ feature complete.

## ChatGPT P1 batch — FX and close readiness (2026-12-11)
- **CGP-FIN-FX-001** — ChatGPT — IMPLEMENTED ON BRANCH / VALIDATION BLOCKED: 0048, dedicated foreign-currency cash GL revaluation at open period-end; GL-derived signed exposure and carrying balance, exact-date closing rate, separate maker/checker/poster, stale-snapshot checks, unique active run and retry protection, audit; posts only through `bmk.post_balanced_journal`. No new module code: existing `gl` entitlement. Branch `chatgpt/feat/p1-fx-close`.
- **CGP-FIN-CLOSE-001** — ChatGPT — IMPLEMENTED ON BRANCH / VALIDATION BLOCKED: 0049, ten evidence-based checklist tasks, independent review and current automated GL/period/FX checks. REVIEWED explicitly does NOT lock the period. Same branch.
- **Tests:** `scripts/ci/p1_fx_close.test.sql` seeds a disposable company and invokes the public RPCs (gain +10, next loss -20, balance 360; SoD, cross-tenant, disabled entitlement, suspended subscription, stale rate, retry; close incomplete evidence and pending-journal blockers). Written, **NOT EXECUTED**. ChatGPT runtime has no postgres/psql and cannot download packages (DNS unavailable). Run `bash scripts/ci/apply_chain.sh` then `psql -v ON_ERROR_STOP=1 -f scripts/ci/p1_fx_close.test.sql` against the same disposable DB. No PR opened yet: local validation is mandatory before opening PR. Claude may run the chain and tests, review/fix the branch, and open the PR only after acceptance. Do not apply to live before acceptance.
- **Frontend handoff (Lovable, after backend validation):** FX RPCs `bmk_prepare_fx_revaluation(t,c,p_cash_account,p_as_of,p_gain_account,p_loss_account)`, `bmk_fx_revaluation_action(t,c,p_run,p_action,p_reason)` (approve/post/cancel), `bmk_fx_revaluation_workspace(t,c)`; use amount strings from workspace, company-wide roles, show status and errors, never send exposure amounts/rates. Close RPCs `bmk_start_period_close(t,c,p_period)`, `bmk_attest_period_close_task(t,c,p_case,p_task,p_evidence)`, `bmk_review_period_close(t,c,p_case)`, `bmk_period_close_workspace(t,c,p_period)`; display REVIEWED as review only, not CLOSED. No live RPC availability assumed.
- **Open follow-up / production blockers:** legacy `bmk_fx_revalue` (0018) and `bmk_close_fiscal_year` (0013) remain unchanged; coordinate cutover, no bypass of new controls. Legacy close creates a next-year brought-forward journal while 0032 reports cumulative balances; reconcile/report-test to avoid double-counting. New FX scope excludes AR/AP open items and incomplete or mixed-currency source data; extend transaction-currency capture, item revaluation/reversal, ledger-specific postings, IAS 7 FX presentation. Lock protocol must cover all posting writers before true period/year lock; company/period row locks in 0048 alone do not serialize legacy writers. Close accrual reversals and retained-earnings/year-end rollforward are subsequent tasks. No production approval implied.
- **Apply action after tests and accepted PR only:** ACTION: apply 0048 and 0049 to the live bmk DB in order (Claude). Current state: no live changes; no Lovable AI calls.

## Codex P1 validation (2026-12-11)

| Task ID | Owner | Status | Branch | Commit | PR | Tests | Blockers | Next Action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CGP-FIN-FX-001 / CGP-FIN-CLOSE-001 / FIN-001 | Codex | Validated on isolated PostgreSQL 16; awaiting Claude review | codex/fix/p1-posting-integrity | a60bbbf | #53 | Chain 0002–0050 applied and reapplied; P1 RPC test PASS; migration guard PASS | Live DB untouched; FX cash GL only; readiness does not lock; legacy year-close duplication unresolved | Claude reviews PR and controlled migration application after acceptance |

## Codex year close correction (2026-12-11)

| Task ID | Owner | Status | Branch | Commit | PR | Tests | Blockers | Next Action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #54 / FIN year close | Codex | Validated on isolated PostgreSQL 16; awaiting Claude review | codex/fix/year-close-cumulative | 972864b | #55 (depends on #53) | 0002–0051 applied and reapplied; year close RPC and P1 RPC PASS; migration guard PASS | Historical carried-forward journals need separately reviewed correction; legacy posting paths still need common lock | Claude reviews #53, then #55; controlled migration only after acceptance |

## Codex trial balance integrity (2026-12-11)

| Task ID | Owner | Status | Branch | Commit | PR | Tests | Blockers | Next Action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #57 / FIN-TB-001 | Codex | Reproduced and fixed on isolated PostgreSQL 16; CI review pending | codex/fix/trial-balance-posted-scope | b38250d | #58 | 0002–0052 chain reapplied; P1, year close, trial balance RPC PASS; migration guard PASS | Live DB 0048–0052 unapplied | Review CI and PR; controlled migrations after acceptance |

## Codex posted journal guards (2026-12-11)

| Task ID | Owner | Status | Branch | Commit | PR | Tests | Blockers | Next Action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| #59 / FIN posting controls | Codex | Isolated PG16 validated; Claude review pending | codex/fix/posted-journal-guards | cbb8c92 | #60 | 0002–0053 applied and reapplied; four RPC suites PASS; migration guard PASS | Live 0048–0053 unapplied; historical posted data and older backfill replay need review | Review CI and transaction marker; apply in controlled order after acceptance |

## Codex shared commercial integrity (2026-12-11)

| Task ID | Owner | Status | Branch | Commit | PR | Tests | Blockers | Next Action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| COMM-001 / procurement + sales quantity guards | Codex | Isolated PG16 validated; Claude review pending | codex/fix/commercial-quantity-guards | fd8de82 | #61 | 0002–0054 applied and reapplied; five RPC suites PASS; migration guard PASS | Live 0048–0054 unapplied; historical invalid order lines require review; invoice amount matching remains | Claude reviews PR and historical rows; controlled application after acceptance; Lovable uses unchanged RPC signatures |

## Codex synthetic P0 UAT (2026-12-11)

| Task ID | Owner | Status | Branch | Commit | PR | Tests | Blockers | Next Action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| GOV-006 / PLT-001 / PLT-009 (provisional RTM IDs) | Codex | Isolated PG16 validated; independent review pending | codex/feat/two-tenant-uat | acc7e57 | #63 | 0002–0054 applied and reapplied; six RPC suites PASS; migration guard PASS | PR #62 RTM draft; synthetic subset does not establish live acceptance | Claude reviews CI/UAT; update affected RTM evidence after #62 acceptance |

## Reference-driven recovery — 2026-12-11

- Owner requested reference-led product transformation and recovery without additional paid credits. Research register `docs/references/sources.json`, exact upstream license texts `docs/references/LICENSES.txt`, vertical slice queue `docs/references/RECOVERY_PLAN.md`, optional external checkout `scripts/research/fetch_references.py` (dry run by default). Five pinned public repositories; three actual source files examined; full archive fetch blocked by container DNS. Proprietary references summarized and linked, not copied. No new runtime dependencies.
- PLT-008 / PLT-007 presentation: branch `chatgpt/feat/reference-driven-recovery-01` implements group vs company selection, fail-closed controls and scope-bound navigation. 8 Node assertions passed on exact helper blob; 7 Vitest cases authored, not run here; full typecheck/build/browser test and independent review pending. Server authorization, concurrency, migration drift and financial precision remain separate blockers. Prior `chatgpt/fix/p0-entitlement-decimal` was an empty reservation at old main; do not duplicate the activation changes. No live change, no paid Lovable calls.

## Blueprint execution S0/S1 — 2026-12-11

Branch `chatgpt/feat/nexus-s0-s1-workspace` from `f408739360385a5f30fda7949d318e3867855b1d` implements first user-visible searchable bilingual launchpad over current dedicated/generic areas, exact decimal text transport in affected financial and stock forms, rejects incomplete invoice rows, and separates colliding inventory/treasury destinations. No new entitlement policy or role permissions implied. Current UI uses semantic tokens; no new libraries or branding changes. Node v22.16.0 `--experimental-strip-types --test` on exact Git blobs `32cdc20a4bb603ff6e08081bf3787fd086594e73` and `1fcd5b03f549988bb8faaf353ddab67e3ed57afb`: 20/20 passed (16 decimal/invoice + 4 navigation). Both helpers pass isolated strict tsc. Equivalent Vitest cases committed but not executed; full TSX build/browser tests, all themes/RTL and RPC/database end-to-end verification pending. Currency defaults (notably treasury AED), generic JSON numeric input, full accounting controls remain open. Live read-only review of `bmk_my_entitlements`, receipt/payment/cash-account functions confirms numeric scalar amounts and entitlement authorization gap. No DDL because Lovable-managed migration instructions conflict with project direct-deployment history; no production change or paid agent calls. Do not mark RTM accepted. Next: scoped server authorization/migration ownership resolution, full browser regression and GL-specific configuration/report workflow.

## S0/S3 follow-up — functional currency and entitlement guard (2026-12-11)

PR #66's prior head 4467d744 was merged concurrently while follow-up changes were being committed. The follow-up remains separate and requires a new draft PR. Prior head 4467d744 verified through GitHub Actions runs 48854869459 (tests and preview build passed) and 48854869184 (static/migration and PG16 regression jobs passed). This does not establish browser or production acceptance. New branch updates: `functionalCurrency.ts` exact blob a1af6421cf7a0c3e4b2a7957b2f0209b7441e7ba passed 14 Node v22.16.0 assertions and isolated strict tsc; equivalent Vitest cases added. Scoped company settings lookup uses current admin-authorized RPC, verifies returned company and currency; fail closed for dedicated AR/AP/Treasury draft creation if unavailable. Dedicated AR/AP prevent foreign-currency posting; Treasury filters cash accounts and checks invoice currency/partner/status before allocation on newly saved drafts. No AED fallback on these forms. Treasury posting of pre-existing drafts still lacks full metadata and server FX checks; generic ModuleWorkspace actions also do not enforce this new UI guard. No full multi-currency or tax precision acceptance. Existing onboarding default AED unchanged.

Live read-only audit confirmed legacy invoice/receipt/payment posting uses amounts directly without FX conversion, and bmk_my_entitlements lacks authenticated scope validation. Added review-only `scripts/ci/candidates/entitlement_scope.sql` using authorized bmk_session scope; isolated regression `scripts/ci/entitlement_scope_candidate.test.sql` runs in PG16 disposable harness, rolls back candidate. The CI workflow invoked this candidate successfully in run 49030292430 (`db-reproducibility`) on exact head 2f5a620127a406e2ba2b1ebbd56565ce5f080206; this is disposable PostgreSQL evidence only, not live deployment. No managed migration, no live DDL, no paid agent calls. Candidate depends on current session role model (workspace.access currently admin roles); cannot be promoted before DB governance and real role checks. Follow-up `chatgpt/security/tenant-entitlement-audit` moves no-scope UI onboarding to `bmk_signup_group` and proposes revoking the obsolete provisioning RPC in a separate disposable test; PostgreSQL cannot be run in the local container and the new CI result is pending. Do not mark RTM accepted.

## Owner delegation — PR review and direct merge (2026-12-11)
Owner explicitly authorized the development assistant to review PRs and merge directly without repeated per-PR approval. Use larger coherent tested engineering slices within approved PROJECT_VISION and NEXUS_MASTER_BLUEPRINT; inspect current main, existing PRs and relevant references first. Review the exact diff and head SHA, verify applicable CI and unresolved review blockers, preserve history and existing security/accounting controls, and merge only after checks pass. Do not equate merge with live deployment or release acceptance; no unapproved paid calls, unsafe database changes or bypass of managed migration governance. For a failed or incomplete check, repair and retest or leave the PR unmerged and continue independent work. Record concise verified evidence and next work in RTM and this log.
PR #67 was already merged at `c90c00455ccd431449996246e2e15842ba3062de` when the delegation was checked; prior tool inspection confirmed Release 1 verification run 48857718730 and Claude CI run 48857718807 succeeded for PR head 95d4c542b58464bc6c2102bfde3df23fc67a11b3, and Lovable reflected that merge commit. Entitlement SQL remains a rollback-only CI candidate, not a live migration. Browser, complete FX and release acceptance remain open.

## S1/S2 — configuration and financial reports (2026-12-11)
New ConfigurationCenter and FinancialReports use shared callRpc and scopedArgs, live schemas inspected read-only. Typed company localization settings, current company numbering, currency catalog and related navigation; statements, cash flow and dimension reports with explicit validated dates, string decimals, reconciliation flags, search, pagination and CSV export. Reporting is provisional; live TB sums all lines despite journal join date/status filter (repo fix not verified live); withhold TB in UI until server fixed. CSV preserves text bytes but spreadsheet imports can round large numbers. 20 new financial helper regression cases and one navigation case authored, CI pending. No managed migrations, no live writes, no new dependencies or paid calls. Existing server role/FX/close and fiscal generation deficiencies remain; no RTM acceptance claimed.
