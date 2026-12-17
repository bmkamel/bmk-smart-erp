# BMK Nexus — AI Decision Log
Single record of agreed architectural decisions. Consensus requires explicit Baz + ChatGPT + Codex reviews against the same Blueprint revision; absence = not agreed.

| ID | Date | Decision | Status | Evidence |
|---|---|---|---|---|
| ADR-001 | 2026-12-17 | Blueprint v0.1 direction (modular monolith, bmk schema, RPC boundary, deterministic posting) is proposed single source of truth pending evidence refresh + reviews | PROPOSED | BLUEPRINT_REVIEW.md @ main 7af52dc |
| ADR-002 | 2026-12-17 | No duplicate rebuild; extend existing core, industry packs ready out-of-box per owner directive | PROPOSED | PROJECT_VISION.md 2026-12-17 |
| ADR-003 | 2026-12-17 | Required CI checks must always report, incl. docs-only PRs | PROPOSED | PR #280 deadlock |
| ADR-004 | 2026-12-17 | Migrations only via Lovable managed path, additive, owner approval; zero Lovable credits for code/docs | PROPOSED | AI_STATE.md |
