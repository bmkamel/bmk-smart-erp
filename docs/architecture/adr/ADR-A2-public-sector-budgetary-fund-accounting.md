# ADR‑A2 — Public‑sector budgetary & fund accounting (IPSAS)

- **Status:** PROPOSED (Claude draft; ChatGPT amendments accepted by Claude and incorporated by Baz 2026-12-17). Pending four-reviewer exact-head votes + owner ratification. NOT accepted.
- **Date:** 2026‑12‑17 · **Relates to:** readiness review §4 (A2); PROJECT_VISION (public‑sector pack); `FINAL_BLUEPRINT_AR_EN.md` §A3 "Public sector: Appropriations, commitments, procurement".
- **Gate:** Ratify **before freezing the journal/ledger model** (interacts with A1). Does not block non‑schema work.

## Context
The public‑sector pack requires **appropriation and commitment/encumbrance accounting** and **fund accounting**, which the proprietary accrual double‑entry kernel does not express. This is a distinct accounting dimension, not an industry screen: government budget execution runs appropriation → commitment → obligation → expenditure with **budget‑availability (funds) control** at the point of spending, and money is segregated into **restricted/unrestricted funds**. References: IPSAS 1/24 (budget vs actual disclosure), SAP PSM‑FM (Funds Management), Oracle Public Sector Budgetary Control, GFS/COFOG classifications.

## Decision (proposed)
1. **Two coexisting bases, not a toggle.** Keep the **proprietary accrual ledger** (IPSAS accrual, via the A1 ledger model) as the financial books, and add a **budgetary ledger/basis** that records budget execution. They are linked but distinct; neither is switched off for the other.
2. **Budget execution chain.** Model `appropriation → commitment/encumbrance → obligation → expenditure → payment`, each an explicit event with **concurrency-safe reservations** and budget‑availability checking (funds check) **at commitment and at expenditure**. Reservation consumption/release is idempotent and atomic so concurrent commitments cannot overspend and an encumbrance is never double-counted with the resulting expenditure. Over‑commitment is blocked or routed to authorized override, server‑side.
3. **Encumbrances do not hit the proprietary GL as expense.** A commitment/encumbrance posts to the **budgetary ledger** only; the proprietary ledger recognizes expense/asset when the transaction actualizes (goods/service received), preserving IPSAS accrual integrity. Encumbrances are disclosed, not expensed.
4. **Fund as a scope dimension.** Add `fund_id` (restricted/unrestricted, donor/grant‑restricted) as a financial dimension carried on journals and subledgers; fund balance and restriction compliance are enforced and reportable. Integrates with Nonprofit/grants pack (restricted funds).
5. **Cash-Basis IPSAS is a separate reporting standard.** It is not merely a derived view: the model must source cash receipts/payments and required disclosures with sufficient event granularity, basis/timing/entity/presentation reconciliation to accrual and budgetary records, and IPSAS 24 budget-vs-actual reconciliation. Any derivation must prove completeness rather than assume accrual data can recreate cash-basis reporting.
6. **Additive migration.** New budgetary‑ledger tables + `fund_id` dimension + funds‑check at posting; proprietary posting path unchanged for non‑public‑sector tenants (feature‑gated by industry/country pack). No change to existing posted data.

## Consequences
- Delivers true government/public‑sector capability (SAP/Oracle class) rather than a labelled screen.
- Funds checking adds a server‑side gate in the posting path for public‑sector tenants; must not weaken the deterministic kernel for others (gated).
- `fund_id` dimension decided now avoids a destructive retrofit later — hence the schema‑freeze gate.
- Budget‑vs‑actual and restriction reporting require the budgetary ledger to share scope keys with the proprietary ledger.

## Acceptance (tests before "done")
- Commitment reduces available budget and posts to the budgetary ledger only; proprietary GL unchanged until actualization.
- Expenditure beyond available appropriation is blocked (or override‑logged) server‑side; negative test proves denial.
- Restricted‑fund spend outside its purpose is rejected; fund balance reconciles.
- IPSAS 24 budget‑vs‑actual reconciles basis, timing, entity and presentation differences; Cash-Basis IPSAS reporting is complete from sourced cash events and reconciles to accrual/budgetary records.
- Concurrent commitment attempts cannot overspend an appropriation; encumbrance-to-expenditure conversion counts the amount once.

## Open questions for reviewers / owner
- Country‑pack scope: which jurisdictions' public‑sector rules first (GCC government accounting vs IPSAS adopters)?
- Funds‑check hard‑block vs authorized‑override policy per appropriation — owner/legal.
- Relationship of `fund_id` to existing cost/profit‑center dimensions — avoid overlap.
