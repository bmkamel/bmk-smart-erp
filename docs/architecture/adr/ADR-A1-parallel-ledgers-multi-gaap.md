# ADR‑A1 — Parallel ledgers / Multi‑GAAP accounting model

- **Status:** PROPOSED (Claude draft; ChatGPT amendments accepted by Claude and incorporated by Baz 2026-12-17). Pending four-reviewer exact-head votes + owner ratification. NOT accepted.
- **Date:** 2026‑12‑17 · **Relates to:** readiness review §4 (A1); `FINAL_BLUEPRINT_AR_EN.md` L14/L129/L206/L218, DEC‑V2‑071.
- **Gate:** This decision must be ratified **before any migration that freezes the journal/ledger or amount schema.** It does **not** block non‑schema S2 contract/UI work.

## Context
The ledger dimension already exists in the target model: multi‑ledger (L14), `ledger` on the journal header (L129), a `ledgers` table (L206), and "journals and lines scoped by tenant/company/ledger" (L218). What is **not** yet decided is the **semantics** of parallel ledgers — how one business event produces correct, non‑double‑counted entries under several accounting principles (IFRS, local GAAP, tax, management). SAP S/4HANA ("ledgers") and Oracle Fusion ("accounting representations") both solve this with a ledger set sharing one COA/event stream but differing in valuation and principle‑specific entries.

## Decision (proposed)
1. **Ledger‑group model.** Each legal entity has one **leading ledger** whose accounting principle is **configurable per legal entity** (IFRS is a candidate default, not a global mandate) and zero or more **non‑leading ledgers** (local GAAP, tax, management). Functional currency is determined from the entity's economic facts under the applicable standard, never by group convenience alone. Each ledger carries: accounting principle/GAAP, functional currency, fiscal calendar, and open/close state **independent of other ledgers**.
2. **Explicit representation choice.** Before schema freeze the reviewers/owner must explicitly choose, per ledger pair, either **full parallel books** (each ledger independently complete and balanced) or **delta representation** (common base plus principle-specific differences). The choice, migration/backfill rule and reporting derivation must be recorded; posted history is never silently assigned or rewritten. A posted business event then produces entries per applicable ledger via versioned account‑determination + valuation rules, flagged by `ledger_id` + `posting_basis`.
3. **No double counting.** Group/consolidation and statements always read a **single named ledger** (or ledger set); they never sum across principles. Trial balance, GL and statements are parameterized by `ledger_id`.
4. **Period close + reversal per ledger.** Close serializes per ledger; immutability, SoD and authorized reversal apply per ledger entry. Opening‑balance carry‑forward is per ledger.
5. **Additive migration path.** Add a `ledgers` registry (if not already physical), a non‑null `ledger_id` on journal header/lines defaulting existing rows to the leading ledger, and ledger‑scoped posting/valuation rules. **No rewrite of posted history**; existing journals become leading‑ledger entries.

## Consequences
- Enables genuine Multi‑GAAP/Multi‑ledger parity with SAP/Oracle; required for the vision's "multi‑ledger, multi‑GAAP."
- Posting kernel must carry `ledger_id` end‑to‑end from day one of the schema freeze — hence the gate.
- Reporting/read models gain a mandatory `ledger` filter (already noted in `FINAL` L135/L139).
- Slightly more complex account‑determination (principle‑specific rules); mitigated by effective‑dated rule versions.

## Acceptance (tests before "done")
- A single event posts balanced entries in ≥2 ledgers with a principle‑specific difference, no cross‑ledger double count; TB per ledger balances.
- Negative: posting to a closed non‑leading ledger is rejected while the leading ledger is open (and vice versa).
- Reversal of a ledger‑specific entry reverses only that ledger; audit survives.
- Opening carry‑forward runs per ledger without contaminating another ledger.

## Open questions for reviewers / owner
- Record the ratified per-entity leading-principle policy and the full-parallel-books vs delta choice; neither is decided by this PROPOSED text.
- Tax ledger as a full parallel ledger vs. a reporting derivation — decide per country pack.
- Interaction with A2 (budgetary ledger) and A7 (FX amounts) — see those ADRs; the three must be consistent at schema‑freeze.
