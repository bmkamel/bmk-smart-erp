# BMK Nexus — Project Vision (permanent reference)

Global, intelligent, enterprise ERP for companies and corporate groups, built to
compete with SAP S/4HANA, Oracle Fusion/NetSuite, Dynamics 365, Odoo, Zoho — a real,
usable, SaaS-rentable product, not a demo.

## Mandatory architecture characteristics (foundation from day one)
Multi-Tenant, Multi-Group, Multi-Company, Multi-Legal-Entity, Multi-Branch,
Multi-Business-Unit, Multi-Country, Multi-Currency, Multi-Language (Arabic RTL +
English LTR), Multi-User, Multi-Industry, Multi-Ledger, Multi-GAAP,
Multi-Tax-Jurisdiction, Multi-Fiscal-Calendar, Multi-Warehouse, Financial
Consolidation, Intercompany, AI-Native, API-First, Modular, Enterprise Security,
Commercial SaaS readiness, Mobile responsive.

## Approved visual identity and user appearance freedom (2026-12-11)

BMK Nexus — Cloud ERP. Clean Slate is the default appearance; the
reference-inspired globe and teal/gold sign-in layout remains available through
the BMK preset, not a mandatory user appearance. Preserve all 24 appearance
presets, stable theme IDs and the shared ThemePicker on sign-in and
authenticated workspaces. A saved valid choice takes precedence over the
default, survives reload and sign-in/sign-out on the same browser, and remains
freely changeable, including light and dark presets. New UI uses
shared semantic color tokens, never forces a theme or resets user preferences.
The product name, logo and accessible functional controls remain consistent
across themes. Internal ERP screens prioritize legible, efficient business
workflows over decorative effects. Test all existing presets, mobile and
Arabic RTL/English LTR; appearance cannot affect data, permissions or accounting.

## Enterprise model (flexible, not one fixed hierarchy)
Platform → Tenants → Groups → (Holding/Legal Entities/Companies) → Branches →
Business Units → Departments → Cost/Profit Centers → Warehouses → Projects.
Data isolated per tenant/company by **server + RLS**, never UI-only.

## SaaS control plane (platform owner → group admin → company) — directive 2026-12-10
Three authority tiers, enforced server-side:
1. **Platform owner (super-admin, above all tenants).** A dedicated console to:
   create a **group-of-companies (tenant)** that rented the system; set subscription
   **start date + end date** and **renew** it (annual cloud subscription, renewable);
   create the **group-admin login** (username/password) the group will use; choose
   **which modules/programs** the group may use — module entitlements are per-group,
   so different groups get different module sets by business sector. (A group-level
   country may be captured as a default only.)
2. **Group admin.** Within the modules the group subscribed to, **activate a subset
   per company** (a program can be on for one company and off for another under the
   same group); create **users and an admin for each company**.
3. **Company admin / users.** Operate the activated modules for their company.

Rules: subscription window gates access (expired → no access); a company can only use
modules that are both group-subscribed and company-activated; posting via workflow.
**Country, tax regime and functional currency are per COMPANY (legal entity), not per
group** — a company under a group may sit in a different country with a different tax
regime and currency; the group-level country is only a default. One **consolidated trial
balance per group** across its companies, translated into the **group presentation
currency** (multi-currency consolidation). Backward-compatible: tenants with no
subscription row are treated as unmanaged (control plane is opt-in).

## Directives addendum 2 (2026-12-10) — see claude/BMK_SMART_ERP_Directives_Addendum_2_AR.md
1. **Self-service 90-day trial**: a group admin signs up (group data + email + phone +
   own username/password), a 90-day trial auto-activates across all modules; usage stops at
   trial end and resumes on a paid subscription.
2. **Multi-level COA (≥5 levels)**: 4 header levels + ≥1 detail; **only leaf accounts are
   postable** — a parent that has children cannot receive transactions (DB-enforced).
3. **Opening balances via a prior fiscal year**: open a year before the live one, enter
   balances + open items, then **close it** to roll balances forward (P&L → retained
   earnings; balance-sheet accounts carried forward).
4. **Unified business partner**: one partner with roles customer / supplier / legal entity /
   employee (SAP BP / Oracle TCA pattern).
5. **Per-module Settings screen**: movement/transaction types, document number sequences,
   account mapping, etc., configurable per module.
Guiding principle: adopt the best standards/practices of the leading suites so the product
starts where others left off.

