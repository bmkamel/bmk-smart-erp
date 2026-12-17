# ADR‑A7 — Multi‑currency amounts, FX revaluation & translation (CTA)

- **Status:** PROPOSED (draft by Claude, independent reviewer). Pending Baz + Codex exact‑head votes + owner ratification. NOT accepted.
- **Date:** 2026‑12‑17 · **Relates to:** readiness review §4 (A7); `FINAL_BLUEPRINT_AR_EN.md` L206 (`fx_revaluation_runs/lines` already modelled), §6 ("transaction/base/reporting amounts"). `PROJECT_STATE`: `fx_revaluation_runs` not confirmed live.
- **Gate:** Ratify **before freezing the amount columns and journal/ledger schema** (interacts with A1). IAS 21 is the reference standard.

## Context
The vision is multi‑currency with consolidation into a group presentation currency. The data model already lists `fx_revaluation_runs/lines`, but the **amount model and the treatment of unrealized FX, realized FX and the cumulative translation adjustment (CTA)** are not pinned. Getting the amount columns right now avoids a destructive retrofit.

## Decision (proposed)
1. **Amount set per monetary line.** Store, on every monetary line: **transaction amount + currency**, **functional (company) amount + rate**, and **presentation amount** derived at reporting/consolidation; plus **ledger‑specific amounts** where A1 ledgers use different functional currencies. All exact `numeric` (no floats); rate + rate‑date + rate‑type recorded.
2. **Period‑end revaluation (IAS 21).** `fx_revaluation_runs` revalues open monetary items (AR/AP/bank/loans) at closing rate; **unrealized** gain/loss posts to P&L per the leading ledger, reversible next period; the run is idempotent and auditable. Non‑monetary items are not revalued.
3. **Realized FX on settlement.** Difference between booking and settlement rate posts as realized FX gain/loss at payment/receipt, linked to the source item.
4. **Translation & CTA at consolidation only.** Translating a company's functional‑currency statements into the **group presentation currency** uses closing rate (assets/liabilities) and average rate (P&L); the resulting **CTA goes to OCI/equity**, never P&L, and reverses on disposal. CTA is a **consolidation artifact**, not a company‑ledger posting.
5. **Clear separation.** Presentation currency ≠ an additional GAAP ledger (that is A1). Reporting currency translation ≠ a parallel ledger's functional currency.
6. **Additive migration.** Ensure amount/rate columns exist on monetary lines before freeze; add revaluation run tables (align to the already‑modelled ones) and CTA handling in the consolidation engine. Existing single‑currency data back‑fills transaction = functional.

## Consequences
- Correct IAS 21 behavior (unrealized vs realized vs CTA) — a common failure point in lesser ERPs.
- Amount columns and rate metadata must be fixed at schema freeze; hence the gate.
- Consolidation engine (group finance) owns CTA; company ledgers stay clean.
- Interacts with A1: each ledger may have its own functional currency, so revaluation runs are ledger‑scoped.

## Acceptance (tests before "done")
- Open AR item in a foreign currency revalues at period end to an unrealized P&L entry; reverses next period; run is idempotent.
- Settlement at a different rate posts realized FX linked to the item; no double counting with the reversed unrealized entry.
- Consolidating two companies with different functional currencies produces a balanced group TB with CTA in equity/OCI, not P&L.
- All amounts exact decimal; no float arithmetic anywhere in the path.

## Open questions for reviewers / owner
- Rate‑type policy (daily/monthly average, source of rates) and who maintains the rate table.
- Treatment of intercompany FX within the group (eliminations vs CTA) — coordinate with consolidation design.
