# BMK Nexus — AI Decision Log | سجل القرارات
2026-12-17 — Owner approved 190 design decisions (A–K) in normal ChatGPT conversation; ChatGPT consolidation review supports the direction. Baz and Codex independent review on the exact corrective PR head is pending. No three-party ratification, merge authorization, or implementation acceptance inferred.

Canonical document: [FINAL_BLUEPRINT_AR_EN.md](blueprint/FINAL_BLUEPRINT_AR_EN.md). Machine-readable [DECISION_REGISTER_V2.json](blueprint/DECISION_REGISTER_V2.json) and its generated presentation in the master are the 190-decision register. Do not maintain competing votes. Review evidence: #283, #284 and review 6391555109. Record explicit exact-head votes and resolve findings before supersession of v0.1.

## Historical ADR crosswalk (not current ratification)
| Legacy ID | DEC-V2 mapping | Disposition |
|---|---|---|
| ADR-001 | 001–004,162,176,181–185,188–189 | Governing direction; supersession pending independent reviews |
| ADR-002 | 001–010,063,122 | Shared core, giant ERP, no duplicate rebuild |
| ADR-003 | 004,119,175 | Required checks always report; never bypass |
| ADR-004 | 061–063,075–076,166 | Managed additive migrations, owner approval for live DDL |
| ADR-005 | 038–040,050–058,161,175–179 | Evidence first, no pricing or progress guesses |
| ADR-006 | 168–170 | Five documented slots; actual model/run state not inferred |
| ADR-007 | 006,051,069,108–110,171–176,190 | Governed delivery and posting |
Legacy assertions of ratification are preserved in Git history at 675bb97e253474f08b54637d04ec074cb5650aa2; they are not evidence of exact-revision votes.

## Baz approval to start final Blueprint creation — 2026-12-17
Baz approved starting creation of the final complete BMK Nexus Blueprint and reviewing it independently with evidence before presenting it to Bassem. Recorded on issue #283 (comment 7810708599).

This is approval to **start creation and review only** — not final ratification and not a consensus claim. Explicit approval by ChatGPT, Claude and Codex on the same GitHub-pinned revision, then Bassem's explicit approval, remain required before any move from review_candidate to ratified. RTM remains 0/106 formally accepted.

## Owner approval of five decisions — 2026-12-17
Bassem explicitly approved («موافق اعتمد»): (1) direction and overall concept as build basis; (2) Family 31 Enterprise Collaboration & Communications (DEC-V2-186/187); (3) managed-path fix of `bank_statement_lines` isolation (#270) with backup and negative two-company test, no P0 waiver; (4) full parallel ledgers for statutory/tax/external, difference-representation only for labelled internal management views; (5) leading accounting principle configurable per entity/jurisdiction, not globally imposed IFRS.
Detail: [OWNER_APPROVAL_2026-12-17_AR_EN.md](blueprint/final/OWNER_APPROVAL_2026-12-17_AR_EN.md). This is direction approval, not final ratification; status remains `review_candidate`, RTM 0/106, no consensus claimed.

## Owner decision 2026-12-18 — per-company posting policy
Bassem directed: companies without enough users for entry/review/posting separation choose in the Setup Wizard, per company, either direct posting (save posts automatically) or maker/checker/poster policy. Implemented as `company_settings.posting_policy` (`direct` | `maker_checker_poster`, safe default), wizard + Configuration Center choice, server-side direct posting for manual journals and governed requests with all accounting/scope/audit checks retained, in-flight requests keep SoD. Migration 0073 is code until owner-approved Lovable managed application and live verification; no live-activation claim before that evidence.
