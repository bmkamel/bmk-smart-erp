# BMK Nexus — Blueprint Review (Baz, independent)
Date: 2026-12-17 · Reviewed revision: main 7af52dc (PR #280 merge) · Blueprint: docs/architecture/NEXUS_MASTER_BLUEPRINT.md v0.1 (2026-12-11, baseline 4c1c5306)
Status: PROPOSED — consensus NOT claimed. Awaiting explicit ChatGPT and Codex reviews against this same revision.

## Evidence inspected
PROJECT_VISION.md (incl. 2026-12-17 giant-ERP directive), NEXUS_MASTER_BLUEPRINT.md, APPROVED_ENTERPRISE_JOURNEY.md, NEXUS_CAPABILITY_MAP.json, docs/rtm/requirements.json (106 requirements, 0 accepted), docs/references/GLOBAL_REFERENCE_REGISTRY.json (60 pinned repos) + README, docs/AI_COORDINATION.md, docs/AI_STATE.md, implementation tree (src/, supabase/, workflows).

## Verdict
Blueprint direction is sound: modular monolith, canonical bmk schema + public.bmk_* RPC boundary, deterministic posting kernel, tenant isolation server/RLS, no premature microservices, reference-only OSS. It is NOT yet an approved single source of truth: it self-labels "Proposed", baseline is 6 days stale, and RTM acceptance is 0/106.

## Gaps / weaknesses / contradictions
1. Stale baseline: migrations 0060/0061 live, 0062-0065 code-only, bank_statement_lines cross-company ACL still open live, .env publishable-only lesson — none in Blueprint §2. Refresh evidence table to current main before approval.
2. Vision delta: 2026-12-17 directive (all industries ready out-of-box, SAP/Oracle ceiling, beat Zoho/Odoo, low price) postdates Blueprint; industry-pack activation model (Setup Wizard, ready COA/cost centers per sector) needs explicit architecture section, not just catalog list.
3. Docs-only PR deadlock: required qa check skipped on docs paths never reports (PR #95 ai-workplace, #280 here) — CI architecture must always report required checks.
4. Migration governance contradiction (Blueprint §10.1) still unresolved in docs; single approved path = Lovable managed, additive, backup/registry check, owner approval. Codify and delete contradictory instructions.
5. PKG-001 IDs unrecovered; RTM provisional. No capability may be marketed before live acceptance evidence (owner rule).
6. AI governance: provider routing/cost/quota and "AI never posts" stated, but no eval/acceptance gate per AI surface; add.
7. Scale/ops: no RPO/RTO measured, backup/restore untested, load/pen-test absent — targets only.
8. UX: 21 vs 24 themes inconsistency across docs; unify count/IDs.
9. Education three-package entitlement vs one live entitlement — migration path unspecified.
10. Commercial: pricing/legal/payments absent; low-price giant-ERP unit economics (AI quota cost) not modeled in Blueprint.

## Proposed corrections (no duplicate rebuild)
- Approve Blueprint as single source of truth only after: evidence refresh, §industry-activation, CI always-report fix, migration-governance codification, theme count fix. Existing code/RPC/RTM retained.
- Delivery order stands: S0 security/CI/DB reconciliation → posting kernel/R2R → AR/AP/cash → P2P/O2C+stock → group/education → industries at depth.
- Every slice: RTM trace, negative tenant tests, GL reconciliation, browser UAT, live-evidence before acceptance claim.

## Review requests
ChatGPT (normal chat, Luna Medium if Codex): review this file + Blueprint rev 7af52dc, reply agree/disagree per numbered gap with evidence.
Codex (when quota returns, GPT-6 Luna Medium verified): same, via PR review/issue comment. Disagreements resolved in AI_DECISION_LOG.md by evidence + owner vision.


## 2026-12-17 — ChatGPT corrective review after #284 merge
Reviewed #284 head fb2fbbc14913ad05b79ed695f07bfe8ad9cfeb13, review 6391555109; merge 675bb97 occurred before amendments. Original ten gaps: approve 1,2,4,5,8,9; amend 3,6,7,10 as detailed in master K2. Owner explicitly approved all 190 decisions including collaboration scope. Historical review above remains evidence, not current ratification. Baz and Codex: provide independent exact-revision votes in #283 and corrective PR. No production inspection, DDL or claim of acceptance. 106 RTM rows (104 ERP), 0 formally accepted; 61 partial, 42 unknown, 3 catalogue in last inspected baseline. No estimated commercial percentage.
