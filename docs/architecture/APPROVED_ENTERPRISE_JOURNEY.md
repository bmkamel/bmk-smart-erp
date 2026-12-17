# BMK Nexus — Approved enterprise operating platform and user journey

Owner approval: 2026-12-13, conversation directive “اعتمد” following the strategic user journey report. Baseline main: 233c5b282fb3e8230bca2b93eaf6e217ffb76c6c. **Approved target, not implementation or release acceptance.**

## Binding scope
Retain BMK Nexus commercial identity, existing PROJECT_VISION, PKG-001, RTM, G0–G7 and S0–S9. This document extends rather than replaces them. One shared modular core, independent tenant/company data, Arabic RTL and English LTR, all 24 themes, mobile accessibility, canonical Lovable-managed PostgreSQL bmk and typed RPCs. No paid resources, no Lovable AI calls, no unauthorized schema or live-data changes. Do not treat a source sync as production deployment.

## Customer lifecycle (20 stages)
1. Discover
2. Sandbox trial
3. Register and verify identity
4. Assess organization and industry
5. Design legal and organizational structure
6. Choose subscriptions and packages
7. Provision approved templates
8. Implementation Center
9. Invite users and assign permissions
10. Migrate master data and opening balances
11. Connect external systems
12. Train and simulate
13. User acceptance
14. Approve go-live
15. Operate daily
16. Monitor tasks and exceptions
17. Analyze and forecast
18. Close and consolidate
19. Expand entities and capabilities
20. Support, renew and export

## Setup profiles (three)
- Express: approved defaults for a simple company; progressive disclosure, no omitted mandatory controls.
- Professional: branches, warehouses, dimensions, roles and approval workflows.
- Enterprise: multiple legal entities, jurisdictions, currencies, ledgers, consolidation, integrations and implementation plan.

Preserve 90-day trial and existing subscription policy; no automatic purchase, entitlement escalation or unapproved cost. Company country/tax/functional currency independent of group presentation currency. Tenant boundary enforced server-side. Setup is resumable; sensitive settings and launch gates require authorized evidence. Different setup profiles use the same core, not forks.

## Functional families (30)
1. Financial Management
2. Controlling
3. Group Finance
4. EPM & FP&A
5. Treasury
6. Tax & Compliance
7. Sales Management
8. CRM & CX
9. Procurement & SRM
10. Inventory & WMS
11. TMS & Logistics
12. SCM & S&OP
13. MRP & Manufacturing
14. MES
15. QMS
16. PLM
17. EAM & CMMS
18. FSM
19. HCM
20. Payroll & WFM
21. PPM & PSA
22. CLM & Billing
23. Commerce & POS
24. DMS & ECM
25. GRC
26. ITSM & ITAM
27. ESG
28. BI & Analytics
29. BPM & RPA
30. Enterprise AI

Conceptual taxonomy, not entitlement/SKU codes; map to existing PKG-001 and RTM before implementation. Do not mark catalog-only features accepted.

## Shared logical engines (24)
1. Organization
2. Identity & Access
3. Entitlements
4. Master Data
5. Business Partner
6. Provisioning
7. Numbering
8. Document Lifecycle
9. Workflow
10. Business Rules
11. Approvals
12. Business Events
13. Account Determination
14. Posting
15. Tax
16. Currency
17. Cost & Valuation
18. Reconciliation
19. Consolidation
20. Reporting
21. Integration
22. Audit
23. Localization
24. AI Orchestration

Modular monolith first; shared logical boundaries do not imply 24 deployed services. Reuse existing implementations; preserve deterministic double-entry, decimal arithmetic, immutable posted journals, authorized reversal, idempotency, closed-period locks, audit and subledger reconciliation. AI proposes and explains; never bypasses financial controls.

## Industry packs (14 initial families)
1. Retail and commerce
2. Manufacturing
3. Construction
4. Real estate
5. Education (EDU-SCH, EDU-UNI, EDU-ACM)
6. Healthcare administration
7. Hospitality
8. Transport and distribution
9. Agriculture
10. Automotive
11. Professional services
12. Nonprofit and grants
13. Public sector
14. Energy and utilities

Independent industry and country localization configuration; no industry forks. Healthcare clinical, banking and insurance core products require separate assessment; integrate first. Country pack sequence proposed UAE, Saudi Arabia, Egypt, then other markets; country-specific compliance validation and effective dates mandatory.

## End-to-end business cycles (15)
1. Lead-to-Cash
2. Source-to-Pay
3. Record-to-Report
4. Plan-to-Produce
5. Design-to-Release
6. Forecast-to-Fulfill
7. Hire-to-Retire
8. Acquire-to-Retire
9. Project-to-Profit
10. Contract-to-Renewal
11. Issue-to-Resolution
12. Budget-to-Control
13. Close-to-Consolidate
14. Admit-to-Graduate
15. Idea-to-Product

Each cycle needs roles, scope, predecessor/line linkage, approvals, exceptions, reversals, reporting, reconciliation where relevant, and positive/negative acceptance tests. Use APQC and Microsoft process catalog as taxonomy references, not copied proprietary assets.

## Four experience surfaces
Platform owner console, group management console, company role-based workspaces, external/self-service portals. Role and entitlement scoped navigation, global company/branch/period selection, task inbox, search, saved views, document drilldown and exports. No fabricated KPIs. Support all themes and RTL/LTR.

## Implementation Center — next delivery slice
Inventory existing setup and onboarding UI, use current RPCs only where contracts and authorization are verified. Show real evidence for organization, subscriptions, chart, posting rules, tax/currency, users/roles, migration, UAT and go-live. Unknown/unverified must never be displayed as completed; no persisted checklist or percentage implying readiness without backend support. Separate design/proposal from production actions. Gate only dependent operations; resume and retry safely. Start with scoped read-only evidence and existing authorized settings/navigation; introduce persistence and state changes only through separately approved contracts. Parallel engineering track: Universal Posting Engine, preserving shared kernel and exact account determination; no bypass of migration governance.

## Acceptance and sequencing
Existing P0/P1 financial/security foundations, then integrated commercial cycles, expansion, industry solutions, advanced intelligence. The report's P0–P5 descriptions are planning groupings, not new release IDs. User journey acceptance requires real scenario evidence including registration, setup resume, company isolation, role access, opening balances, first complete transaction, source-to-journal lineage, period close and export/restore. Design targets: ordinary initial registration <5 minutes; simple company setup in one session where feasible; zero duplicate or unbalanced posted journals; zero tested cross-tenant access; tested mobile tasks; validated RPO/RTO. These are targets, not measured results. IFRS/IAS, IFRS 18 (annual periods starting 2027-01-01, early application permitted), local law, WCAG 2.2 AA, OWASP ASVS and other applicable standards require separate verified compliance evidence.

## Remaining production blockers
UECOA central template installation/adoption, old writer revocation, automatic GL activation provisioning, real-login acceptance and managed DB deployment authorization remain open; PR #130 only enables UI conditional on scoped server capability. No changes to accounting data, auth, subscriptions or database in this adoption. Continue independent safe work rather than reporting these as closed.

## References
See [enterprise benchmark queue](../references/ENTERPRISE_BENCHMARK_QUEUE.md), [canonical reference registry](../references/GLOBAL_REFERENCE_REGISTRY.json), [master blueprint](NEXUS_MASTER_BLUEPRINT.md), and [approved vision](../../PROJECT_VISION.md). Exact source and license verification required for each slice. No claim of exhaustive comparative product testing.
