# Architecture Decision Records (ADRs)

Proposed decisions that must be ratified before they affect schema. Ratification = Baz + Codex
exact‑head votes + owner approval, then recorded by Baz in `docs/AI_DECISION_LOG.md` (Baz‑owned).
An ADR here being PROPOSED does not authorize any migration.

| ADR | Topic | Status | Gate |
|---|---|---|---|
| [A1](ADR-A1-parallel-ledgers-multi-gaap.md) | Parallel ledgers / Multi‑GAAP | PROPOSED | Before journal/ledger schema freeze |
| [A2](ADR-A2-public-sector-budgetary-fund-accounting.md) | Public‑sector budgetary & fund accounting (IPSAS) | PROPOSED | Before journal/ledger schema freeze |
| [A7](ADR-A7-fx-revaluation-translation-cta.md) | Multi‑currency amounts, FX revaluation & CTA | PROPOSED | Before amount/ledger schema freeze |

A1, A2 and A7 interact and must be mutually consistent at the single journal/ledger schema freeze.
Drafted by the independent reviewer (Claude) from the readiness review §4; not consensus or acceptance.