## Functional scope (domains)
Financial (GL, AR, AP, Fixed Assets, Banking/Treasury/Cash, Consolidation,
Intercompany, Tax, Cost Accounting, Budgeting/Planning, Reporting, Revenue
Recognition, Lease, Credit, Reconciliation); Commercial (Procurement, Sales,
Pricing, Quotations, Contracts, Invoicing, Returns, Payments, CRM); Supply Chain
(Inventory, Warehouses, Valuation, Logistics, Planning, Batch/Serial); Manufacturing
(MO, BOM, MRP, Work Centers, Costing, Quality, Maintenance); HCM (HR, Recruitment,
Payroll, Attendance, Leave, ESS, Performance, EOS Benefits); Enterprise (Projects,
Contracts, DMS, EAM, Risk, Compliance, Audit, Workflow/Approvals, BI, Reporting,
Notifications, Tasks); Commerce (POS, E-Commerce, Portals, Loyalty, Promotions,
Payments); Platform (Tenant/User/Org, Roles/Permissions, Config, MDM, Localization,
Integration, Audit, SaaS admin, Subscriptions, Licensing, Entitlements); Enterprise
AI (Assistant, Accountant, CFO, Auditor, Analyst, Forecasting, Document
Intelligence, Agents, Automation, Config Assistant, Risk Detection).

## All industries via one core
Shared core + configurable Industry Packages + Extensions + Business Rules +
Workflows + custom fields. No separate fork per industry.

## Accounting is the backbone (deterministic, never replaced by AI)
Double-entry; COA; GL; posting engine + rules; journal entries/approval/reversal;
financial dimensions; fiscal years/periods; period close; trial balance; financial
statements; subledger reconciliation; consolidation; multi-currency/ledger; IFRS +
local frameworks. Controls: no unbalanced posting, posted entries immutable (reverse
only), no posting to closed periods, no duplicate posting, atomic + idempotent,
numeric/decimal money (no floats), audit trail, separation of duties, server/DB
permission checks, reports tie to GL, subledgers tie to control accounts.

## Canonical backend
The system of record is the **`bmk` schema** on the Lovable DB, reached via the
`public.bmk_*` RPCs (RBAC + separation of duties + idempotency already enforced).
Build all modules there. See `CLAUDE.md`.

## AI layer (provider-agnostic)
Anthropic/OpenAI/Gemini/DeepSeek/OpenRouter/Ollama + more. Provider registry,
multiple keys, secure key storage, connection testing, model management, failover,
usage/cost tracking, routing, permissions, audit, tool execution, approval controls.
AI never bypasses accounting/security/permission controls.

## Execution policy
Build real, tested, functional software — not documentation. Autonomous on routine
engineering; ask approval only for destructive/irreversible actions, unapproved
cost, fundamental DB/hosting change, vision change, moving sensitive data out,
high-risk production deploy, or exceeding granted scope.

## Education and global enterprise scope extension (2026-12-11)

Product scope requirement, not an implementation-status claim. Preserve the existing canonical backend and security/financial gates. Each package must have a module catalog entry, dependencies, feature entitlements, role/scope matrix, data model, workflows, API contracts, acceptance tests and traceability to PKG-001. Build shared services once; no per-industry forks.

### BMK Education Suite
Three independently entitled, interoperable packages:
- **EDU-SCH — School ERP:** K-12 student information system, admissions and enrollment, campus/grade/class/section, guardians and custody/access rules, student affairs, attendance, behavior, safeguarding, special education, health (restricted), transport, library, canteen, activities, school supplies, fees and payment plans, transfers, progression and certificates, parent/student portals.
- **EDU-UNI — University ERP:** faculties/departments/campuses, academic programs/degrees, course catalog, admissions, credit hours, registration/add-drop/waitlists, prerequisites, academic advising, GPA/CGPA, degree audit, scholarships/aid, student accounts, faculty workload, research/grants/ethics, postgraduate theses, internship/career services, housing, alumni, accreditation, graduation and transcripts.
- **EDU-ACM — Academic Management:** academic calendars/terms, curriculum and study plans, courses/subjects, sections, teacher assignment and workload, constraint-based timetabling, lessons and substitutions, attendance, assignments, question banks, examinations, invigilation, marking, gradebook, moderation and approval, grading scales, results publication, retakes/appeals, promotion/repetition/transfers, learning outcomes, teacher evaluation, quality assurance, LMS, virtual classroom integrations and teacher portal.

