# ADR‑A7 — Multi‑currency amounts, FX revaluation & translation (CTA)

- **Status:** PROPOSED (Claude draft; ChatGPT amendments accepted by Claude and incorporated by Baz 2026-12-17). Pending four-reviewer exact-head votes + owner ratification. NOT accepted.
- **Date:** 2026‑12‑17 · **Relates to:** readiness review §4 (A7); `FINAL_BLUEPRINT_AR_EN.md` L206 (`fx_revaluation_runs/lines` already modelled), §6 ("transaction/base/reporting amounts"). `PROJECT_STATE`: `fx_revaluation_runs` not confirmed live.
- **Gate:** Ratify **before freezing the amount columns and journal/ledger schema** (interacts with A1). IAS 21 is the reference standard.

## Context
The vision is multi‑currency with consolidation into a group presentation currency. The data model already lists `fx_revaluation_runs/lines`, but the **amount model and the treatment of unrealized FX, realized FX and the cumulative translation adjustment (CTA)** are not pinned. Getting the amount columns right now avoids a destructive retrofit.

## Decision (proposed)
1. **Amount set per monetary line.** Store, on every monetary line: **transaction amount + currency**, **functional (company) amount + rate**, and **presentation amount** derived at reporting/consolidation; plus **ledger‑currency amounts** where an A1 ledger is denominated in a currency other than the entity functional currency. The four currencies are distinct and never conflated: **transaction currency** (source document), **entity functional currency** (exactly one per entity, IAS 21 economic facts), **ledger currency** (denomination of a given A1 ledger), and **group presentation currency** (consolidation display only). All exact `numeric` (no floats); rate + rate‑date + rate‑type recorded.
2. **Period‑end revaluation (IAS 21).** `fx_revaluation_runs` revalues open monetary items (AR/AP/bank/loans) at closing rate in **every applicable ledger**, not only the leading ledger; **unrealized** gain/loss follows that ledger's principle. Reversal in the next period is an explicit accounting policy choice, not an IAS 21 mandate. The run is idempotent and auditable. Non‑monetary items follow IAS 21 §23 (historical-rate items are not retranslated; fair-value items use the rate at fair-value measurement). Net-investment items (§32–33, §45), hedge accounting, unavailable exchange rates and hyperinflationary functional currencies require explicit standard-specific paths and disclosures, never a silent fallback rate.
3. **Realized FX on settlement.** Difference between booking and settlement rate posts as realized FX gain/loss at payment/receipt, linked to the source item.
4. **Translation & CTA.** Translating a company's functional‑currency statements into the **group presentation currency** uses closing rate (assets/liabilities) and transaction-date/average rates for income and expenses as IAS 21 permits; exchange differences are recognized in OCI and accumulated in equity. On disposal or partial disposal they are reclassified from equity to profit or loss as required by IAS 21 §48–48C (with the partial-disposal attribution rules), so CTA is **not** 'never P&L'. CTA remains a consolidation/equity component, not an ordinary company-ledger posting.
5. **Clear separation.** Presentation currency ≠ an additional GAAP ledger (that is A1). Reporting currency translation ≠ a parallel ledger's ledger currency, and neither changes the entity functional currency.
6. **Additive migration.** Ensure amount/rate columns exist on monetary lines before freeze; add revaluation run tables (align to the already‑modelled ones) and CTA handling in the consolidation engine. Existing single‑currency data back‑fills transaction = functional.

## Consequences
- Correct IAS 21 behavior (unrealized vs realized vs CTA) — a common failure point in lesser ERPs.
- Amount columns and rate metadata must be fixed at schema freeze; hence the gate.
- Consolidation engine (group finance) owns CTA; company ledgers stay clean.
- Interacts with A1: each ledger may have its own ledger currency, so revaluation runs are ledger‑scoped and revalue into that ledger currency without altering the entity functional currency.

## Acceptance (tests before "done")
- Open AR item in a foreign currency revalues at period end in every applicable ledger; the configured reversal policy is applied consistently; run is idempotent.
- Disposal and partial-disposal fixtures reclassify the correct CTA amount from equity to P&L under IAS 21 §48–48C; net-investment, hedge, non-monetary, unavailable-rate and hyperinflation cases follow their explicit paths.
- Settlement at a different rate posts realized FX linked to the item; no double counting with the reversed unrealized entry.
- Consolidating two companies with different functional currencies produces a balanced group TB with CTA in equity/OCI, not P&L.
- All amounts exact decimal; no float arithmetic anywhere in the path.

## Open questions for reviewers / owner
- Rate‑type policy (daily/monthly average, source of rates) and who maintains the rate table.
- Treatment of intercompany FX within the group (eliminations vs CTA) — coordinate with consolidation design.
