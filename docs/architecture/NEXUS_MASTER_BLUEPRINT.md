# BMK Nexus — Cloud ERP | Master Blueprint v0.1
**2026-12-11 · Proposed target architecture + evidence baseline · Not a release acceptance**  
Baseline inspected: [4c1c5306](https://github.com/bmkamel/bmk-smart-erp/commit/4c1c5306d2692f88a5cc96d07fb1290bee7ea04b). 
This document translates the approved product vision into an implementation map. It does not replace PROJECT_VISION, original Gate 0–7, or authoritative PKG-001. Arabic descriptions use English technical identifiers where necessary.

## 1. Source of truth and boundaries | مرجعية وحدود
- Approved scope: [PROJECT_VISION.md](../../PROJECT_VISION.md), original November master dossier/architecture/roadmap, [RTM](../rtm/requirements.json), [RECOVERY_PLAN.md](../references/RECOVERY_PLAN.md).
- Current system: React 19/TypeScript/TanStack Start/Tailwind/Radix, Lovable-managed authentication and database APIs, PostgreSQL `bmk`, public bmk_* RPCs; GitHub CI. Preserve existing code and branding/24 themes; independent modular monolith, no premature microservices or third-party ERP runtime.
- Reference library: [GLOBAL_REFERENCE_REGISTRY.json](../references/GLOBAL_REFERENCE_REGISTRY.json), 60 exact revisions (reviewed or discovery); inspect relevant source + license per slice, not a claim of full analysis. User-supplied private SAP scope/Analytics/Joule and Fiori catalogs remain private. Reference systems are research input only, not live dependencies.
- Original November infrastructure is historical; December canonical Lovable DB takes precedence. BADP is a separate development platform, not the ERP runtime.
- Evidence status: current code/database inspection is read-only and partial; no browser UAT, load/restore test, penetration test, migration application or new runtime modifications in this batch.

## 2. Current versus target | الواقع والمستهدف

| Evidence at baseline | Meaning / action |
|---|---|
| GitHub and Lovable both at 4c1c5306 | Same code snapshot, not proof of successful runtime |
| 105 bmk tables, 104 RLS, 24 FORCE RLS, zero direct grants to anon/authenticated/PUBLIC | Preserve RPC-only path; inspect authorization function-by-function; no indiscriminate FORCE |
| 144 public bmk_* function overloads, 143 SECURITY DEFINER, 2 anon executable | Audit exact privileges and intended anonymous onboarding; no blanket revocation |
| 1 tenant, 1 company, 0 journals | No evidence of operational accounting adoption |
| 16 registered module codes; 19 generic areas | Catalog/workspace presence does not prove workflows |
| Git journal 56 entries through 0054; live migration ledger 31 | Out-of-band history complicates comparison; reconstruct exact deployment manifest |
| fx_revaluation_runs and period_close_cases absent live; journal entry/line triggers queried show only open item and postable leaf guards | 0048–0054 functionality cannot be treated as deployed; independently test/apply in controlled migration batch |
| 4313-line ManagedWorkspace; ModuleAdmin company selection and scoped navigation fixes in main | Retain improvements; split into typed workspaces; browser regression still required |
| Number(...) still used in money inputs | Fix decimal transport/display and validate malformed entries; no float posting arithmetic |
| bmk_my_entitlements(t,c) body lacks caller/company membership check | P0 server authorization remediation, not a demonstrated financial disclosure |
| RTM: 106, partial 59 / unknown 44 / catalog 3; accepted 0; 11 reported tests | No release acceptance; see capability map |
| CI workflow defines PG16 replay and 6 RPC suites; lint/tsc advisory; push runs for exact baseline empty | Verify PR CI evidence; make gates blocking before release |

## 3. Target system context | المخطط المؤسسي العام

```mermaid
flowchart TB
  REF["Reference library • SAP / Oracle / Microsoft / OSS"] -. "Design and test evidence" .-> ENG["GitHub engineering • separate BADP • CI / RTM"]
  ENG -. "Reviewed release" .-> UI
  U["Users • accountants • employees • customers • guardians"] --> UI
  O["Platform owner / group / company admins"] --> CP
  subgraph Experience["Experience | تجربة المستخدم"]
    UI["Nexus Launchpad • EN/AR • 24 themes • mobile"]
    CP["SaaS control console"]
    UI --> WS["Role workspaces • tasks • reports • search"]
  end
  subgraph Boundary["Trusted request boundary"]
    AUTH["Lovable-managed auth • session / identity"]
    API["Typed bmk RPC gateway"]
    POLICY["Scope • RBAC • subscription • module • SoD"]
    AUTH --> API --> POLICY
  end
  WS --> API
  CP --> API
  subgraph Product["Modular ERP core"]
    FIN["Financials / EPM / consolidation"]
    OPS["Procure / sell / stock / manufacture"]
    PEOPLE["HCM / projects / assets / service"]
    EDU["EDU-SCH / EDU-UNI / EDU-ACM"]
    IND["Industry extensions"]
    SVC["Shared business services"]
    FIN --> SVC
    OPS --> SVC
    PEOPLE --> SVC
    EDU --> SVC
    IND --> SVC
  end
  POLICY --> FIN & OPS & PEOPLE & EDU & IND
  SVC --> POST["Deterministic accounting kernel + record linkage"]
  SVC --> DB[("Canonical PostgreSQL bmk")]
  POST --> DB
  DB --> READ["Scoped reporting / analytics read models"]
  READ --> WS
  AI["Governed enterprise AI • provider adapter • proposals"] --> API
  EXT["External systems • governed adapters / events"] <--> API
  DB --> AUDIT["Audit • telemetry • backup / restore"]
```

Solid lines are target logical data paths, not proof all nodes exist. Dashed reference and development links are design-time, not live dependencies. Shared services are in-process/module boundaries and SQL services initially, not separate deployed microservices.

## 4. Organizational model and SaaS | الهيكل التنظيمي
```mermaid
flowchart TB
  PLATFORM["Platform owner"] --> TEN["Tenant subscription • trial 90 days • expiry"]
  TEN --> GROUP["Business group • presentation currency"]
  GROUP --> CO1["Legal company A • country / tax / currency"]
  GROUP --> CO2["Legal company B • country / tax / currency"]
  CO1 --> B1["Branches / business units"]
  CO2 --> B2["Branches / business units"]
  B1 --> DIM["Departments / cost and profit centers / projects / warehouses"]
  B2 --> DIM
  CO1 --> L1["Primary / parallel ledgers • GAAP • fiscal calendar"]
  CO2 --> L2["Primary / parallel ledgers • GAAP • fiscal calendar"]
  L1 --> CONS["Group reporting • translation / elimination / NCI"]
  L2 --> CONS
  TEN --> ENT["Group-subscribed modules"]
  ENT --> ACT["Company activation subset"]
  ACT --> ACCESS["Role + scope + feature access"]
```
One tenant is the isolation boundary. Current SaaS provisioning maps a rented group to a tenant; do not assume permanent one-to-one cardinality for holding structures without approving schema design. Company is legal/accounting scope; branch and dimensions are not substitute ledgers. A tenant can never cross into another tenant by UI selection, guessed IDs or AI. Unmanaged legacy tenants retain approved opt-in behavior; validate membership independently of subscription.

## 5. Functional capability structure | كتالوج القدرات الأولي
The following packages are conceptual product domains, not new approved SKU codes or a replacement of PKG-001. [NEXUS_CAPABILITY_MAP.json](NEXUS_CAPABILITY_MAP.json) maps all 106 RTM IDs exactly once, preserves their original priorities/scopes/status, and defines dependency/acceptance groups.

| Package | Essential subdomains | Evidence / next target |
|---|---|---|
| Platform | IAM/SSO, tenant, group, company/branch, subscriptions/trial, entitlements, configuration, MDM, numbering, workflow, tasks, docs, audit, localization | Partial; P0 server scope, then dedicated settings/launchpad |
| Finance | GL, COA, journal, ledgers, calendars, R2R, AR/AP, credit/collections, cash/bank rec, FX, tax, assets, leases, budget, costs, revenue, statements | Partial GL and subledgers; decimal and common posting first; bank rec/aging/close acceptance |
| Group finance | intercompany, ownership, mapping, FX translation, eliminations, NCI, group TB/statements | partial group reporting; no full consolidation acceptance |
| Commerce | CRM/CX, SRM, quotes/CPQ/pricing/contracts, P2P/O2C, invoicing/returns, POS, e-commerce, portals, loyalty | partial PO/SO/receipt/delivery; missing matching and lineage acceptance |
| SCM | items/UOM, warehouse, stock/valuation, batches/serials, reservation, WMS/TMS, planning/S&OP | partial stock; extend valuation and warehouse before operations acceptance |
| Manufacturing | BOM/routing/MRP, work orders, MES, costing/QMS/PLM/maintenance | catalog only in RTM; assess before implementation |
| HCM | employees, recruitment, payroll, attendance/leave, WFM, ESS, performance, EOS | catalog only; local payroll compliance |
| Projects & assets | PPM/PSA, time and billing, contracts, EAM/CMMS/FSM, facilities | projects catalog; operational scope unverified |
| Education | EDU-SCH SIS, guardians/fees/transport/library; EDU-UNI credits/degree/research/campus; EDU-ACM calendar, timetable, attendance, grades, outcomes/LMS | tables and 4 generic areas, one education entitlement; preserve three separately entitled packages as target |
| Enterprise services | DMS/records, GRC, BPM/RPA, ITSM/ITAM, ESG, EPM/BI, analytics, API/EDI | partial governance and financial reporting; dedicated user workflows needed |
| Enterprise AI | providers/models/keys, cost, routing, assistant/financial/auditor/analyst, document proposals, bounded agents | unverified in RTM; no direct posting or scope bypass |
| Industry packs | education, healthcare, property, construction, retail, manufacturing, distribution/logistics, hospitality, agriculture, fleet, professional, nonprofit, public, energy | configure common core; regulated banking/insurance/clinical integrate first; assess separately |

## 6. Shared services and financial kernel | المحركات المشتركة
Implement logical boundaries once: Organization/Scope; Identity/Entitlements; Master Data; Configuration/Effective Dating; Numbering; Business Events; Workflow/Approvals; Document Lifecycle; Record Linkage; Account Determination; Currency/Tax; Cost/Valuation; Posting/Ledgers; Consolidation; Reporting/Analytics; Integration/Outbox; Tasks/Notifications; Audit; AI Governance. A logical boundary does not mandate a new database or process.

```mermaid
flowchart TB
  SRC["Operational document • approved source"] --> EVT["Typed business event + stable request key"]
  EVT --> VALID["Scope, state, quantity/value/tax, predecessor checks"]
  VALID --> MAP["Versioned account determination rules"]
  MAP --> RULE["Ledger / accounting basis / FX / dimensions / rounding"]
  RULE --> WF["Maker / Checker / Poster • policy"]
  WF --> TX["Atomic posting transaction • lock period • exact balance"]
  TX --> JE["Journal header + lines • immutable once posted"]
  TX --> LINK["Typed source-to-target linkage + audit + outbox"]
  JE --> SL["Open items / subledger reconciliation"]
  JE --> GL["GL / TB / statements / parallel ledgers"]
  SL --> REC["Exceptions and reconciliation"]
  LINK --> REC
  GL --> GR["Consolidation and reporting"]
  JE --> REV["Correction via authorized reversal / adjustment"]
  REV --> EVT
```
Manual journals enter at approved event boundary; retain existing RPC signatures where practical. No AI can write posted journals directly. Numerical amounts remain exact decimal strings at UI/API boundary and numeric in DB. Use currency precision and transaction/base/reporting amounts; never confuse reporting currency with additional GAAP ledger. Account mappings versioned by effective date/scope. Period close serializes with posting; opening via prior year close transfers cumulative BS and retained earnings without double-counting. Audit evidence must survive reversal.

## 7. Record linkage and business cycles | المستندات والترابط
```mermaid
flowchart LR
  PR["Requisition"] --> RFQ["RFQ / award"] --> PO["PO"] --> GR["Goods receipt"]
  GR --> MATCH["3-way match"] --> AP["AP invoice"] --> PAY["Payment"]
  QU["Quotation"] --> SO["Sales order"] --> DEL["Delivery"] --> AR["AR invoice"] --> CASH["Receipt"]
  GR --> STOCK["Stock movements / valuation"]
  DEL --> STOCK
  AP --> JE["Shared posting kernel"]
  AR --> JE
  PAY --> JE
  CASH --> JE
  STOCK --> JE
  PAY --> BANK["Bank reconciliation"]
  CASH --> BANK
  JE --> GL["GL / TB"]
  PO -. "Typed source links" .-> MATCH
  SO -. "Typed source links" .-> AR
```
Allow many-to-many partial matches with line-level quantity, UOM conversion, amount, tax, currency and reversals. Track document/version/scope/source and target IDs, type, timestamps, correlation, idempotency, allocation, approval and evidence. Detect orphan, duplicate, quantity/value mismatch, missing journal or bad sequence. Do not silently repair accounting links. State machines specific to each document; returns/credit notes and cancellations are explicit events.

## 8. UX blueprint | المخطط الوظيفي للشاشات
Replace generic RPC forms progressively, not login branding. Layout: global company/branch + fiscal period selector; navigation by role/entitlement, favorites, search, task inbox; workspace header with scope, KPIs backed by authorized data, list/filter, saved views; typed document editor with master/detail, lookup names not raw IDs, validation, attachments, approval/history, accounting preview, related records; reports with drill-down/export. No fabricated KPI values. Administration includes setup checklist, effective-date/config version and import preview/validation. Product-wide EN/AR and bidi codes, mobile/keyboard accessibility and stable 24 themes. Use SAP Fiori and Oracle Redwood as references; UI5 React evaluation only, no mandatory library switch.

## 9. Execution dependency map and acceptance | خريطة التنفيذ
```mermaid
flowchart TB
  S0["S0 • scope, security, CI, DB reconciliation"] --> S1["S1 • Launchpad / configuration"]
  S1 --> S2["S2 • Record to Report"]
  S2 --> S3["S3 • AR/AP/cash/FX"]
  S2 --> S5["S5 • stock/valuation"]
  S3 --> S4["S4 • P2P/O2C"]
  S5 --> S4
  S3 --> S6["S6 • enterprise finance / group"]
  S3 --> S7["S7 • Education"]
  S2 --> S8["S8 • enterprise / industries"]
  S2 --> S9["S9 • analytics / integration / AI / scale"]
  BADP["Separate BADP • governed engineering automation"] -. "No runtime dependency" .-> S0
```
S4/S5 interface design can run together; S4 end-to-end acceptance requires valuation and inventory. All scopes retain original RTM R1/Expansion/Separate labels; this plan is a dependency graph, not a new release numbering or promise of dates.
- First engineering batch: validate current entitlement UI, P0 server membership checks, decimal transport, independent PG16 replay and migration drift plan. Do not use production mutation to test.
- Next visible slice: role-scoped launchpad, company settings and dedicated GL workspace; complete R2R through journal reversal and TB drilldown with synthetic data. Then P2P/O2C with AR/AP and stock.
- Every slice requires source trace, acceptance scenario, code/review, unit/integration/negative tenant tests, browser workflow, GL reconciliation where applicable and deployment evidence. No completion from number of files/tables/screens.
- Original gates remain: G0 source, G1 foundation, G2 finance, G3 operations/linkage, G4 groups, G5 agents, G6 research, G7 industries. Research starts with every slice; not delayed until G6.

## 10. Specific blockers and decisions
1. Resolve contradictory migration ownership instructions (AGENTS Lovable-managed block vs CLAUDE/PROJECT_STATE direct migration approaches). No DDL until approved reproducible deployment path, backup/restore and acceptance. Reconcile status statements claiming complete Phase 1 with live evidence; do not erase history.
2. Verify full schema, RPC auth matrix, exact grants, migration chain, CI, browser acceptance and synthetic negative cases. No live secrets or customer data exposed.
3. Authoritative PKG-001 IDs not recovered; provisional RTM remains. The machine-readable map covers all 106 existing requirements, not every competitor app or future capability.
4. Private reference files inspected by text/headings, not published; no exhaustive code audit of 60 external repositories or all 610 pages; only relevant examples sampled. IMP.rar contents listed (handover package), not fully extracted.
5. Retain current runtime stack and common core (proposal consistent with approved independence). No new hosting, paid services, schema change, upstream installation, Lovable agent invocation or release in this batch. Architecture/priority grouping subject to owner review; no new commercial packages/official IDs created.

## 11. Approved enterprise journey extension (2026-12-13)
Read [APPROVED_ENTERPRISE_JOURNEY.md](APPROVED_ENTERPRISE_JOURNEY.md) before implementing new workspaces. Owner-approved target: 20 lifecycle stages, three setup profiles, 30 functional families, 24 shared logical engines, 14 industry families and 15 business cycles. Existing architecture, RTM and G0–G7/S0–S9 remain authoritative; next independent slice is Implementation Center with scoped evidence, alongside shared posting engine work. This extension is not production acceptance.
