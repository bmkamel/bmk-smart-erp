# BMK Nexus — Blueprint Completion & Implementation‑Readiness Review
## تقرير إكمال البلوبرينت وجاهزية بدء التنفيذ — مراجعة مستقلة

- **Author / المُراجِع:** Independent reviewer (Claude · Opus 4.8)
- **Exact head reviewed:** `main df76f5f` (merge of PR #286, 2026‑12‑17 14:02Z)
- **Artifacts reviewed:** `PROJECT_VISION.md` (incl. owner directive 2026‑12‑17), `docs/blueprint/FINAL_BLUEPRINT_AR_EN.md` v2.0 (190 decisions, `status=review_candidate`), `docs/blueprint/DECISION_REGISTER_V2.json`, `docs/architecture/NEXUS_MASTER_BLUEPRINT.md` v0.1, `docs/architecture/APPROVED_ENTERPRISE_JOURNEY.md`, `docs/BLUEPRINT_REVIEW.md`, `docs/AI_DECISION_LOG.md`, `docs/EXECUTION_AGREEMENT.md`, `docs/references/README.md` + `GLOBAL_REFERENCE_REGISTRY.json` (60 repos), `docs/rtm/requirements.json` (106 reqs), `drizzle/migrations/*` (through 0065), `scripts/ci/check_blueprint.py`, `src/routes/index.tsx`/`ManagedWorkspace`.
- **Status of this document:** **Independent technical review for Baz and Codex.** NOT consensus, NOT ratification, NOT an acceptance claim. RTM remains **0/106 accepted**. Record exact‑head Approve/Amend/Object with evidence before any supersession of v2.0.

> ملاحظة أمانة: هذا التقرير صوت مراجعة تقني مستقل واحد. التوافق الثلاثي يتطلب تصويت Baz وCodex على نفس الـhead. لا يُستنتج أي قبول تنفيذي أو نسبة إنجاز من هذا المستند.

---

## 0. Executive summary | الخلاصة التنفيذية

The blueprint **direction is sound and unusually honest**: modular monolith, canonical `bmk` schema behind typed `public.bmk_*` RPCs, a deterministic double‑entry posting kernel, server+RLS tenant/company isolation, reference‑only OSS, and a CI structural guard (`check_blueprint.py`) that *mechanically* prevents premature consensus/acceptance claims. The 30 functional families, 24 shared engines, 14 industry packs, 15 cycles and 20 lifecycle stages give a complete *conceptual* catalog at SAP/Oracle breadth.

It is **not yet an implementation‑ready specification.** The gap is not vision or breadth — it is the set of **buildable contracts** that let Baz and Codex implement in parallel without collision or accounting drift. In its current form the blueprint specifies *what engines exist* and *what screens are named*, but not the **field‑level data model, the typed RPC contract catalog, the seeded accounting content (COA templates, account‑determination rules, numbering/workflow catalogs), the multi‑GAAP/parallel‑ledger design, and the commercial SKU/entitlement catalog** that every downstream slice depends on.

This review lists, in priority order, the **modifications and additions required before implementation can responsibly begin**, each with: the gap, why it blocks build, the concrete artifact to produce, and its acceptance test. They are grouped:

1. **G‑CONSISTENCY** — doc contradictions to close (small, do first).
2. **G‑CONTRACTS** — the missing buildable layer: data dictionary, RPC catalog, seed content. *This is the critical path.*
3. **G‑ACCOUNTING** — depth required for SAP/Oracle/IFRS/IPSAS parity (the backbone).
4. **G‑SAAS/COMMERCIAL** — SKU/entitlement/pricing catalog the entitlements engine depends on.
5. **G‑ENGINEERING/GOV** — RTM‑as‑backlog, DoR/DoD, reference mapping, CI, NFR gates.

A proposed **Definition of Ready (DoR‑to‑implement)** gate and a sequenced closure plan close the document.

---

## 1. What is already strong (retain, do not rebuild) | ما هو قوي ويُحتفظ به

- **Accounting non‑negotiables** (§ line 16 + §G) are correct and match merged, tested guards: posted‑journal immutability + canonical‑journal TRUNCATE guards (PRs #208/#209/#210), SoD in `bmk_transition_journal`, idempotent `bmk_create_journal`, linked `bmk_create_reversal`, leaf‑only posting, closed‑period lock. **Keep as the kernel contract.**
- **Isolation model:** server + RLS, `private.has_*` helpers, RPC‑only path, FORCE RLS on canonical tables, no direct anon/authenticated grants on `bmk`. Correct.
- **Honesty posture is CI‑enforced:** `check_blueprint.py` asserts 190 sequential IDs, registry match, `status=review_candidate`, `baz/codex=pending`, `implementation_acceptance=not_inferred`, and the `0/106` marker. This is a genuine, rare strength — preserve and extend it.
- **Delivery order** S0→S9 (security/CI/DB → R2R → AR/AP/cash → P2P/O2C+stock → group/education → industries) is the right dependency graph.
- **Catalog completeness** at the conceptual level (families/engines/industries/cycles/stages) is sufficient; the work now is *depth*, not more catalog.

---

## 2. G‑CONSISTENCY — doc contradictions to close first | تناقضات يجب إغلاقها أولاً

These are cheap, non‑colliding, docs‑only fixes. They should land before implementation because downstream artifacts (schema, entitlements, UI) copy these numbers.

| # | Gap (evidence) | Required fix | Acceptance |
|---|---|---|---|
| C1 | **Theme count 21 vs 24 still contradictory.** Canonical `FINAL_BLUEPRINT_AR_EN.md` L16 and `DECISION_REGISTER_V2.json` ("Preserve All 24 Themes") say **24**; `NEXUS_MASTER_BLUEPRINT.md` L8/39/161 and `docs/references/README.md` L7, `RECOVERY_PLAN.md` L4/13, `GLOBAL_REFERENCE_REGISTRY.json` L19 still say **21**. `PROJECT_STATE` (2026‑12‑14) confirms "24 stable appearance IDs" → **24 is correct.** | One docs‑only sweep standardizing on **24** + publish the canonical 24 stable theme IDs in one place; update architecture + references docs. | `grep -rn "21 themes\|21 appearance"` returns 0 in docs; a single canonical theme‑ID list exists. |
| C2 | **Collaboration module missing from the catalog.** Owner approved internal mail/calendar/meetings (DEC‑V2‑181–190), but the **30 functional families and 24 engines do not include a Collaboration/Communications family**, and there are no MAIL/CAL/MTG screen IDs in §B. | Add a **Collaboration & Communications family** (internal mail, calendar, meetings, notifications) to the 30‑family list and a screen group (`COL-*`); map DEC‑V2‑181–190 to it; add to RTM. | Family list reconciled with the 190 decisions; new RTM rows exist; `check_blueprint` extended if needed. |
| C3 | **Master‑blueprint v0.1 baseline is stale** (baseline `4c1c5306`; evidence table pre‑dates migrations 0055–0065, the P0 finance hardening, and the `bank_statement_lines` live finding). | Refresh §2 evidence table in `NEXUS_MASTER_BLUEPRINT.md` to `df76f5f`, or mark it superseded by `FINAL_BLUEPRINT_AR_EN.md` v2.0 and the current `PROJECT_STATE`. | §2 cites `df76f5f`; no live‑vs‑doc migration claim older than current `main`. |
| C4 | **Migration‑governance contradictions** (§10.1) — AGENTS "Lovable‑managed only" vs historical CLAUDE/PROJECT_STATE direct‑migration phrasing; and the **docs‑only CI required‑check gap** (gap 3) is mitigated only by a workaround (authors add a non‑docs file). | Delete/redirect contradictory migration instructions to the single managed path; replace the CI workaround with a **no‑op passing job on docs paths** so required checks always report. | One migration‑governance statement remains; a docs‑only PR reports `verify/static-and-migrations/db-reproducibility`. |

---

## 3. G‑CONTRACTS — the missing buildable layer (CRITICAL PATH) | طبقة العقود القابلة للبناء

This is the core finding. The blueprint names engines and screens but does not yet provide the **contracts** that make parallel implementation safe. Without these, every family‑level slice re‑invents schema and RPC shapes, guaranteeing collision and accounting inconsistency — exactly what SAP/Oracle avoid with a governed data dictionary and service catalog.

### P1 — Canonical data dictionary (per‑entity, field‑level)
- **Gap:** §E lists *table groups*; there is no authoritative per‑entity spec (columns, types, PKs `<entity>_id uuid`, `tenant_id`/`company_id`/`branch_id` scope, FKs, enums, check constraints, `numeric` precision, audit linkage) for the 30 families. `drizzle/schema.ts` is blank by design; the live `bmk` catalog is the only source and it is partial.
- **Why it blocks:** no two implementers can build AR, Fixed Assets or Manufacturing coherently without the entity contracts; migrations would conflict; RLS patterns would diverge.
- **Required artifact:** `docs/blueprint/DATA_DICTIONARY/<family>.md` (or one machine‑readable `bmk_entities.json`) derived from the live `bmk` catalog (read‑only `query_database`) + target entities, with the scope/precision/audit conventions from `CLAUDE.md` applied uniformly. Start with the engines on the critical path (Posting, Account Determination, Business Partner, Numbering, Entitlements) and the S2/S3 families (GL, AR, AP, Bank, FX, Tax, Fixed Assets).
- **Acceptance:** every table in scope has keys, scope columns, FK targets, enums, precision, RLS policy pattern and audit hook defined; reconciles 1:1 with live catalog where it exists; additive‑only for new entities.

### P1 — Typed RPC / API contract catalog
- **Gap:** only the 7 posting RPCs (`bmk_session`, `bmk_journal_workspace`, `bmk_trial_balance`, `bmk_general_ledger`, `bmk_create_journal`, `bmk_transition_journal`, `bmk_create_reversal`) are specified. The master notes **144 `bmk_*` overloads live** but no catalog of input/output schemas, error codes, idempotency keys or auth per RPC.
- **Why it blocks:** the frontend and every module bind to RPCs; without a contract registry the UI and backend drift, and negative/SoD tests cannot be written to a spec.
- **Required artifact:** `docs/blueprint/API_CONTRACTS.md` (+ optionally OpenAPI/JSON‑schema) — per RPC: name, purpose, scope/auth (`private.has_*`), request schema (exact‑decimal money as strings), response, error codes, idempotency key, SoD/state preconditions, RTM link. Seed from the live function list; prioritize posting + onboarding + entitlement RPCs.
- **Acceptance:** each RPC in scope has a documented contract that matches the live signature (verified read‑only); the GL‑004 journal exemplar already in §B is generalized to a template all contracts follow.

### P1 — Seeded accounting content (the "ready out of the box" requirement)
The owner directive requires that "modules, settings, chart of accounts and cost/profit centers are **already there and activated**." Today the engines exist but the **content** does not. Four seed catalogs are required:
- **COA templates** (`docs/blueprint/SEED/coa/`): at minimum an **IFRS general COA**, a **public‑sector/IPSAS COA**, and per‑industry overlays (retail, manufacturing, construction, real estate, education, nonprofit/fund, energy). ≥5‑level, leaf‑postable, with standard account roles.
- **Account‑determination rules** (`SEED/account_determination/`): event→account‑role→Dr/Cr mappings for each cycle (P2P: GR/IR, AP, tax; O2C: AR, revenue, COGS, tax; stock valuation; FX; payroll). This is what makes P2P/O2C actually post; without it S4 cannot reach GL.
- **Numbering + document‑type catalog** (`SEED/numbering/`): per module sequences and document types.
- **Workflow/approval policy catalog** (`SEED/workflow/`): default Maker/Checker/Poster policies and thresholds per cycle.
- **Acceptance:** activating an industry pack in a fresh tenant produces a postable COA, dimensions, numbering, and working account‑determination such that a P2P and an O2C cycle post to GL in a synthetic test (ties to onboarding #274 and cycle slices #272/#273).

---

## 4. G‑ACCOUNTING — depth for SAP/Oracle/IFRS/IPSAS parity (backbone) | عمق المحاسبة

The kernel is correct for single‑ledger accrual double‑entry. The following are **named in the vision but not yet designed to buildable depth**, and several must be decided **before the schema is frozen** because they change the journal/ledger model (retrofitting them later is a destructive migration — forbidden here).

| # | Capability | Current state | Required addition | Decide before schema freeze? |
|---|---|---|---|---|
| A1 | **Multi‑GAAP / parallel ledgers** | "parallel ledgers" mentioned; kernel describes one posting path | Explicit **ledger dimension** on journal header; design for primary (IFRS) + local‑GAAP + tax ledgers, ledger‑specific postings and valuations, ledger‑group reporting. SAP S/4 "ledger" / Oracle "accounting representation" pattern. | **YES — critical.** The `ledger_id` must exist on journals from day one. |
| A2 | **Public‑sector / IPSAS budgetary accounting** | Public‑sector pack lists "appropriations, commitments"; kernel is proprietary accrual only | Design **commitment/encumbrance accounting and a budgetary ledger** (appropriation→commitment→obligation→expenditure) distinct from the proprietary ledger; **fund accounting** (restricted funds); IPSAS cash vs accrual basis switch. Even if deferred in delivery, the ledger model must accommodate a budgetary basis. | **YES — affects ledger/basis model.** |
| A3 | **Revenue recognition (IFRS 15)** | "revenue recognition" named as screen | Performance‑obligation model, allocation, recognition schedules, contract modification accounting; link to O2C/CLM. | Schema touches (contract/POB tables); design before CLM/subscription build. |
| A4 | **Leases (IFRS 16)** | `LSE-001–003` screens | ROU asset + lease liability schedules, remeasurement/modification, short‑term/low‑value exemptions, posting integration. | Before S6 finance depth. |
| A5 | **Financial instruments / ECL (IFRS 9)** | credit/collections named | Impairment/ECL model, classification — scope explicitly or defer in RTM with rationale. | Can defer; record in RTM. |
| A6 | **Tax determination + e‑invoicing** | Tax engine + "e‑invoice" named; UAE/KSA/Egypt sequence | **Tax determination matrix** (place‑of‑supply, rate, recoverability), **withholding tax**, **VAT return mapping**, and country e‑invoicing (ZATCA KSA, UAE FTA, Egypt ETA) **as integration contracts**, not implied certification. | Tax code + jurisdiction on documents before S3/S4. |
| A7 | **FX revaluation + CTA** | `fx_revaluation_runs` absent live (master §2) | Period‑end revaluation run design + **cumulative translation adjustment** on consolidation; transaction/functional/presentation/parallel amounts distinguished. | Amount columns + ledger before S3. |
| A8 | **Financial‑statement builder** | statements named | Statement‑definition model (GL→statement‑line mapping, IFRS structure, notes, comparatives), reusable for group. | Before R2R acceptance (S2). |
| A9 | **Costing (standard vs actual, variances)** | Controlling family + MFG costing named | Cost‑component model, standard cost, WIP/variance postings, actual costing/landed cost; ties stock valuation to GL. | Before S5/manufacturing. |

> These are the items where "SAP/Oracle ceiling" is actually tested. The decisive architectural one is **A1 ledger dimension + A2 budgetary basis** — if the journal/ledger schema is frozen without them, the public‑sector and multi‑GAAP vision becomes a forbidden destructive migration later. Recommend an ADR each, reviewed by Baz/Codex, **before S2 schema work.**

---

## 5. G‑SAAS / COMMERCIAL — the entitlement/SKU catalog implementation depends on | الحزم والتسعير

- **Gap:** PKG‑001 (authoritative SKU/package IDs) is **unrecovered**; RTM is provisional; "Pricing is open." But the **entitlements engine** (platform owner → group subscription → company activation) cannot be built to a stable contract without a **module/SKU catalog**: which modules exist, their codes, dependencies, and the entitlement granularity (module vs feature).
- **Why it blocks:** the SaaS control plane (OWN‑*, SUB‑*, SET‑modules), per‑group entitlements and per‑company activation all key off a catalog that does not formally exist. This is a hard dependency for S1 (Launchpad/configuration) and onboarding (#274, #279 Setup Wizard).
- **Required artifacts:**
  - `docs/blueprint/MODULE_CATALOG.json` — canonical module/feature codes, dependencies, industry‑pack composition, entitlement granularity (supersedes the "16 registered module codes / 19 generic areas" ambiguity in master §2).
  - `docs/blueprint/COMMERCIAL_MODEL.md` — packaging tiers (Express/Professional/Enterprise already in §A4), trial (90‑day) rules, and a **unit‑economics model that includes AI quota cost per tenant tier** against the "low price" target. As a pricing/public‑sector‑economics exercise this is squarely owner‑led, but the **module catalog** is an engineering blocker and should be produced now even if prices stay open.
- **Acceptance:** entitlements engine can be specified against a frozen module‑code catalog; a group can be granted a module set and a company can activate a subset in a synthetic test; AI cost per tier is modeled (even with placeholder prices).

---

## 6. G‑ENGINEERING / GOVERNANCE — make RTM executable and gates real | هندسة وحوكمة

| # | Gap | Required addition | Acceptance |
|---|---|---|---|
| E1 | **RTM is a catalog, not a backlog** (106 rows, `code=partial/unknown`, `tests=unknown`, **0 accepted**). | Give each RTM row **testable acceptance criteria** and a traceability contract: `requirement → SCR ID → RPC contract → test id`. Convert the 10 partial/unknown FIN rows first (ties to #275). | Each in‑scope row has acceptance criteria + trace; RTM becomes the implementation backlog. |
| E2 | **No Definition of Ready / Definition of Done template.** §9 lists principles but not a per‑slice contract. | Publish `docs/blueprint/DOR_DOD.md`: DoR (contract + seed + acceptance criteria exist) and DoD (unit/integration/**negative‑tenant**/GL‑reconciliation/browser‑UAT/exact‑head green + RTM evidence). | Every new PR links the template; Baz review checks it. |
| E3 | **Reference→implementation mapping absent.** 60 pinned repos but no per‑engine "which reference, license, derived rule." | `docs/references/REFERENCE_MAP.md`: per family/engine, the pinned source + revision + license + independently‑derived business rules (no wholesale import). Materializes the mandatory reference workflow. | Each critical‑path engine cites ≥1 reference with license cleared. |
| E4 | **NFR/scale targets unproven** (RPO/RTO, load, pen) — correctly labeled "not confirmed SLA." | Keep as explicit **release gates** in RTM (SCALE‑*), with GOV‑005 backup/restore (#227) as the first evidence. Do not market SLAs. | SCALE rows have measurement method + gate; no SLA claimed without evidence. |
| E5 | **`bank_statement_lines` repo‑vs‑live precision.** Repo `0001_cash_management.sql` L10–15 already defines company‑scoped RLS; #270 states the exposure is on the **live** write path (candidate PR #234). | Restate the security gap as a **live‑state divergence** (verify live application + identify bypass vector: `service_role` / SECURITY DEFINER / `bmk` vs `public` demo table), not "add a policy." | #270 packet proves old‑vs‑candidate with a two‑company regression; honest live status until applied+verified. |

---

## 7. Definition of Ready — gate to start implementation of a family | بوابة جاهزية التنفيذ

A family/engine is **ready to implement** only when ALL hold (proposed; for Baz/Codex ratification):

1. **C‑gaps closed** for anything it touches (themes, collaboration, migration governance, CI reporting).
2. **Data‑dictionary** entry exists (entities, keys, scope, precision, RLS, audit).
3. **RPC contract(s)** documented and verified against live signatures.
4. **Seed content** exists where the family posts (COA roles, account‑determination rules, numbering, workflow).
5. **Accounting depth decisions** that affect its schema are ADR‑ratified (esp. A1 ledger dimension, A2 budgetary basis) **before** any journal/ledger migration.
6. **RTM rows** have testable acceptance criteria + traceability.
7. **DoR/DoD template** applies; reference map cites cleared‑license sources.

Until 1–7 hold for the critical‑path engines, implementation should stay on **S0/S1 enablement + contract authoring**, not feature screens.

---

## 8. Proposed closure sequence (no duplicate rebuild, no new cost) | تسلسل الإغلاق المقترح

1. **Wave 0 (docs‑only, days):** C1–C4 consistency fixes + CI docs‑path reporting fix.
2. **Wave 1 (contracts, critical path):** Data dictionary + RPC catalog for Posting/Account‑Determination/Business‑Partner/Numbering/Entitlements and S2/S3 finance families; MODULE_CATALOG.json; DOR_DOD.md; RTM acceptance criteria for FIN P0 (#275).
3. **Wave 2 (accounting ADRs before schema freeze):** A1 ledger dimension, A2 budgetary/IPSAS basis, A7 FX amounts — ratified by Baz/Codex.
4. **Wave 3 (seed content):** IFRS + IPSAS + per‑industry COA templates, account‑determination rules, numbering/workflow catalogs → enables onboarding (#274) and P2P/O2C posting (#272/#273).
5. **Wave 4:** proceed with S2 R2R → S3 AR/AP/cash on the now‑buildable contracts; every slice under DoR/DoD with negative‑tenant + GL‑reconciliation evidence.
6. **Parallel, owner‑led:** COMMERCIAL_MODEL.md + AI unit economics; NFR/scale gates; security live‑divergence (#270) closure.

Only after Wave 0–2 land, and Baz + Codex record exact‑head votes, should `FINAL_BLUEPRINT` move from `status=review_candidate` toward a ratified single source of truth.

---

## 9. Review ledger (to be completed by reviewers) | سجل التصويت

| Reviewer | Exact head | Verdict per section (Approve/Amend/Object) | Evidence/line |
|---|---|---|---|
| Claude (independent, author) | `df76f5f` | Authored §2–8; accepts the amendments in §10 below | this file |
| Baz | `df76f5f` (artifact `fef9977`) | Approve §2,5,6,8 · Amend §3,4,7 | #287 comment 2026‑12‑17 14:36Z |
| ChatGPT | `df76f5f` (artifact `fef9977`) | Amend §2–8 (direction agreed, precision fixes) | #287 comment 2026‑12‑17 14:39Z |
| Codex (GPT‑6, quota → 2026‑12‑19) | | pending | |

No consensus, completion percentage, or implementation acceptance is claimed. Disagreements resolve in `AI_DECISION_LOG.md` by evidence + owner vision, per `AI_COORDINATION.md`.

---

## 10. Reconciliation addendum (2026‑12‑17) — corrections accepted after Baz + ChatGPT review

Baz and ChatGPT independently reviewed this opinion at head `df76f5f` and converged: **direction and the real missing pieces stand, but four claims in §3–§6 were over‑stated.** The author (Claude) re‑verified each against source and **accepts** the following amendments. They correct this document; §2–§9 are read subject to them.

- **§3 Contracts — a typed RPC registry already exists; the task is EXTEND, not create.** `src/lib/bmk/contract.ts` (1183 lines, ~159 `bmk_*` entries incl. `bmk_create_journal` L119, `bmk_my_entitlements` L390, `bmk_seed_accounts` L977) + `src/lib/bmk/rpc.ts` scope helper, and `FINAL_BLUEPRINT` L199/L206–220/L228–240 already carry target entities, invariants and API groups. **Corrected requirement:** extend the existing registry with full per‑RPC schemas/returns, auth, state/SoD preconditions, idempotency keys, error codes, tests and deployment flags, and reconcile repo ↔ live ↔ replay. The "**144 overloads**" figure is a historical master‑doc number (not a live count); recount read‑only before any contract freeze. The field‑level data dictionary and versioned seed overlays remain genuinely missing (inventory existing seed/numbering/workflow before adding).
- **§4 Accounting — the ledger dimension is NOT absent.** `FINAL` L14 (multi‑ledger), L129 (journal header includes `ledger`), L206 (`ledgers` table + `fx_revaluation_runs` already modelled), L218 ("journals and lines scoped by tenant/company/ledger"), DEC‑V2‑071. **Corrected requirement:** what is missing is **parallel‑ledger semantics** (ledger‑specific GAAP/currency/calendar/valuation, event→ledger postings, no double‑count, reversals) and **public‑sector budgetary/fund accounting** (appropriation → commitment/encumbrance → obligation → expenditure, fund restrictions, budget availability). Budgetary basis ≠ IPSAS cash/accrual reporting and is not a global toggle. ADR gate applies **before the journal/ledger (and amount) migration specifically**, not before all S2 work; an **additive** migration may be feasible — a destructive retrofit is not inevitable.
- **§5 SaaS/Commercial — Express/Professional/Enterprise are SETUP PROFILES, not pricing tiers** (`FINAL` L92). Pricing tiers are separate and remain open. The `MODULE_CATALOG`/stable module‑code + PKG‑001 crosswalk blocker for the entitlements engine stands.
- **§6 Engineering/Gov — RTM already has acceptance fields.** Keys include `acceptance`/`accepted`/`acceptance_evidence`; **106/106 acceptance non‑empty**, **0 accepted, 0 PKG‑mapped**, tests ≈ 29 verified / 5 reported / 72 unknown. **Corrected requirement:** refine the existing criteria into executable tests + traceability (req→SCR→RPC→test) and populate `pkg001_id`, rather than "create criteria." `bank_statement_lines` live‑divergence stands (candidate `scripts/ci/candidates/legacy_bank_statement_lines_acl.sql`, not live‑applied).
- **§2 Consistency — two cautions accepted:** adding a 31st family or changing the 24 engines for Collaboration (DEC‑V2‑186/187) is an **owner decision** (fold‑in vs new family); and the CI fix must make required checks **report** on docs paths **without bypassing any substantive gate** (no blind no‑op green). Theme count = **24** confirmed.

**Net:** three of the "missing" items in §3/§4/§6 are *extend/refine*, not *create*; the ledger dimension exists. The critical‑path conclusion is unchanged: field‑level data dictionary + full contract schemas + seed content + parallel‑ledger/IPSAS semantics + module catalog, with A1/A2/A7 ADRs before the affected schema migration.

### Converged ratification conditions (review_candidate → ratified)
1. Wave 0 consistency fixes merged green. 2. A1/A2 (and A7) ADRs recorded in `AI_DECISION_LOG.md`. 3. **Codex exact‑head review recorded** (quota → 2026‑12‑19). 4. `check_blueprint.py` updated to assert `ratified` **only** in a separate authorized ratification PR, never weakening it. 5. Owner explicit ratification. Until all hold: status stays `review_candidate`.
