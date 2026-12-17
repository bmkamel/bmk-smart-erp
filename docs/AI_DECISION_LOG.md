# BMK Nexus — AI Decision Log
Single record of agreed architectural decisions. Ratified 2026-12-17 by Baz + regular ChatGPT explicitly in direct chat (Final Blueprint Ratification, sections 1–59 with Baz corrections). Codex review pending (credit exhausted); its agreement is not claimed.

| ID | Date | Decision | Status | Evidence |
|---|---|---|---|---|
| ADR-001 | 2026-12-17 | Final Blueprint sections 1–59 is the single governing source of truth; conflicts resolved in its favor | ACCEPTED (Baz+ChatGPT; Codex pending) | docs/blueprint/FINAL_BLUEPRINT_AR_EN.md; BLUEPRINT_REVIEW.md |
| ADR-002 | 2026-12-17 | Giant all-industry ERP ready out-of-box; SAP/Oracle capability ceiling, exceed Zoho/Odoo, low price; no duplicate rebuild | ACCEPTED | Blueprint §§44–45 |
| ADR-003 | 2026-12-17 | Required CI checks must always report, incl. docs-only PRs (remove paths-ignore) | ACCEPTED | PR #280/#284 deadlock |
| ADR-004 | 2026-12-17 | Migrations only via Lovable managed path, additive, owner approval; zero Lovable credits for code/docs; free publish only | ACCEPTED | Blueprint §57 |
| ADR-005 | 2026-12-17 | Baz corrections binding: RTM 0/106 formal acceptance; Smart Accountant/Auditor/Recommendations + Report/Screen Designers A/P only, no proven implementation; pricing open, no invented numbers; no consensus claim on unapproved details | ACCEPTED | Blueprint §59 |
| ADR-006 | 2026-12-17 | Five hourly scheduled tasks updated 5/5, staggered 12 min Asia/Dubai (RTM :07, Accounting :19, Onboarding :31, Cycles :43, P0 Security :55), Medium model, governed full merge/publish on green checks | ACCEPTED | Blueprint §59 |
| ADR-007 | 2026-12-17 | Execution cycle: inspect → pick → claim → implement slice → test → independent review → merge green → publish free → live verify → update RTM/report; AI proposes, humans approve, governed engines post | ACCEPTED | Blueprint §58 |
