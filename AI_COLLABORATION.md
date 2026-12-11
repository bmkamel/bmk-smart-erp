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