Education invariants: tenant/group/campus and role-specific access; guardian and student privacy, age-appropriate access, no cross-tenant disclosure; grade/result version history and approved publication; configurable grading/promotion policies and academic calendars; no schedule conflicts (teacher/room/cohort); simulated and approved academic-year rollover preserving prior records; distinct academic enrollment vs. finance status. Fees, scholarships, discounts, collections, refunds and revenue recognition use the shared AR and posting engine (not a second ledger). Link teachers to HCM, assets/rooms to facilities, supplies to inventory, and procurement to the common P2P flow. No automatic high-stakes AI grading, admission or progression decisions without authorized review.

Interoperability targets (not certifications): 1EdTech OneRoster (rosters/grades), LTI (learning tool integration), QTI (assessment), CASE (competencies), Edu-API (higher education), Open Badges/CLR (credentials), Ed-Fi for school data where applicable. Benchmark Oracle PeopleSoft Campus Solutions, PowerSchool SIS, Ellucian, Moodle/Canvas and specialist timetabling solutions. Local education regulatory reporting and privacy must be validated by jurisdiction.

### Global enterprise systems (shared capabilities)
ERP/financials and controlling, EPM/FP&A, GRC, HCM/payroll/WFM, CRM/CX, SCM/S&OP, MRP/MES/QMS/PLM, WMS/TMS, EAM/CMMS/FSM, procurement/SRM, order management/CPQ/commerce/POS, project portfolio and professional services, enterprise content/DMS/records, BPM/workflow/RPA, MDM/data governance, BI/analytics, integration/API/EDI, IAM/SSO, ITSM/ITAM, cybersecurity/BCM/DR, ESG/sustainability, revenue/subscription/billing, and enterprise AI. Integrate mature specialist systems where preferable to building everything natively, via governed adapters.

Industry packs extend the shared core: education, healthcare, real estate/property/facilities, construction/contracting, retail/e-commerce, manufacturing, wholesale/distribution/logistics, hospitality, agriculture, automotive/fleet, professional services, nonprofit/grants, public sector, energy/utilities. Banking/insurance/clinical core systems are distinct regulated products requiring separate risk and compliance assessment; integrate before considering native implementations.

### Delivery priorities
First security and tenancy remediation, database reproducibility, common financial posting engine and accounting acceptance gates. Then shared master data, AR/AP and P2P/O2C; education pilot with student/guardian records, admissions, enrollment, academic calendars, timetabling, attendance, gradebook/results and promotion, fee integration. Next school operations, university credit/degree lifecycle, LMS interoperability, advanced research and sector features. Scope is not a commitment to simultaneous delivery. No Lovable AI agent calls for implementation; use GitHub branches/PRs and tests.

## Mandatory shared reference workflow (2026-12-11)
At session start read `docs/references/README.md` and `docs/references/GLOBAL_REFERENCE_REGISTRY.json` alongside `PROJECT_VISION.md` and `PROJECT_STATE.md`. The canonical private repository is bmkamel/bmk-smart-erp, main branch. Use pinned source revisions for relevant business capabilities and verify licenses before reuse. SAP/Oracle/Microsoft references provide enterprise behavior; open ERP references provide implementation evidence. Inspect existing BMK code and record reference, gap and acceptance evidence in RTM; implement tested business workflows, not documentation alone. Read public upstream directly when no fork exists. Never import third-party runtime code wholesale or transmit confidential uploads. Existing accounting/security/appearance rules and no-unapproved-cost policy remain binding.

## Owner-approved enterprise journey extension (2026-12-13)
The [approved enterprise operating platform and user journey](docs/architecture/APPROVED_ENTERPRISE_JOURNEY.md) is a binding extension of this vision. Preserve current brand, governance, release gates and PKG-001. Prioritize Implementation Center and the shared posting engine, with complete user-facing process acceptance. The [benchmark queue](docs/references/ENTERPRISE_BENCHMARK_QUEUE.md) supplements pinned references; no new paid dependencies or production approval.

## Owner directive 2026-12-17 — giant enterprise ERP, ready for every industry, low price

Bassem's governing vision, restated 2026-12-17: BMK Nexus is not another small AI-built app. It is a giant enterprise ERP at the scale of SAP, Oracle and the largest ERP suites, serving **all sectors**: every industry's capabilities are present **ready out of the box** — whatever a company's field of work, its modules, settings, chart of accounts and cost/profit centers are already there and activated (e.g. via the Setup Wizard), never bespoke-built per customer. The full capability set of the large suites (SAP/Oracle class) is offered at a **low price**, and the product must carry capabilities **not present in Zoho or Odoo** — exceeding that floor is a requirement, not a nice-to-have; SAP/Oracle are the capability ceiling, Zoho/Odoo the floor to surpass. Depth before breadth in delivery order does not shrink this scope: core first, then industry packs one by one at real depth, no illusory screens.
