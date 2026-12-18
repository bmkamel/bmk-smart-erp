# BMK Nexus — Master Blueprint v2.0 | المخطط المعماري والتنفيذي الموحد

**Date / التاريخ:** 2026-12-17 · Asia/Dubai  
**Status / الحالة:** Owner-approved design baseline (DEC-V2-001–190); ChatGPT consolidation candidate; Baz and Codex exact-revision review pending. **Not a production acceptance or three-party ratification.**  
**Repository:** [bmkamel/bmk-smart-erp](https://github.com/bmkamel/bmk-smart-erp) · [PR #284](https://github.com/bmkamel/bmk-smart-erp/pull/284) · [Issue #283](https://github.com/bmkamel/bmk-smart-erp/issues/283).  
**Integration base:** `675bb97e253474f08b54637d04ec074cb5650aa2` (PR #284 merged 2026-12-17; amendments remain). **Evidence baseline:** main `1e6763e4ab20b70f0c56e69804ddea40decc06ad`; reviewed PR head `fb2fbbc14913ad05b79ed695f07bfe8ad9cfeb13`.

هذه وثيقة عربية أولاً بمصطلحات وعناوين إنجليزية مقابلة. توحد قرارات المالك في المناقشة A–K ومقترح Baz؛ ليست ترجمة حرفية لكل رسائل المناقشة أو دليلاً على تنفيذ كل كيان أو شاشة. الأسماء والحقول والواجهات المستهدفة تحتاج Crosswalk مع الموجود قبل التنفيذ. / Arabic-first consolidated review candidate with English terminology; not a verbatim transcript or proof of implementation. Candidate identifiers require reconciliation before implementation.

## 0. الرؤية والمرجعية | Vision & authority

**AR:** نظام ERP مؤسسي ذكي عالمي واحد، متعدد المستأجرين والمجموعات والشركات والكيانات والفروع ووحدات الأعمال والدول والعملات واللغات والمستخدمين والصناعات والدفاتر والمعايير والفترات والمخازن؛ جاهز عبر قوالب صناعية ومحلية مع عمق وظيفي يستهدف SAP/Oracle وتجاوز Zoho/Odoo في القدرات المتكاملة، بسعر اشتراك مستدام ومتاح. لا تفصيل برمجي لكل عميل، ولا تكرار للنواة. لا ادعاء تفوق أو اعتماد أو جاهزية قبل أدلة مستقلة.

**EN:** One intelligent global multi-tenant, multi-group, multi-company, multi-entity, multi-branch, multi-country, multi-currency, bilingual, multi-user, multi-industry and multi-ledger ERP. Ready-to-configure industry/country packs on a shared core, targeting SAP/Oracle depth and greater integrated capability than Zoho/Odoo at sustainable affordable pricing. No bespoke forks or unsupported commercial claims.

**Non-negotiables:** deterministic double-entry posting; exact decimals; immutable posted journals and linked reversals; SoD; tenant/company isolation at server and database; Lovable-managed PostgreSQL `bmk`; typed `public.bmk_*` contracts; modular monolith first; progressive complexity; central settings; separate industry and country packs; Arabic RTL and English LTR; 24 themes; governed AI and human accountability; evidence-first acceptance; open interoperability and data export; no duplicate rebuild, unauthorized production changes or paid services. BADP remains independent. Regulated clinical/banking/insurance processing is integration-first, not an implied specialist certification.

**Authority hierarchy / ترتيب المرجعية:** mandatory law and provider controls, explicit owner-approved decisions and vision, original PKG-001 when recovered, approved enterprise journey, ratified v2.0 (only after reviews), capability registry and RTM, operational coordination/state, licensed pinned benchmark registry. Historical v0.1 and PR #282 are archived review evidence, not final implementation authority. Requested `0a9e1a5` historical revision was not resolved in prior lookup; do not invent an archive tag. Safe independent development continues during reconciliation.

| Evidence / المصدر | Purpose / الغرض |
|---|---|
| [PROJECT_VISION.md](https://github.com/bmkamel/bmk-smart-erp/blob/1e6763e/PROJECT_VISION.md) | Owner direction, subscription, brand, accounting and scope |
| [APPROVED_ENTERPRISE_JOURNEY.md](https://github.com/bmkamel/bmk-smart-erp/blob/1e6763e/docs/architecture/APPROVED_ENTERPRISE_JOURNEY.md) | 20 stages, profiles, families, engines and cycles |
| [NEXUS_MASTER_BLUEPRINT.md](https://github.com/bmkamel/bmk-smart-erp/blob/1e6763e/docs/architecture/NEXUS_MASTER_BLUEPRINT.md) | Historical v0.1 |
| [RTM](https://github.com/bmkamel/bmk-smart-erp/blob/1e6763e/docs/rtm/requirements.json) | Acceptance evidence, not estimated completion |
| [AI_STATE](https://github.com/bmkamel/bmk-smart-erp/blob/1e6763e/docs/AI_STATE.md) / [PROJECT_STATE](https://github.com/bmkamel/bmk-smart-erp/blob/1e6763e/PROJECT_STATE.md) | Dated operational evidence, not fresh live query |
| [AI_COORDINATION](https://github.com/bmkamel/bmk-smart-erp/blob/1e6763e/docs/AI_COORDINATION.md) | Claims, review, merge, file ownership |
| [Reference registry](https://github.com/bmkamel/bmk-smart-erp/blob/1e6763e/docs/references/GLOBAL_REFERENCE_REGISTRY.json) | 60 pinned reference records; inspect license and applicability per slice |

Benchmark SAP/Fiori, Oracle Fusion/NetSuite, Dynamics, Odoo, ERPNext/Frappe, ADempiere/iDempiere, OFBiz, Tryton, Zoho, APQC, Moodle/1EdTech, Superset, Keycloak and workflow engines. Record source/revision/license/capability/gap/design/test/RTM. No wholesale imports or competitor screenshots as product assets. Verify any comparative marketing claim separately.

## A. الوحدات والقدرات | Modules & capabilities

### A1. 30 functional families / العائلات الوظيفية
| Family | Scope / النطاق |
|---|---|
| Financial Management | GL, AR/AP, bank, assets, leases, close, revenue recognition / المالية |
| Controlling | Cost/profit centers, allocations, product/project costing / الرقابة |
| Group Finance | Intercompany, ownership, consolidation, NCI, FX translation / مالية المجموعة |
| EPM & FP&A | Budget, forecast, scenario, planning / التخطيط |
| Treasury | Cash, liquidity, financing, payment status / الخزينة |
| Tax & Compliance | Effective-dated jurisdiction rules, filings, e-invoicing / الضرائب |
| Sales Management | Quote, order, delivery, invoice, returns, credit / المبيعات |
| CRM & CX | Leads, opportunities, contacts, service / العملاء |
| Procurement & SRM | Requisition, RFQ, supplier evaluation, PO, receipt, match / المشتريات |
| Inventory & WMS | Stock, bins, batches, serials, count, valuation / المخزون |
| TMS & Logistics | Shipments, fleet, freight / النقل |
| SCM & S&OP | Demand, supply, planning / سلسلة الإمداد |
| MRP & Manufacturing | BOM, routing, work order, WIP and variance / التصنيع |
| MES | Shop-floor execution and downtime / تنفيذ الإنتاج |
| QMS | Inspection, nonconformance, corrective action / الجودة |
| PLM | Product versions and engineering change / دورة المنتج |
| EAM & CMMS | Assets, maintenance, spare parts / الصيانة |
| FSM | Service requests, visits, schedules / الخدمة الميدانية |
| HCM | Employees, recruitment, lifecycle, training / الموارد البشرية |
| Payroll & WFM | Salary, attendance, shifts, local payroll, EOS / الرواتب |
| PPM & PSA | Projects, WBS, resources, billing, profitability / المشروعات |
| CLM & Billing | Contracts, obligations, renewals, billing / العقود |
| Commerce & POS | Stores, POS, online channels, settlement / التجارة |
| DMS & ECM | Documents, versions, retention / المستندات |
| GRC | Risk, controls, compliance, audit / الحوكمة |
| ITSM & ITAM | Service desk, IT assets / تقنية المعلومات |
| ESG | Sustainability data and evidence / الاستدامة |
| BI & Analytics | Semantic reports, KPIs, dashboards / التحليلات |
| BPM & RPA | Workflow, approvals, governed automation / العمليات |
| Enterprise AI | Assistants, agents, proposals, evaluation / الذكاء الاصطناعي |

### A2. 24 shared engines / المحركات المشتركة
Organization; Identity & Access; Entitlements; Master Data; Business Partner; Provisioning; Numbering; Document Lifecycle; Workflow; Business Rules; Approvals; Business Events; Account Determination; Posting; Tax; Currency; Cost & Valuation; Reconciliation; Consolidation; Reporting; Integration; Audit; Localization; AI Orchestration. Each engine owns contracts, policy, transaction boundaries, audit and tests; no implied separate microservices.

### A3. Industry packs / حزم الصناعات
| Pack | Specialized capability / التخصص |
|---|---|
| Retail/commerce | POS, stores, loyalty, stock, settlement |
| Manufacturing | BOM, MRP, MES, QMS, WIP, standard/actual costing |
| Construction | BOQ, certificates, retention, advances, subcontract, claims, EAC |
| Real estate | Property/unit, leases, occupancy, rent, maintenance |
| Education | SCH schools; UNI university; ACM academic management, independent entitlements |
| Healthcare administration | Billing, administrative claims, supplies; specialist clinical integration only |
| Hospitality | Reservation, room, stay, housekeeping, revenue; restaurant/POS subpack |
| Transport/distribution | Fleet, route/dispatch, delivery, freight costing |
| Agriculture | Farm, plot, crop cycle, inputs, harvest |
| Automotive | Vehicle, workshop, parts, warranty |
| Professional services | Engagement, billable time, fees, resource planning |
| Nonprofit/grants | Restricted funds, grants, donations, expenditure |
| Public sector | Appropriations, commitments, procurement, applicable reporting |
| Energy/utilities | Assets, meters, consumption, billing |

Each pack: versioned module manifest, dependency map, COA template, dimensions, numbering, transaction types, workflows, permissions, screens, reports, KPIs, migration/activation tests. Country packs independent: UAE, Saudi Arabia, Egypt first as candidate sequence; currencies, tax/e-invoice, payroll, banking, statutory reporting, fiscal calendars, privacy, language and effective dates. Verify local law before release. No automatic tax conclusions from industry or country selection alone. Education migration: map old entitlement to existing rights, preserve data, explicitly authorize independent SCH/UNI/ACM activation; no silent entitlement expansion or fee/grade conflation.

### A4. Setup profiles / مستويات الإعداد
Express = approved defaults with mandatory controls; Professional = branches, warehouses, dimensions, workflows; Enterprise = legal entities, jurisdictions, currencies, ledgers, consolidation, integrations. A single-company tenant uses same core and can expand. Group/single-company question is a logical first assessment, not compulsory new architecture. Draft/resume, preview/diff, validate, approve, idempotent provision, handoff to Implementation Center. Templates versioned; do not alter historical accounts/rules retroactively.

### A5. 20 customer stages and 15 cycles
Discover → Sandbox trial → Register/verify → Assess organization/industry → Design legal structure → Select subscriptions/packages → Provision templates → Implementation Center → Invite/assign users → Migrate data/opening balances → Connect systems → Train/simulate → UAT → Approve go-live → Operate → Monitor tasks/exceptions → Analyze/forecast → Close/consolidate → Expand → Support/renew/export.

Cycles: Lead-to-Cash; Source-to-Pay; Record-to-Report; Plan-to-Produce; Design-to-Release; Forecast-to-Fulfill; Hire-to-Retire; Acquire-to-Retire; Project-to-Profit; Contract-to-Renewal; Issue-to-Resolution; Budget-to-Control; Close-to-Consolidate; Admit-to-Graduate; Idea-to-Product. Each must prove source-line lineage, scope, approvals, exceptions/reversal, reconciliation and positive/negative UAT.

## B. الشاشات | Screens & specifications

Five experiences: public website, platform owner console, group console, company workspaces, self-service portals; same UI architecture. Screen specification: stable SCR ID, AR/EN labels, capability, role/scope, route, fields/types/defaults/validation, actions/states, permissions/SoD, data/API binding, accounting impact, lineage, search/export, error/loading/empty, accessibility/RTL, tests/RTM. Candidate IDs are not orders to create duplicate screens.

| Family / proposed logical screens | Fields / actions / outputs |
|---|---|
| PUB-001–015 | Home, product, solutions, industries, modules, country availability, pricing, demo, trial, sales contact, documentation, trust, legal, status, sign-in; publish accepted claims only |
| AUTH-001–010 / SUB-001–010 | Sign-in/register/verify/recover/MFA/invitation/scope/session/denied/security; trial, packages, subscription, billing, payment, history, renew, expiry, cancellation/export. Name/email/mobile/language/country/terms version; marketing consent separate |
| SET-001–025 | Welcome, assessment, industry, country, group, entity, org units, modules, GAAP, calendar, COA, dimensions, tax, types, mappings, banks, users, approvals, import, opening plan, integrations, review, preview, apply, handoff |
| IMP-001–016 | Plan/dashboard, config/security/COA/posting checks, migration, opening, integration, training, simulation, UAT, exceptions, go-live checklist, approval, hypercare; evidence not checkbox |
| OWN-001–018 | Tenants, plans, entitlements, billing, usage, packs, catalogue, templates, health/security/support/audit/release/AI/commercial analytics; separate control plane |
| GRP-001–013 / CMP-001–013 | Group structure/company activation/users/roles/COA mappings/consolidation/intercompany/reporting/policies/audit/subscription; company profile, branches, departments, BU, centers, warehouses, users, roles, approvals, numbering, module settings |
| GL-001–020 | Dashboard, COA, journals, entry, approval, posting, reversal, inquiry, TB, fiscal calendar, period control, opening, recurring, accrual, allocations, FX, close, statements, ledger config, exceptions |
| AR-001–012 / AP-001–012 | Partner, invoices, notes, receipt/payment, allocation, aging, statement, collection/credit/bank-change controls, reconciliation, confirmations |
| BNK-001–012 / TRS-001–004 | Accounts, imports, reconciliation, unmatched, transfers, petty cash, cash receipt/payment, position, forecast, cheques, confirmation; loans, investments, liquidity, risk |
| FA-001–008 / LSE-001–003 | Register, acquisition, depreciation setup/run, transfer, impairment, disposal, recon; lease register/schedule/change |
| BUD-001–005 / EPM / CON-001–010 | Budget version/entry/approval/control/actual; planning; ownership, mapping, packages, translation, intercompany, elimination, NCI, run, statements, audit |
| PUR-001–013 / SAL-001–011 / CRM-001–003 | Requisition, RFQ, bids, comparison, PO, receipt/service acceptance, 3-way match, return, supplier eval/contracts/commitments; quote/order/reserve/deliver/invoice/return/pricing/discount/contract/commission; leads/opportunities/activities |
| INV-001–017 | Item/category, receive/issue/transfer/reserve/adjust/count/batch/serial/valuation/landed/reorder/bin/pick/recon/dashboard |
| MFG-001–012 / QMS / PLM / SCM / TMS | BOM, routing, work centers, MRP, schedule, order, consume, completion, WIP/cost/variance; inspection and CAPA; engineering changes; forecasts/supply/S&OP; shipment/tracking |
| HR-001–014 / PAY-001–009 | Employees, contracts, positions, recruit/candidate/offer/onboard, attendance/shifts/leave/performance/training/movement; salary structure, input, run, review, post, file, payslip, EOS, recon |
| PRJ-001–012 / CLM / EAM / FSM / FAC | WBS, budget, schedule, resources, time, procurement, cost, progress, billing, profitability; obligations/variations/renewal; equipment/plan/orders/history/spares; requests/visits; facilities |
| CST-001–015 | Tender, BOQ, estimate, budget, measurement, certificate, retention, advance recovery, subcontract, claims, variations, cashflow, WIP/revenue, closeout; engineering progress != revenue |
| SCH-001–016 | Admissions, student, guardian, enrollment, classes, attendance, affairs, fee plan, accounts, transport, library, canteen, transfer, rollover, parent portal |
| UNI-001–019 | Faculties, programs, courses, admission, registration, prerequisites, advising, degree audit/GPA, scholarships, faculty load, research/postgrad, career, graduation/transcript, alumni, accreditation |
| ACM-001–020 | Calendar/curriculum/plan/teacher/timetable/lesson/substitute/assignment/exam/question bank/mark/gradebook/moderation/approval/publication/appeal/outcome/LMS/teacher portal |
| DMS / BPM / GRC / AUD / ITSM / ITAM / ESG | Document center/version/retention; workflow designer/monitor/inbox/task/rules; risks/controls/compliance; audit plan/engagement/findings; service desk, IT assets, ESG |
| BI / INT / AI / SEC | Analytics, report/dashboard designer; integration hub, mappings, jobs; AI control center/assistants/providers/models/agents/tools/policies/approvals/eval/cost/audit; identity/roles/scope/SoD/sessions/privacy/incidents |
| Portals | Employee, manager, customer, supplier, student, guardian, teacher, contractor, time-limited external auditor |

**Detailed screen exemplar GL-004 / Journal entry:** header company, branch, ledger, fiscal period/date, currency/rate, source, description, document number, version; lines account, dimensions, debit/credit exact decimal, partner/source line, memo; attachments/history/approval. Draft → Submitted → Approved → Posted → Reversed; rejection returns to permitted draft/revision. Validate leaf account, open period, balanced lines, scope, tax/currency, SoD and source uniqueness. No direct status PATCH or posted deletion. API crosswalk `bmk_create_journal`, transition/reversal functions; verify live contract. Outputs journal, audit, TB and reports. Negative tests for foreign company, same-actor approval, closed period, imbalance and duplicate request.

**Central settings / الإعدادات:** organization, finance, tax, master data, numbering, document types, account determination, workflows, approvals, inventory, commercial, payroll, reporting, integrations, AI, security, appearance. Account determination rule: scope, module/event, conditions, account role, debit/credit, dimensions, priority, currency, effective date/version/status. Preview, validate, independent approval; immutable historical rule references. Governed Screen Designer supports approved components, custom fields, validation, role visibility, workflow, bilingual labels, versions and rollback; no arbitrary code or removal of mandatory controls.

## C. التقارير والتحليلات | Reporting & analytics

Canonical data → governed semantic layer → universal reporting engine → reports/dashboards/exports/AI insights. Native PostgreSQL read models first; warehouse/replicas only measured need. Report standard RPT ID, AR/EN name, purpose/owner, source/grain, measures and formulas, scope/ledger/currency/period/as-of, filters, groupings, comparisons, drill, security, refresh, quality, export, print, version, tests/RTM.

| Catalogue | Reports / التقارير |
|---|---|
| GL | COA, TB, dimensional/multi-period TB, ledger/account inquiry, journal/source/reversal/opening, BS, P&L, OCI, direct/indirect cash flow, equity, notes, multi-ledger, FX, accrual, close, comparatives |
| AR/AP | Statements, aging as-of, balances, due/unpaid, receipts/payments, allocations, advances, credit/overdue, cash forecast, credit/debit notes, ECL policy, subledger recon, confirmations, bank changes |
| Treasury/Bank | Position, account balance, statement/reconciliation/unmatched, cheques, transfers, cash forecasts, liquidity, loans, investments, FX exposure, confirmations |
| Assets/Lease/Tax | Register, movement, depreciation, NBV, impairment, CWIP, recon; ROU, lease schedules; tax detail, return, recovery, withholding, deferred, e-invoice, statutory by country |
| Budget/EPM | Actual vs budget, commitments, availability, dimension/capex, rolling forecast, scenarios, allocation, break-even, sensitivity |
| Consolidation | Entity/combined/consolidated TB and statements, packages, mapping, FX/CTA, intercompany match/elimination, ownership/NCI, related parties, audit |
| Operations | Procurement spend/lead time/match/commitments; sales pipeline/returns/margin; stock movements/aging/valuation/count/reorder; production/WIP/variance/quality; HR/payroll; projects/cost/EAC; assets/maintenance |
| Industry | 14 sector-specific catalogues; education fees, enrollment, outcomes and attendance; construction progress/retention/claims/EAC separate from revenue/cash; real estate occupancy; hotel performance; fleet, energy, nonprofit fund controls |
| Audit | Control changes, SoD, access, duplicate flags, source lineage, exceptions, recon, post-close, exports, AI logs; PBC requests, confirmations, evidence, findings, adjustments, temporary read-only auditor |

Financial Statement Designer: approved account mappings, versioned rows/formulas/signs/currency/notes/columns, detect unmapped and duplicate mappings; reconciliation to GL. Combined reports != consolidated reports; apply ownership, FX, elimination and NCI under approved accounting basis. External Audit Workspace does not claim an independent confirmation merely because a letter was generated.

KPI registry: ID, owner, numerator/denominator/formula, grain, dimensions, period, unit, direction, aggregation, targets/thresholds, source/freshness, drill, exceptions, version. Examples: gross margin=(revenue–COGS)/revenue; DSO=average AR/net credit sales×days; DPO=average AP/net credit purchases×days; DIO=average inventory/COGS×days; CCC=DSO+DIO–DPO; inventory turns=COGS/average stock; OTIF, OEE, scrap, employee turnover, project CPI/SPI/EAC, MTTR/MTBF, school attendance, progression, same-cohort fee collection. Zero denominator = N/A; ratios aggregate underlying components, not average percentages. Distinguish actual/forecast, cause/hypothesis, favorable/arithmetic variance.

Role dashboards: owner, group CEO/CFO, company management, controller, accountant, treasury, procurement, sales, inventory, production, HR, projects, education, auditors, IT and employee. Designer supports governed data sources, dimensions, formulas/safe DSL, grouping/pivot, chart, conditional format, drill, saved views, preview/version/approval; no free SQL. Filters include scope, ledger, date/as-of, fiscal calendar, currency, dimensions, partner/account/item, status, scenario and custom fields. Export XLSX/PDF/CSV/JSON, statutory XML/XBRL only when applicable, Arabic RTL, numeric cell types, report version and parameters, formula-injection protection. Scheduling: verify authorization at generation and delivery, secure links, retry/dedupe, retention. Alerts: owner, severity, escalation, resolution. No unauthorized action from alert. Performance targets provisional P95 2s KPI/3s dashboard/5s standard/15s complex after workload definition; async big exports. Acceptance: source/formula accuracy, GL reconciliations, scope/field/export/drill parity, i18n, UAT, evidence.

## D. الذكاء الاصطناعي | Enterprise AI

**AI-native, not AI-controlled accounting.** AI assists; deterministic engines execute; authorized humans remain accountable. ERP continues manually if every AI provider fails. AI Gateway → scope/classification → orchestrator → policy/model router → retrieval and registered tools → output validator → human approval where required → business API → audit/evaluation/cost. No arbitrary SQL, direct GL posting, payment, permissions or salary change by AI; no raw credentials in model context. BADP development agents have no automatic customer-data access.

| Component | Mandatory specification / المواصفة |
|---|---|
| Provider registry | Endpoint, supported models/modalities, security, residency, retention, terms, quotas, cost, health, tenant eligibility |
| Model registry | Version, license, capability, Arabic/English quality, structured output, tool use, measured accuracy/latency/cost, approval |
| Vault | Multiple approved keys per provider, masked display, test/rotate/revoke, tenant BYOK and platform keys, no bypass of quota/terms |
| Router | Eligibility and privacy first, quality threshold, capability, budget/quota, measured latency/cost; bounded retries/circuit breaker and approved fallback |
| Cost ledger | Per tenant/user/agent/task budget, hard cap, token/tool/hosting cost, alerts and forecast; no unlimited cost commitment |
| Agent registry | Identity, role, tool allowlist, scope, autonomy, policy, version, evaluation, kill switch |
| RAG | Tenant/record ACL, current approved source version, effective dates, citations, deletion propagation, prompt injection defenses; no common model training on customer data by default |
| Tool registry | Typed input/output, permission, read/draft/controlled write, risk, idempotency, error and audit; no unrestricted DB access |
| Human approval | Bound to exact payload/version and scope; changed payload invalidates approval; high-stakes HR/education/financial decisions reviewed |
| Evaluation | Per AUC, model/prompt/tool revision; Arabic/English, extraction accuracy, grounding, financial reference results, prompt injection, cross-tenant denial, budget, failure/retry, latency and cost |
| Audit | Request, actor/scope, provider/model/prompt version, references, tool calls, approval, result, cost and errors; redact secrets and unnecessary personal data; no need for private chain of thought |

Candidate adapters: OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter, Groq, Cloudflare Workers AI, Mistral, xAI, Azure OpenAI, Bedrock, Vertex, Hugging Face, Ollama, vLLM and custom provider. These are integration candidates, not active subscriptions. Open-weight families Llama, Qwen, DeepSeek, Mistral/Mixtral, Gemma, Phi and specialist embedding/reranking/OCR models require version-specific license, security and cost checks. Local inference is not costless. No unauthorized Lovable AI calls or new paid subscriptions; reconcile provider-managed gateway constraints before activating alternate routes.

Autonomy levels: L0 disabled; L1 read/explain; L2 recommend; L3 draft; L4 explicitly allowed low-risk actions (e.g. create internal task); L5 unrestricted prohibited. L4 does not permit sensitive financial execution, payroll, access change, academic result publication, deletion or override.

| AUC candidate / use case | Inputs → outputs | Authorization and validation |
|---|---|---|
| AUC-FIN-JOURNAL / AI Accountant | Invoice, COA, policy → draft lines and evidence | Decimal, scope, tax, source, balance; independent Maker/Checker/Poster |
| AUC-AP-OCR / AP Assistant | Invoice, PO, receipt → extracted fields, discrepancy | Human review per risk; no automatic final acceptance |
| AUC-BNK-MATCH | Statement + ledger → proposed matches | Authorized bank scope; approved recon, no duplicate clearing |
| AUC-CFO-ANALYSIS | Governed KPI/GL → liquidity, variance, forecast | Source links; uncertainty, independent calculations |
| AUC-AUD-EXCEPTION | Journals, controls, evidence → flags, samples, findings | Read only; no unsupported fraud conclusion or evidence alteration |
| AUC-AR-COLLECT | Open items → priorities and draft reminders | Approved communication policy, authorized recipients |
| AUC-TAX-CLASSIFY | Transaction + effective local rules → suggestion | Qualified tax review where applicable; no invented rate |
| AUC-OPS-PUR/SAL | Bids/prices/customer history → compare/draft | Procurement approval, pricing and credit rules |
| AUC-OPS-INV/MFG | Stock/demand/capacity → reorder/production plan | Authorized planner approval; no direct purchase/stock posting |
| AUC-HR/PAY | HR inputs/payroll totals → anomalies and summaries | Restricted data; no autonomous hiring, dismissal or salary decision |
| AUC-PRJ/CLM | WBS/cost/contract → EAC, obligation and risk summary | Documented assumptions, legal/PM review |
| AUC-EDU | Academic timetable/authorized results → suggestions | Guardian/student ACL; no autonomous grade/admission/progression |
| AUC-SET/MDM | Assessment/templates/import → setup or mapping proposals | Validate/approve provisioning; do not widen entitlements |
| AUC-BI/KNOW | Semantic queries and approved policies → answers | Reproduce source figures; cite sources or abstain |
| AUC-IND | Industry-specific allowed records → specialized analyses | Same engines and permissions; regulated integration-first |

AUC standard: ID, purpose, module/SCR, roles, input/output schema, authorized sources, permitted/prohibited tools, model requirements, data classification, autonomy, approval, validation, cost, failure, evaluation dataset, acceptance and RTM. Multi-agent execution only when needed; shared budget, max steps/time, scoped handoffs, cancellation and independently validated outputs. Test zero unauthorized postings/payments, secret disclosure or cross-tenant leaks in defined adversarial suites; this is test evidence, not a guarantee of invulnerability. Register → evaluate → security/cost approval → pilot → production approval → suspend/deprecate. Never invent confidence percentages; calibrate if displayed.

## E. نموذج البيانات | Database architecture

Lovable-managed PostgreSQL, canonical `bmk`, public RPC boundary, private/internal helpers and managed auth/storage where applicable. One shared DB/schema with scoped rows and constraints; isolated deployment only when justified. Current generated `drizzle/schema.ts` is not a schema inventory; reconcile repo SQL, live catalog, registry and active RPCs. No production DDL without owner-approved managed path. Preserve generated files and applied migrations. Drizzle/Supabase folders do not imply two live databases.

| Domain | Candidate tables/entities / الكيانات المقترحة (reuse existing first) |
|---|---|
| Organization/IAM | tenants, business_groups, companies, branches, business_units, departments, cost_centers, profit_centers, company_ownership, ownership_history, users, user_identities, tenant_memberships, roles, permissions, role_permissions, role_assignments, scope assignments, sod_rules |
| SaaS/config | subscriptions, subscription_plans/events, modules, entitlements, company_module_activations, setup_drafts, provisioning_runs/steps, implementation_plans/tasks/evidence, company/module_settings, configuration_versions |
| Master data | business_partners, partner_roles, customers, suppliers, contacts, addresses, bank_account_versions, items, item_categories, units_of_measure, uom_conversions, currencies, exchange_rates/types, tax_codes/rates/registrations, payment_terms, number_sequences, document_types, dimension_values, custom_fields |
| GL | chart_of_accounts, ledgers, fiscal_years/periods, period_locks, journal_entries, journal_lines, opening_balance_batches/lines, posting_requests/events, posting_rules/versions, account_determination_rules, journal_line_dimensions, recurring_templates/runs, allocation_rules/runs, fx_revaluation_runs/lines |
| AR/AP/bank | ar_invoices/lines, ar_receipts/allocations, ap_invoices/lines, ap_payments/allocations, open_items/clearing_documents, bank_accounts/statements/statement_lines, reconciliation_runs/matches, cash_accounts/transactions, petty_cash_sessions, loans/schedules, investments |
| Finance advanced | fixed_assets/categories/books, depreciation_runs/schedules, transfers/disposals/impairments, lease_contracts/schedules/modifications, budgets/versions/lines/commitments, forecasts, group_accounts/mappings, consolidation_runs/packages/entries, intercompany_transactions/matches, elimination_rules/journals, NCI snapshots, performance_obligations/revenue_schedules |
| P2P/O2C | purchase_requisitions/lines, RFQs/quotations, purchase_orders/lines, goods_receipts/lines, service_acceptances, invoice_matches, purchase_returns, leads/opportunities/activities, sales_quotations/orders/lines, deliveries, returns, price_lists, discount_rules, commissions, POS sessions/orders/payments, loyalty, sales_channels |
| Inventory/SCM | warehouses/locations/bins, stock_movements/lines, item_stock, reservations, transfers/lines, valuation_layers/cost_events, batches/serials, counts/adjustments, landed_cost_allocations, demand_forecasts/supply_plans, shipments/carriers/trips |
| Manufacturing | BOM/versions/lines, routings/operations, work_centers/capacity, mrp_runs/requirements/planned_orders, production_orders/operations, consumptions/receipts, production_costs/WIP/variances, machine_events, quality_inspections/results/incidents, corrective_actions, engineering_change_orders |
| HCM/payroll | employees/profiles/contracts/assignments, positions/grades, recruitment/candidates/applications/offers, attendance/shifts, leave_types/balances/requests, salary_versions/components, payroll_runs/payslips/lines/payment_batches, EOS/settlements, benefits, goals/reviews/training |
| Projects/assets/services | projects/tasks/milestones/WBS/dependencies, budgets/resources/allocations/timesheets/expenses, cost_events, billing schedules/events, contracts/versions/obligations/variations/renewals, equipment, maintenance_plans/orders/tasks, service_requests/visits, facilities/spaces |
| Education | academic_years/terms, students/guardians/student_guardians, admissions/enrollments, grade_levels/sections, attendance, transfers, programs/courses/registrations, degree requirements/audits, scholarships, research/theses/graduation/alumni, curricula/study_plans/timetables, examinations/assessment_results/gradebook, result_approvals/appeals/promotion_runs, fee_plans/assessments linked to AR, LMS integrations |
| Industry extensions | BOQ/progress/certificates/retentions/claims, properties/units/tenancies, reservations/rooms/stays, farm/plots/crop_cycles, vehicles/workshop/warranty, restricted funds/grants, appropriations/commitments, meters/readings, administrative claims; reuse shared core |
| Shared services | workflows/versions/instances/steps, approval_requests/actions/delegations, documents/versions/attachments/links, business_events/outbox, audit/security events, notifications/tasks, report_definitions/versions/snapshots, KPI definitions/versions, dashboards/widgets/semantic_models, integrations/webhooks/jobs, AI providers/models/credential_refs/agents/tools/use_cases/policies/jobs/evals/usage/cost, knowledge documents/chunks, country/industry pack versions |

**Relationships and invariants:** tenant 1:N groups, group 1:N companies, company 1:N branches/ledgers/dimensions; user N:M memberships/roles/scopes; company N:M enabled modules with subscription intersection; group ownership graph separate from administrative hierarchy. Header 1:N lines; partner 1:N customer/supplier roles; invoices N:M settlements via allocations; source lines N:M subsequent documents with quantities/amounts; accounts hierarchical, five levels minimum as required, leaf only; journals and lines scoped by tenant/company/ledger; group reporting separate from legal books. Use UUID where existing convention, scoped FK/unique constraints, NOT NULL/CHECK, transaction/state guards, effective dating, concurrency version and idempotency keys. No cross-company references except explicitly authorized group operations with both sides scoped. Avoid universal free-form JSONB for financial records.

**Accounting kernel:** source document → business event → account determination/tax/currency/valuation → posting request → independent Maker/Checker/Poster → atomic posting → GL/subledger/audit → reports. Double entry, at least two valid single-sided lines, exact numeric, active leaf accounts, open period, immutable posted data, linked approved reversal, no parallel writers; balance and source idempotency in transaction; prevent concurrent period close/posting conflicts. Opening balance prior-year process: staged imports, open items, reconcile, approved prior close, carry BS and retained earnings, no duplication. Functional, transaction, group/presentation currencies separate; preserve effective FX/rate/type, realized/unrealized, translation, currency rounding. Proposed numeric(24,8) amounts/quantity, numeric(24,12) FX subject to impact review; existing numeric(20,6) observed, do not mass alter. Derived balances/read models rebuildable from posted journals.

**Audit/history:** append-only for business users, event ID, scope, actor, record, action, timestamp, request/correlation, approved version, redacted before/after, reason/result. Effective-dated rules, ownership, tax, payroll, templates, report/AI versions. Bitemporal only when needed; no deletion of posted history. Retention per jurisdiction and legal hold. Archive master records referenced by transactions; governed tenant export/offboarding.

**Migration/reliability:** inventory live catalog and migration hashes → reconcile → design additive managed change → isolated PG replay and backward compatibility → backup evidence → explicit owner approval → managed application → read-back → smoke/reconciliation/UAT → registry. Expand–Migrate–Switch–Verify–Contract; destructive cleanup separately authorized. Indexes by measured queries (scoped composites, FK/unique, partial, BRIN/GIN/vector where justified); pagination, pooling, read models, bounded jobs; partitioning/replicas only measured need. Backup covers DB and files, encryption, isolated restore, measured RPO/RTO and recovery runbook. Proposed targets Standard 24h/8h, Professional 1h/4h, Enterprise 15m/1h are not confirmed SLA; validate service/cost. DoD: scoped constraints, RLS/RPC/SoD, precision, concurrency, rollback, audit, replay, restore, live read-back and RTM evidence.

## F. واجهات البرمجة والتكامل | APIs & interoperability

Preserve typed internal `public.bmk_*` RPC; external versioned REST gateway over same services; no duplicate business logic. Existing `src/lib/bmk/rpc.ts` and `contract.ts` are starting points (159 contract entries observed at prior baseline, not proof of live endpoints). Reconcile direct `bmk` reads, separate Supabase-client comments, worker path and actual active environment. No external SQL or direct financial writes. GraphQL/microservices optional only with evidence.

| API family (candidate /api/v1) | Resources/actions |
|---|---|
| Identity/platform | me, scopes, permissions, tenants/groups/companies/branches, invitations, entitlements, subscriptions, provisioning plan/approve |
| Finance | accounts, ledgers, fiscal-periods, journals/create/submit/approve/reject/post/reversals, open-items, reconciliations, trial-balance, statements |
| Commercial | business-partners, ar/invoices/receipts, ap/invoices/payments/submit, purchase-requisitions/orders/approve, goods-receipts, invoice-matches, quotations/orders/deliveries/returns, statements |
| Operations | items/warehouses/stock-balances/movements/transfers/reservations/valuation, BOM, MRP runs, production orders/receipts, quality inspections, shipments |
| HCM/projects/assets | employees/contracts/attendance/leave/payroll-runs/payslips, projects/timesheets/costs, contracts, assets/depreciation, maintenance, budgets, consolidation |
| Industry/education | students/admissions/enrollments/attendance/timetables/assessments/results/fees/courses, BOQ/certificates, properties/tenancies, reservations/trips/crop-cycles/grants/meter-readings |
| Shared | reports/report-runs/KPIs/dashboards, imports/exports, integrations/jobs/webhook-subscriptions, AI jobs/proposals/evals/usage, audit-events |

Contract API ID, method/version, scope/permission/entitlement, request and response schema, validation, business rules, states, transaction, idempotency, side effects/GL impact, events, errors, pagination, audit, version/deprecation, tests/RTM. UTF-8, exact decimal strings and large integer strings, ISO dates and timezone-aware timestamps, explicit null, cursor pagination, allowlisted filters/sorts, version/ETag and correlation ID. Authenticated caller scope determined server-side, not trusted from supplied company ID. Standardized safe errors: 401/403/404/409/422/429/503 as applicable; no SQL/secret leak. Idempotency key bound to caller, tenant, operation and payload; changed payload conflict, repeated matching request returns original authorized result; check outcome before retrying money movement.

**Events:** transactional outbox alongside committed business operation; at-least-once delivery and idempotent consumers. Event ID/type/version/time/scope/resource/correlation. Examples tenant.provisioned, purchase_order.approved, goods_receipt.accepted, delivery.completed, invoice.issued, payment.approved vs payment.settled, journal.posted/reversed, period.closed, payroll.approved, student.enrolled, academic_results.published, report.generated, ai.proposal.created. Webhook HTTPS, signing/timestamp/replay protection, rotation, minimized payload, SSRF protection, retry/backoff, delivery log/DLQ, controlled replay. Integration Hub: registry, connections, Vault, mapping/transformation, staging, validation, jobs, exceptions, reconciliation and usage audit.

| Integration domain | Candidate scope |
|---|---|
| Banking/payments | Statement import, feeds, files, payment API/status, gateway, confirmations, open banking by jurisdiction; internal approval != bank settlement; subscription billing separate |
| Country | UAE/Saudi/Egypt first candidates; e-invoice, tax, payroll and statutory services per official effective requirements |
| Commerce/CRM | Shopify, WooCommerce, Adobe Commerce, Amazon seller, Salesforce, HubSpot, Dynamics, Odoo/ERPNext migration |
| Education | Moodle, Canvas, Teams; OneRoster, LTI, QTI, CASE, Edu-API, Open Badges, CLR, Ed-Fi as applicable |
| Productivity/BI | Microsoft 365, Google Workspace, Power BI, Tableau, Superset, email/SMS/approved WhatsApp, e-sign, secure storage |
| Standards | OpenAPI, JSON Schema, OAuth/OIDC, SAML/SCIM when needed, ISO 8601/4217/3166/20022, XBRL/iXBRL, UBL, Peppol, EDI/EDIFACT, CloudEvents, BPMN, GS1; verify current version/licensing/eligibility |

Import: source → isolated staging → mapping/dedup/validation → preview/dry run → approval → batches/checkpoints → reconciliation/error report; opening balances obey financial controls. Credentials per app/service identity, scoped companies/operations, expiry/revoke/rotate, secrets in Vault. Async jobs queued/running/waiting approval/retry/completed/failed/cancelled/DLQ/reconciled; Completed != reconciled. Rate limits, request sizes, scoped auth, error redaction, monitoring P50/P95/P99, queue age, delivery, cost, drift and exceptions. Developer portal/sandbox, examples, SDKs TypeScript/Python first if demand, compatibility tests, documented version migration. No claim of working connectors until acceptance.

## G. الأمن والحوكمة | Security, privacy & enterprise governance

Security by design, privacy by design, zero trust, defense in depth and default deny. Verify identity/session, membership, subscription, entitlement, company/branch/record/field scope, RBAC/ABAC, SoD, workflow state and business validation on every relevant action. Client filtering never replaces server authorization. Platform admin does not automatically see customer data. Global references, platform metadata, tenant, group, company, branch, personal and restricted data have explicit owners. RLS and scoped FK/GRANTs, restricted `SECURITY DEFINER` search_path and EXECUTE, safe storage/cache/export/RAG scopes; test cross-tenant and cross-company reads, writes, links, downloads, search and reports. 

| Control domain | Requirement |
|---|---|
| IAM | Unique identity, verify/invite/recover, MFA for sensitive/admin roles, session/device management, step-up, revocation, service accounts, time-limited emergency access, SSO/SCIM/passkeys as appropriate |
| RBAC/ABAC | Platform, group, company, finance, treasury, operational, HCM, education, auditor, portal, integration and AI roles; action, record, field, amount, state, time and delegation scopes |
| SoD | Static and dynamic conflicts, distinct human actors for Maker/Checker/Poster; bank changes, payment, payroll, grading, role/config changes independently approved; no self-approval via multiple roles |
| Approval | Versioned policy, threshold, sequence/quorum, delegation/expiry, escalation, reason, payload binding; material change requires reapproval |
| Financial | Single governed posting path, immutable posted data, authorized reversal, period lock/reopen, opening balance controls, subledger reconciliation; P0 for bypass |
| App/API | TLS, XSS/CSRF/SSRF/injection defenses, input/output validation, mass assignment protection, rate/size limits, dependency and secret scan, CSP rollout tested |
| Encryption | Managed storage/backup encryption, secret Vault, key rotation/revocation, field masking; BYOK subject to platform support |
| Privacy | Classification, purpose/minimization, lawful basis, notice, retention, legal hold, subject requests, residency/transfers, subprocessors, DPIA where applicable, children data protection, incident notification per law |
| GRC | Policy/risk/control registers, independent audit, evidence, exceptions, third-party risk, continuous control monitoring; Three Lines Model |
| Incidents | Detect/classify/contain/preserve evidence/remediate/recover/notify as required; P0 isolation or unauthorized posting; do not infer containment from a merge |
| Secure SDLC | Threat model, independent review, SAST/SCA/secret scan, authorized DAST/pen test, isolated DB/UAT, exact-head checks, deployment read-back |
| Environments | Dev/CI/testing/staging/sandbox separated from production and secrets; sanitized data; isolated restore; shared responsibility documented |

Role matrix example: Maker creates/submits own draft; Checker independently approves/rejects; Poster posts approved journal; Auditor reads evidence only. Posted journal cannot be edited/deleted by any role; reversal is a new governed transaction. Small company lacking independent actors must use genuinely independent authorized approvers, not waive financial controls. Security targets OWASP ASVS L2 with enhanced sensitive controls, OWASP API guidance, NIST CSF; ISO 27001/27701/22301, SOC 2, COSO, COBIT and PCI DSS only as applicable references, not certified status. Legal country/ownership and actual applicability unresolved. Release gate: no open P0 or unresolved release-blocking P1; verify MFA, actual grants/RLS/RPCs, sensitive data flows, audit, restore, penetration assessment, privacy and RTM. Security metrics MFA coverage, tested RLS coverage, SoD conflicts, critical vulnerabilities, access review completion, detect/contain/recover times, restore success; coverage alone is not correctness.

## H. تجربة المستخدم | UX, RTL, localization & accessibility

Preserve Brand and shared Design System. Role launchpad, global header/scope, sidebar, tabs, breadcrumbs, favorites/recent, search, task inbox, notifications, AI panel, help and settings. Company switch cancels stale requests and clears/revalidates tabs/data. No fake production success or placeholder data. Public site, console and workspaces use same semantic tokens; financial workflows prioritize keyboard efficiency and dense, legible data. Existing 47 UI component files, i18n and shell verified in prior review; full visual acceptance not proven.

**24 stable theme IDs:** bmk, onyx, sapphire, emerald, platinum, amethyst, navy, sand, nordic, crimson, titanium, forest, cobalt, amber, graphite, steel, burgundy, bronze, sunset, carbon, pearl, clean-slate, midnight-executive, warm-redwood. `clean-slate` default; `bmk-appearance` key; preserve saved valid choice before/after sign-in, reload and scope/language change; shared ThemePicker, no forced reset or business logic dependent on theme. Test all presets, Arabic/English and devices.

| UX domain | Specification |
|---|---|
| Tokens/components | Semantic surface/text/primary/status/focus, typography/spacing/radius/elevation/motion/breakpoints/density; reusable button, form, table/grid/tree, dialog/drawer, skeleton, chart, scope selector, journal editor, approval/AI evidence panel |
| Devices | Desktop full workspace; tablet collapsible panels; mobile task-focused drawer/cards and guided forms; test widths 320, 480, 768, 1024, 1440, 1920 CSS px; no uncontrolled offline posting |
| Localization | Central keys/namespaces, glossary, plural/message formatting, errors, fallback/coverage validation; bilingual entity names and reports, approved legal terminology; no hard-coded local labels |
| RTL/LTR | Dynamic document lang/dir, logical CSS, mirror directional controls only, bdi/LTR codes/email/URLs, mixed text, preserve draft/scope on language switch; PDF shaping/fonts |
| Formatting | Independent language/locale/timezone/calendar/numbering/currency, exact decimal parsing/storage, display precision, negative amounts, zero vs null; calendar display does not change fiscal date; currency format != FX conversion |
| Accessibility | WCAG 2.2 AA target: 4.5:1 normal text, 3:1 large text and applicable nontext, keyboard/focus, labels/errors/status, reflow 320px, 200% text, 24px minimum target with exceptions; internal 44px primary controls, reduced motion, screen reader tests |
| Screen states | Loading, empty/no results, ready, draft, saving/saved, validation, denied, expired/disabled/session, conflict, stale/partial, network/offline, maintenance and safe unexpected error |
| Search | Authorized bilingual screens, reports, records, documents, accounts, partners, items, projects, tasks and knowledge; exact codes and Arabic normalization; suggestions do not leak foreign records |
| Data grid/forms | Sort/filter/pagination, saved views, resize/pin/group/totals, virtualize when justified, keyboard/drill/export, scoped bulk action; draft/unsaved warning, field/server validation, approval/accounting preview |
| Personalization | Appearance, language, density, favorites, dashboard, saved filters, shortcuts, notifications; no sensitive financial cache in localStorage |
| Performance | LCP <=2.5s, INP <=200ms, CLS <=0.1 at p75 target; responsive skeleton, code splitting, scoped cache, cancellation, async reports; no optimistic posting success |

UX acceptance includes role-based UAT, all themes, filled forms on phone/tablet/desktop, RTL/LTR, central translation coverage, keyboard and screen reader/manual audit, actual performance, browser regression, source/scope integrity. Proposed tools Playwright/axe-core/Lighthouse/NVDA/VoiceOver/TalkBack subject to verification. No WCAG certification claimed.

## I. الصور والوسائط | Media & brand governance

BMK Nexus Cloud ERP, Teal & Gold signature and Clean Slate default; existing globe and brand wordmark as live HTML, not embedded UI text. Keep logo variants, favicon, icon and social preview aligned with approved identity. No decorative burden on financial workspaces. Existing asset references: bmk-brand-globe.png 176442 B, bmk-globe.png 232792 B, nexus-earth-clean.png 280610 B, nexus-office-clean.webp 12082 B, nexus-skyline-clean.webp 14942 B; favicon.ico 20373 B. Sizes from metadata only, no original image inspection or license proof. Verify content, use, dimensions, rights, duplication and delivery before replacing.

| Asset class | Target format/size (provisional) |
|---|---|
| Logo/icon | SVG <=30KB logo, <=5KB icon; 16/20/24px functional, 24–32px modules |
| Hero | 1920x1080 desktop <=250KB; tablet 1024x768 <=150KB; mobile 720x960 <=120KB; AVIF/WebP |
| Industry thumbnail/illustration | 480x320 <=40KB / 640x480 <=100KB |
| Empty state/globe | SVG 320x240 <=30KB / WebP/PNG <=200KB if quality permits |
| Screenshot/social | 1440x900 <=300KB / 1200x630 <=300KB |
| App/avatars/items | PNG 192/512px, WebP 256x256 avatar, 800x800 product |
| Training | MP4/WebM, captions/WebVTT and transcript; WOFF2 fonts where licensed |

Public website: hero/product screenshots, industries, solutions, demo and trust; sign-in existing scenery; setup diagrams; launchpad icons; reports real charts; documentation version-bound screenshots; training only stable accepted flows. Each of 14 industry families: hero/thumbnail, process diagram, solution illustration, 3–5 verified screenshots when available, optional video. Icon Registry covers 30 families. Media budget per page targets sign-in 350KB, registration 150KB, marketing 600KB, industry 500KB, launchpad 100KB, workspaces 50KB public media, excluding requested attachments; measure and revise. Responsive image sources, explicit dimensions, lazy noncritical images, priority only for actual LCP, caching/versioning and font optimization.

Asset registry ID/category/source/owner/license/attribution/hash/version/mime/size/dimensions/AR+EN alt/usage/approval/retention/AI origin; public assets separate from private tenant documents. Original financial/audit evidence immutable, previews separate. Authorized storage references and expiring URLs, MIME/content checks, quarantine/scanning, size limits, sanitized SVG, strip unnecessary EXIF from previews, access and download audit. Decorative alt empty; meaningful/functional alt, chart table/summary and diagram text; captions, keyboard access and reduced motion. No third-party rights assumed; asset-specific license checks and AI generation provenance; no fake customer screenshots, certificates or evidence. Lifecycle request → reuse review → acquire/create → rights/security/optimization/accessibility/brand review → approve/publish → monitor/version/archive. Owner approves material brand changes; no additional costs without approval.

## J. خارطة التنفيذ | Delivery roadmap and acceptance

**Evidence baseline (2026-12-17):** 106 provisional RTM rows: 104 ERP + 2 separate BADP. 51 candidate R1, 53 expansion, 24 P0. Code partial 61, unknown 42, catalogue 3; tests verified 29, reported 5, unknown 72; live partial 52, unknown 50, absent 3, N/A 1. 0 accepted, 0 PKG-001 mapped. These are register statuses, not independently measured labor completion. Four exact-main GitHub checks successful (`verify`, `static-and-migrations`, `db-reproducibility`, secret scan). [Checks](https://github.com/bmkamel/bmk-smart-erp/commit/1e6763e4ab20b70f0c56e69804ddea40decc06ad/checks). 66 repo migration entries observed, 62 live reported through 0061, 0062–0065 code-only per dated AI_STATE; bank_statement_lines exposure reported still open live. No new live query, DDL, deployment or tests in this review.

| Stage | Release | Scope and exit gate |
|---|---|---|
| S0 | R0 | Security, tenancy, CI, DB/ACL parity, backup restore; P0 safety verified |
| S1 | R1 | Registration/trial, setup/provisioning, implementation center, users/masters; fresh tenant ready |
| S2 | R1 | R2R, five-level COA, posting, opening balances, close, statements; reconcile |
| S3 | R1 | AR/AP, cash/bank, FX and applicable tax; subledger and GL match |
| S4 | R2 | P2P/O2C, contracts, prices, source-line and reversals; complete cycles |
| S5 | R2 | Inventory transfers/count/valuation and COGS; quantities and values reconcile |
| S6 | R3 | Group finance, ownership/FX/NCI/eliminations, assets, leases, budgets/EPM; advanced finance acceptance |
| S7 | R4 | SCH/UNI/ACM independent entitlement and academic/finance acceptance |
| S8 | R5 | HCM, manufacturing, project, enterprise and industry packs; accepted slice per sector |
| S9 | R6 | Advanced AI/analytics, global integrations and measured scale; secure release evidence |

S0–S9 canonical delivery sequence, not a serial development ban. Establish shared AI/reporting/API/security foundations early. Commercial availability only for accepted scope; R1 pilot is not blanket GA. Reconcile legacy 51-row R1 candidate cohort (includes advanced finance) against approved release mapping; preserve IDs and historical scope, do not silently move acceptance gates. Formal gate requires PKG-001 mapping or explicit owner-approved alternative. No arbitrary delivery date; measure accepted slices and throughput first.

| Work package | Existing issue / dependency |
|---|---|
| Bank ACL P0 | #270; containment, reviewed managed fix, owner authorization, live negative read tests |
| DB parity / backup | GOV-002, #227 GOV-005; actual hashes/definitions/grants, restore and measured RPO/RTO |
| COA / accounting | #271, #275; FIN-001/002/004/007/008/009, posting and periods; no duplicate fixes |
| Onboarding | #274, #279; atomic resumable provisioning and first journal, independent role assignments |
| Cycles | #273 P2P, #272 O2C; master/stock/posting contracts, reconciliation and lineage |
| Specialized workspaces | #276 treasury/tax, #277 education; no generic CRUD acceptance |
| Coordination | #281, #283, PR #284; exact-revision review and decision crosswalk |

Golden journey: register/verify → server-enforced 90-day trial → group/single assessment → industry/country → org/company/branch → entitlement/module activation → COA/dimensions/fiscal/tax → roles/approval → master import → approved prior-year opening → first independently approved/posted journal → TB/financial statements → AR/AP/bank → implementation sign-off and daily operation. Test resume/restart/add company, failed provisioning rollback, expired trial denial, cross-company isolation and mobile/RTL. Trial expiry stops business use server-side; renewal restores authorized scope; export/offboarding under approved policy. Group annual rental, group admin activates subset per company, one tenant may support multiple groups in future; current unmanaged legacy subscriptions require controlled transition.

**Parallel execution:** security/platform, accounting, onboarding/UX, business cycles, QA/evidence; architecture/review across streams. Existing five hourly slots Asia/Dubai :07 RTM, :19 accounting, :31 onboarding, :43 cycles, :55 P0 security. Medium effort desired; actual run model not verified. A schedule is not proof of work. Claims/locks on file area, 24h stale claims per coordination protocol, avoid concurrent edits to ManagedWorkspace, migrations, workflows, auth/session and AI_STATE (Baz owns). Inspect latest main/AI_STATE/AI_LESSONS → claim → reconcile existing → implement coherent vertical slice → test → independent review → merge green exact head → authorized managed publish → live verify/reconcile → RTM → next unblocked work. Never bypass required checks, direct main push or provider-managed blocks; Lovable sync exception governed by current rules. Baz lead/reviewer/merger, Codex engineering/tests, ChatGPT architecture/review/implementation within delegation, owner controls DDL, auth/secrets, payments/legal, scope and paid actions. Merge/publish only explicit task-scoped delegation and all gates; do not assume blanket approval. No Lovable AI credits for code/docs; free publish only when authorized, verify availability.

**Acceptance gates:** specification → implementation → unit/component/contract/DB/integration/E2E/security/accounting/UX/performance tests → independent review → exact-head merge/release build → authorized migration/publish → live UAT/reconciliation → RTM acceptance. `Merged != Applied != Deployed != Live Verified != Accepted`. For each requirement record full SHA, actual test artifact, independent review, deployment or justified N/A, UAT/date and evidence. Never accept compound requirement from one subfeature. Test two tenants with multiple companies/branches, denied access, immutable journals, imbalance, leaf accounts, closed period, distinct actors, idempotency, rollback, precision, AR/AP/stock/bank/GL, FX/year close/consolidation; performance and restoration tests; AUC evaluation; accessibility, translations and visual regression. Tests in CI do not prove live behavior. Required checks must report even docs-only (do not weaken gates). Preserve current RTM IDs; candidate SCR/RPT/API/AUC/entity IDs separate namespaces. No accepted status without evidence.

**Commercial gate:** legal entity/country, terms/privacy/DPA, subscription/billing/payment provider approval, cost model (DB/hosting/AI/support/integration/security/backup/payment/maintenance), sustainable affordable pricing, accepted feature claims, support/SLAs measured, data export/offboarding. No numeric pricing or unsupported certification/comparison. Risk register: tenant exposure, posting bypass, migration drift, duplicate work, scope creep, provider and budget limits, missing PKG-001, stale docs and false acceptance; owner decisions on controlled DDL, live publish/auth/secrets, legal/payments/pricing, paid services and unresolved scope.

## K. تسوية PR #284 | Consolidation and exact-revision review

### K1. File-by-file review
| File (review head fb2fbbc) | Verdict / action |
|---|---|
| docs/blueprint/FINAL_BLUEPRINT_AR_EN.md | Amend: preserve useful 59-section scope and inventory, replace conflicting ratification claims, generic screen/report catalogue and S0–S5 with A–J canonical design. Historical appendices may remain labeled historical. |
| docs/blueprint/mockups.html | Amend: eight concepts only, not product. Correct approval/posting controls, calibrated AI claims, scope, country applicability and responsive/accessibility limitations. |
| docs/BLUEPRINT_REVIEW.md | Amend: refresh baseline and dispositions of all 10 gaps; preserve historical evidence. |
| docs/AI_DECISION_LOG.md | Request changes: preserve ADR001–007 provenance and map to DEC-V2-001–190; no blanket ratification. |
| docs/EXECUTION_AGREEMENT.md | Amend: S0–S9, task-scoped delegation, review/gates, five slots without asserting current execution/model settings. |
| scripts/ci/check_blueprint.py | Request changes: heading/marker check cannot validate completeness or consensus. Validate stable IDs, uniqueness, crosswalk, evidence and state; always report checks, no automatic acceptance. |

### K2. Ten original gaps / dispositions
| Gap | Independent vote | Resolution and evidence boundary |
|---|---|---|
| 1 stale baseline | Approve | main 1e6763e, repo registry 66 vs reported live 62; bank ACL still open per AI_STATE, .env publishable-only lesson; live recheck needed |
| 2 vision delta | Approve | A: one core, industry activation, ready COA/dimensions, separate country packs |
| 3 docs-only checks | Amend | Required check names verify/static-and-migrations/db-reproducibility; always report; specific historical `qa` cause not independently proved |
| 4 migration conflict | Approve | E/J: managed additive approved path; preserve provider blocks; no live DDL or unauthorized migration edits |
| 5 PKG-001 | Approve | J: 0 mapped, 106 provisional rows, no marketing without accepted evidence |
| 6 AI eval | Amend | D: AUC-specific eval, provider eligibility, budget, tools, human review and risk gates |
| 7 scale/ops | Amend | Disposable restore evidence exists in project history; production restore/RPO/RTO/load/pen test not verified |
| 8 themes | Approve | H: 24 IDs confirmed in code, Clean Slate default; visual acceptance pending |
| 9 education | Approve | A/E: three entitlements and safe migration, preserve data/rights, separate academic/finance |
| 10 commercial | Amend | J: unit economics and legal/payment gates, no invented price/readiness percentage |

### K3. Additional findings and open decisions
- PR #284 opening disclaimer and appendix 44–59/ADR001/EXECUTION_AGREEMENT contradict each other about ratification. Correct to owner-approved design, ChatGPT review, Baz/Codex exact-revision reviews pending. No consensus claim until recorded. Historical direct-chat claim not independently verified.
- RTM unknown != absent; remove 40%, 35/100, 45–50/100 estimates as release metrics. `0/106` total, `0/104` ERP, `0/51` provisional R1; no labor estimate. All current evidence rebase before acceptance.
- Mockup s1 net profit 7.9m vs s7 4.863m if same scope/period: label distinct periods/fixtures or reconcile. s7 consolidated revenue 48.6m, COGS 33.06m and profit 4.863m arithmetic are consistent; no confirmed summation defect in those amounts. s3 replace combined approve/post with distinct actions; s4 label flags as unverified anomalies, replace "reconciliation completed" when unmatched items remain, remove invented calibrated confidence/health score; s5 safe semantic formulas; s6 publishing a form never grants posting; s8 distinguish 8 examples from 14 families, no unapproved activation or data loss on disable. Tax rates and dates in examples are assumptions, not current statutory advice. No clinical core claims. Verify contrast, responsive fixed panels, labels and keyboard paths before implementation.
- Internal mail, meetings/calendar (PR #284 §41/55/56) explicitly owner-approved on 2026-12-17 under DEC-V2-186/187; not accepted in production. Reuse DMS, task/workflow and ACL; inbox/messages, reply/forward, attachment access, distribution groups, calendar/recurrence/timezone, invitations, agenda/minutes, tasks and follow-up. Cross-company invitation requires explicit authorized access; original document ACL always enforced. Leaver mailbox access only approved legal/retention policy, not automatic transfer. AI meeting summaries only authorized inputs and human review, no auto-send by default. Acceptance: negative company isolation, invite→meeting→minutes→task UAT, approval action via SoD. Scope now approved; plan detailed permission/retention policy and dependencies under S8, with reusable task/inbox foundations earlier. This placement is a proposed sequencing detail for independent review. Do not market before applicable acceptance. No external email/meeting platform replacement implied.
- Resolve original PKG-001 source, legal entity/country, managed migration governance conflict, live schema parity and bank ACL, measured RPO/RTO, pricing/payment approvals, R1 cohort. Extra subpack hospitality/restaurant is a specialization, not an extra industry family. Actual endpoint/field-level dictionaries and per-screen/per-report contracts must be elaborated through crosswalks, not invented as live definitions.

### K4. Registration structure / التسجيل
PR #284 merged before the amendments at 675bb97. Use a corrective PR from latest main linked to #283/#284; update the existing canonical path, not a competing final document. Proposed canonical `docs/blueprint/FINAL_BLUEPRINT_AR_EN.md` with this master content; stable decision register in same doc or generated registry, historical ADRs crosswalk. Expand governed detail under `docs/architecture/blueprint-v2/` only as needed: screen registry and specification; reporting/semantic/KPI/report registry; enterprise AI provider/model/agent/tool/AUC/evaluation; database As-Is/target dictionary/crosswalk/RLS/posting/migrations; API registry/OpenAPI/RPC crosswalk/events/connectors; security roles/SoD/threat/privacy; UX tokens/themes/i18n/accessibility; media registry/licenses; delivery roadmap/tests/RTM. Existing canonical RTM, vision, coordination and state remain single sources for their own purpose; avoid duplicates. Preserve old v0.1 as historical reference and document supersession only when ratified.

### K5. Review protocol
Baz and Codex: independently review exact revised SHA, vote Approve/Amend/Object with source and line for each disputed decision, confirm all DEC-V2 IDs and source crosswalk, verify no unauthorized change, mark scope/unknowns and review findings. ChatGPT: submit corrective PR; owner explicitly approved DEC-V2-181–190, including collaboration scope. Baz/Codex: independent reviews remain pending. Record dates/reviewer identities/revision and decisions in GitHub #283/#284. A new SHA requires renewed relevant review. No merge on unreviewed amendments or red/pending required checks; no DDL/publish authorization implied by document approval.

**EN summary:** The owner approved 190 design decisions through K. This consolidation is a review candidate, not a declaration that Baz or Codex approved it or that Nexus is implemented. Preserve existing code and safely continue development; block commercial release until applicable live evidence and all gates are met.

## Appendix 1 — Decision register | سجل القرارات الـ190


2026-12-17 · 190 owner-approved design decisions from the A–K discussion. ChatGPT approves their design direction. Baz/Codex exact consolidated revision review pending for every row; no production acceptance inferred. Early A/B labels are concise reconstructed titles of the approved subjects, not verbatim quotations. Part C uses the owner's explicit final numbering, superseding the earlier C numbering; all previously discussed reporting requirements retained. K adds ten explicit owner-approved decisions (181–190); technical review and implementation acceptance remain separate.

حالة جميع الصفوف: اعتماد تصميم المالك وChatGPT في المحادثة؛ مراجعة Baz وCodex معلقة على النسخة الموحدة، والتنفيذ غير مستنتج. لا يغير هذا السجل RTM acceptance.

| Decision ID | Part | Decision / القرار | Owner | ChatGPT | Baz | Codex |
|---|---|---|---|---|---|---|
| DEC-V2-001 | 00/A | One shared enterprise core & progressive complexity | Approved | Approved | Pending | Pending |
| DEC-V2-002 | 00/A | Governing vision & non-negotiables | Approved | Approved | Pending | Pending |
| DEC-V2-003 | 00/A | Source hierarchy & benchmark governance | Approved | Approved | Pending | Pending |
| DEC-V2-004 | 00/A | GitHub governance & scoped delegation | Approved | Approved | Pending | Pending |
| DEC-V2-005 | 00/A | Module & capability catalogue | Approved | Approved | Pending | Pending |
| DEC-V2-006 | 00/A | 24 shared engines & universal posting | Approved | Approved | Pending | Pending |
| DEC-V2-007 | 00/A | 14 industry packs & 3 education packages | Approved | Approved | Pending | Pending |
| DEC-V2-008 | 00/A | Independent country packs | Approved | Approved | Pending | Pending |
| DEC-V2-009 | 00/A | Three enterprise setup profiles | Approved | Approved | Pending | Pending |
| DEC-V2-010 | 00/A | S0–S9 delivery sequence | Approved | Approved | Pending | Pending |
| DEC-V2-011 | B | Five user experiences | Approved | Approved | Pending | Pending |
| DEC-V2-012 | B | Screen Specification Standard | Approved | Approved | Pending | Pending |
| DEC-V2-013 | B | Customer journey & registration | Approved | Approved | Pending | Pending |
| DEC-V2-014 | B | Enterprise Setup Assistant | Approved | Approved | Pending | Pending |
| DEC-V2-015 | B | Implementation Center | Approved | Approved | Pending | Pending |
| DEC-V2-016 | B | Role-based Launchpad | Approved | Approved | Pending | Pending |
| DEC-V2-017 | B | Central & module settings | Approved | Approved | Pending | Pending |
| DEC-V2-018 | B | Initial screen catalogue | Approved | Approved | Pending | Pending |
| DEC-V2-019 | B | Financial screen controls | Approved | Approved | Pending | Pending |
| DEC-V2-020 | B | Industry screens & portals | Approved | Approved | Pending | Pending |
| DEC-V2-021 | B | Governed Screen Designer | Approved | Approved | Pending | Pending |
| DEC-V2-022 | B | Screen Definition of Done | Approved | Approved | Pending | Pending |
| DEC-V2-023 | B | GitHub specification structure | Approved | Approved | Pending | Pending |
| DEC-V2-024 | C | Universal Reporting & Analytics Engine | Approved | Approved | Pending | Pending |
| DEC-V2-025 | C | Governed Semantic Layer | Approved | Approved | Pending | Pending |
| DEC-V2-026 | C | Report Specification Standard | Approved | Approved | Pending | Pending |
| DEC-V2-027 | C | Financial, operational & industry reporting catalogue | Approved | Approved | Pending | Pending |
| DEC-V2-028 | C | Financial Statement Designer | Approved | Approved | Pending | Pending |
| DEC-V2-029 | C | Group Reporting & Consolidation | Approved | Approved | Pending | Pending |
| DEC-V2-030 | C | Central KPI Registry | Approved | Approved | Pending | Pending |
| DEC-V2-031 | C | Role-Based Dashboards | Approved | Approved | Pending | Pending |
| DEC-V2-032 | C | Universal Filters & Dimensions | Approved | Approved | Pending | Pending |
| DEC-V2-033 | C | Report Lineage | Approved | Approved | Pending | Pending |
| DEC-V2-034 | C | Report & Dashboard Designer | Approved | Approved | Pending | Pending |
| DEC-V2-035 | C | Export & Scheduled Reporting | Approved | Approved | Pending | Pending |
| DEC-V2-036 | C | External Audit & Exception Monitoring | Approved | Approved | Pending | Pending |
| DEC-V2-037 | C | Progressive BI Architecture | Approved | Approved | Pending | Pending |
| DEC-V2-038 | C | AI-Powered Analytics | Approved | Approved | Pending | Pending |
| DEC-V2-039 | C | Report Security & Acceptance Gates | Approved | Approved | Pending | Pending |
| DEC-V2-040 | C | Reporting Blueprint file structure | Approved | Approved | Pending | Pending |
| DEC-V2-041 | D | AI-Native Enterprise ERP | Approved | Approved | Pending | Pending |
| DEC-V2-042 | D | Enterprise AI Gateway & Orchestration | Approved | Approved | Pending | Pending |
| DEC-V2-043 | D | Multi-provider Architecture | Approved | Approved | Pending | Pending |
| DEC-V2-044 | D | Multiple API Keys & Credential Vault | Approved | Approved | Pending | Pending |
| DEC-V2-045 | D | Model Registry & Open-weight Models | Approved | Approved | Pending | Pending |
| DEC-V2-046 | D | Intelligent Routing & Automatic Failover | Approved | Approved | Pending | Pending |
| DEC-V2-047 | D | AI Cost Control & Tenant Budgets | Approved | Approved | Pending | Pending |
| DEC-V2-048 | D | Specialized Enterprise AI Agents | Approved | Approved | Pending | Pending |
| DEC-V2-049 | D | Controlled Autonomy Levels | Approved | Approved | Pending | Pending |
| DEC-V2-050 | D | AI Use Case Specification Standard | Approved | Approved | Pending | Pending |
| DEC-V2-051 | D | Financial AI & Deterministic Accounting | Approved | Approved | Pending | Pending |
| DEC-V2-052 | D | Operational & Industry AI | Approved | Approved | Pending | Pending |
| DEC-V2-053 | D | Enterprise Knowledge & Governed RAG | Approved | Approved | Pending | Pending |
| DEC-V2-054 | D | AI-Powered Analytics via Semantic Layer | Approved | Approved | Pending | Pending |
| DEC-V2-055 | D | Multi-Agent Orchestration | Approved | Approved | Pending | Pending |
| DEC-V2-056 | D | Governed Tool Registry & API Access | Approved | Approved | Pending | Pending |
| DEC-V2-057 | D | AI Security, Privacy & Human Approval | Approved | Approved | Pending | Pending |
| DEC-V2-058 | D | AI Audit, Evaluation & Acceptance Gates | Approved | Approved | Pending | Pending |
| DEC-V2-059 | D | AI Administration Screens & Progressive Delivery | Approved | Approved | Pending | Pending |
| DEC-V2-060 | D | AI Blueprint Documentation & Registries | Approved | Approved | Pending | Pending |
| DEC-V2-061 | E | Canonical Lovable PostgreSQL & bmk Schema | Approved | Approved | Pending | Pending |
| DEC-V2-062 | E | As-Is Schema Inventory & Live Reconciliation | Approved | Approved | Pending | Pending |
| DEC-V2-063 | E | No Duplicate Tables or Database Rebuild | Approved | Approved | Pending | Pending |
| DEC-V2-064 | E | Enterprise Organization & Ownership Model | Approved | Approved | Pending | Pending |
| DEC-V2-065 | E | Target Entity Catalogue & Data Dictionary | Approved | Approved | Pending | Pending |
| DEC-V2-066 | E | Unified Business Partner Model | Approved | Approved | Pending | Pending |
| DEC-V2-067 | E | Scoped Primary & Foreign Keys | Approved | Approved | Pending | Pending |
| DEC-V2-068 | E | Multi-tenancy, RLS & Data Isolation | Approved | Approved | Pending | Pending |
| DEC-V2-069 | E | Universal Posting Engine & GL | Approved | Approved | Pending | Pending |
| DEC-V2-070 | E | Hierarchical UECOA & Posting Accounts | Approved | Approved | Pending | Pending |
| DEC-V2-071 | E | Decimal Precision, Currency & Multi-ledger | Approved | Approved | Pending | Pending |
| DEC-V2-072 | E | Document Lineage & Accounting Events | Approved | Approved | Pending | Pending |
| DEC-V2-073 | E | Audit Trail & Historical Versioning | Approved | Approved | Pending | Pending |
| DEC-V2-074 | E | Data Retention & Controlled Deletion | Approved | Approved | Pending | Pending |
| DEC-V2-075 | E | Lovable-managed Migration Governance | Approved | Approved | Pending | Pending |
| DEC-V2-076 | E | Backward Compatibility & Controlled Migration | Approved | Approved | Pending | Pending |
| DEC-V2-077 | E | Indexing, Performance & Concurrency | Approved | Approved | Pending | Pending |
| DEC-V2-078 | E | Backup, Recovery & Disaster Readiness | Approved | Approved | Pending | Pending |
| DEC-V2-079 | E | Database Acceptance Gates & RTM | Approved | Approved | Pending | Pending |
| DEC-V2-080 | E | Database Blueprint Files & Entity Crosswalk | Approved | Approved | Pending | Pending |
| DEC-V2-081 | F | API-First Enterprise Architecture | Approved | Approved | Pending | Pending |
| DEC-V2-082 | F | Canonical RPC Path & Legacy Path Reconciliation | Approved | Approved | Pending | Pending |
| DEC-V2-083 | F | Versioned External REST API Gateway | Approved | Approved | Pending | Pending |
| DEC-V2-084 | F | API Contract Specification Standard | Approved | Approved | Pending | Pending |
| DEC-V2-085 | F | Enterprise API Catalogue & RPC Crosswalk | Approved | Approved | Pending | Pending |
| DEC-V2-086 | F | Shared Business Services & Module Integration | Approved | Approved | Pending | Pending |
| DEC-V2-087 | F | Business Events & Transactional Outbox | Approved | Approved | Pending | Pending |
| DEC-V2-088 | F | Secure Webhooks & Event Subscriptions | Approved | Approved | Pending | Pending |
| DEC-V2-089 | F | Central Integration Hub | Approved | Approved | Pending | Pending |
| DEC-V2-090 | F | Banking & Payment Integrations | Approved | Approved | Pending | Pending |
| DEC-V2-091 | F | Country-specific Tax & Regulatory Integrations | Approved | Approved | Pending | Pending |
| DEC-V2-092 | F | Commercial, Education & Enterprise Connectors | Approved | Approved | Pending | Pending |
| DEC-V2-093 | F | Interoperability Standards | Approved | Approved | Pending | Pending |
| DEC-V2-094 | F | Governed Data Import & Export | Approved | Approved | Pending | Pending |
| DEC-V2-095 | F | Integration Credentials & Service Accounts | Approved | Approved | Pending | Pending |
| DEC-V2-096 | F | API Security & Scoped Authorization | Approved | Approved | Pending | Pending |
| DEC-V2-097 | F | Idempotency, Concurrency & Failure Recovery | Approved | Approved | Pending | Pending |
| DEC-V2-098 | F | API Versioning, Compatibility & Developer Portal | Approved | Approved | Pending | Pending |
| DEC-V2-099 | F | Integration Monitoring, Performance & Acceptance | Approved | Approved | Pending | Pending |
| DEC-V2-100 | F | API Blueprint Documentation & RTM | Approved | Approved | Pending | Pending |
| DEC-V2-101 | G | Security by Design & Defense in Depth | Approved | Approved | Pending | Pending |
| DEC-V2-102 | G | Security Inventory & Production Reconciliation | Approved | Approved | Pending | Pending |
| DEC-V2-103 | G | Enterprise IAM & User Lifecycle | Approved | Approved | Pending | Pending |
| DEC-V2-104 | G | MFA, Sessions & Privileged Access | Approved | Approved | Pending | Pending |
| DEC-V2-105 | G | Multi-tenancy & Enterprise Data Isolation | Approved | Approved | Pending | Pending |
| DEC-V2-106 | G | Hybrid RBAC & ABAC | Approved | Approved | Pending | Pending |
| DEC-V2-107 | G | Granular Permission & Data Scope Matrix | Approved | Approved | Pending | Pending |
| DEC-V2-108 | G | Central Segregation of Duties Engine | Approved | Approved | Pending | Pending |
| DEC-V2-109 | G | Workflow & Approval Governance | Approved | Approved | Pending | Pending |
| DEC-V2-110 | G | Financial Security & Accounting Integrity | Approved | Approved | Pending | Pending |
| DEC-V2-111 | G | Database, RPC & API Security | Approved | Approved | Pending | Pending |
| DEC-V2-112 | G | Encryption, Secrets & Key Management | Approved | Approved | Pending | Pending |
| DEC-V2-113 | G | Application Security & OWASP Verification | Approved | Approved | Pending | Pending |
| DEC-V2-114 | G | Privacy, Data Classification & Retention | Approved | Approved | Pending | Pending |
| DEC-V2-115 | G | Enterprise AI Security | Approved | Approved | Pending | Pending |
| DEC-V2-116 | G | Enterprise GRC & Three Lines Model | Approved | Approved | Pending | Pending |
| DEC-V2-117 | G | Audit Trail & Continuous Control Monitoring | Approved | Approved | Pending | Pending |
| DEC-V2-118 | G | Incident Response & Infrastructure Security | Approved | Approved | Pending | Pending |
| DEC-V2-119 | G | Secure SDLC & Security Release Gates | Approved | Approved | Pending | Pending |
| DEC-V2-120 | G | Security Acceptance, RTM & Documentation | Approved | Approved | Pending | Pending |
| DEC-V2-121 | H | Enterprise UX & Progressive Complexity | Approved | Approved | Pending | Pending |
| DEC-V2-122 | H | As-Is UI Inventory & No Unnecessary Rebuild | Approved | Approved | Pending | Pending |
| DEC-V2-123 | H | Unified BMK Nexus Visual Identity | Approved | Approved | Pending | Pending |
| DEC-V2-124 | H | Central Design System & Semantic Tokens | Approved | Approved | Pending | Pending |
| DEC-V2-125 | H | Shared Enterprise Component Library | Approved | Approved | Pending | Pending |
| DEC-V2-126 | H | Preserve All 24 Themes & Clean Slate Default | Approved | Approved | Pending | Pending |
| DEC-V2-127 | H | Persistent User Appearance Preferences | Approved | Approved | Pending | Pending |
| DEC-V2-128 | H | Enterprise Workspace & Unified Navigation | Approved | Approved | Pending | Pending |
| DEC-V2-129 | H | Role-Based User Experience | Approved | Approved | Pending | Pending |
| DEC-V2-130 | H | Responsive Desktop, Tablet & Mobile UX | Approved | Approved | Pending | Pending |
| DEC-V2-131 | H | Central Translation Architecture | Approved | Approved | Pending | Pending |
| DEC-V2-132 | H | Governed Bilingual Terminology Dictionary | Approved | Approved | Pending | Pending |
| DEC-V2-133 | H | Native Arabic RTL & English LTR | Approved | Approved | Pending | Pending |
| DEC-V2-134 | H | Independent Locale, Currency, Date & Number Formatting | Approved | Approved | Pending | Pending |
| DEC-V2-135 | H | WCAG 2.2 AA Accessibility Target | Approved | Approved | Pending | Pending |
| DEC-V2-136 | H | Unified Screen States & Error Handling | Approved | Approved | Pending | Pending |
| DEC-V2-137 | H | Secure Global Search & Command Palette | Approved | Approved | Pending | Pending |
| DEC-V2-138 | H | Enterprise Data Grid, Forms & Personalization | Approved | Approved | Pending | Pending |
| DEC-V2-139 | H | UX Performance & Usability Acceptance | Approved | Approved | Pending | Pending |
| DEC-V2-140 | H | UX Documentation, Testing & RTM | Approved | Approved | Pending | Pending |
| DEC-V2-141 | I | Central Visual Asset Strategy | Approved | Approved | Pending | Pending |
| DEC-V2-142 | I | As-Is Asset Inventory & Reconciliation | Approved | Approved | Pending | Pending |
| DEC-V2-143 | I | Preserve BMK Nexus Brand Identity | Approved | Approved | Pending | Pending |
| DEC-V2-144 | I | Governed Brand Logo & Asset Variants | Approved | Approved | Pending | Pending |
| DEC-V2-145 | I | Shared Media Storage Architecture | Approved | Approved | Pending | Pending |
| DEC-V2-146 | I | Public & Private Asset Classification | Approved | Approved | Pending | Pending |
| DEC-V2-147 | I | Marketing & Application Media Plan | Approved | Approved | Pending | Pending |
| DEC-V2-148 | I | Central Module Icon Registry | Approved | Approved | Pending | Pending |
| DEC-V2-149 | I | Industry Visual Library | Approved | Approved | Pending | Pending |
| DEC-V2-150 | I | Image Dimensions, Formats & Compression | Approved | Approved | Pending | Pending |
| DEC-V2-151 | I | Business Documents & Operational Media | Approved | Approved | Pending | Pending |
| DEC-V2-152 | I | Central Media Asset Registry | Approved | Approved | Pending | Pending |
| DEC-V2-153 | I | Intellectual Property & License Governance | Approved | Approved | Pending | Pending |
| DEC-V2-154 | I | Governed AI-generated Visual Assets | Approved | Approved | Pending | Pending |
| DEC-V2-155 | I | Bilingual Media Accessibility | Approved | Approved | Pending | Pending |
| DEC-V2-156 | I | Media Security, Privacy & Tenant Isolation | Approved | Approved | Pending | Pending |
| DEC-V2-157 | I | Media Performance & Responsive Delivery | Approved | Approved | Pending | Pending |
| DEC-V2-158 | I | Authentic Product Screenshots & Marketing Claims | Approved | Approved | Pending | Pending |
| DEC-V2-159 | I | Training Media & Asset Lifecycle Governance | Approved | Approved | Pending | Pending |
| DEC-V2-160 | I | Media Acceptance, Documentation & RTM | Approved | Approved | Pending | Pending |
| DEC-V2-161 | J | Evidence-based Project Baseline | Approved | Approved | Pending | Pending |
| DEC-V2-162 | J | Reconcile Existing Blueprint PR #284 | Approved | Approved | Pending | Pending |
| DEC-V2-163 | J | Complete Functional Vertical Slices | Approved | Approved | Pending | Pending |
| DEC-V2-164 | J | Implementation Roadmap S0–S9 | Approved | Approved | Pending | Pending |
| DEC-V2-165 | J | Progressive Release Plan R0–R6 | Approved | Approved | Pending | Pending |
| DEC-V2-166 | J | P0 Security & Financial Priority | Approved | Approved | Pending | Pending |
| DEC-V2-167 | J | Dependency-driven Execution | Approved | Approved | Pending | Pending |
| DEC-V2-168 | J | Parallel Workstreams & File Ownership | Approved | Approved | Pending | Pending |
| DEC-V2-169 | J | Baz, Codex & ChatGPT Coordination | Approved | Approved | Pending | Pending |
| DEC-V2-170 | J | Governed Hourly Execution Tasks | Approved | Approved | Pending | Pending |
| DEC-V2-171 | J | Continuous Delivery Lifecycle | Approved | Approved | Pending | Pending |
| DEC-V2-172 | J | Golden User Journey Acceptance | Approved | Approved | Pending | Pending |
| DEC-V2-173 | J | Comprehensive Testing Architecture | Approved | Approved | Pending | Pending |
| DEC-V2-174 | J | Accounting UAT & Reconciliation | Approved | Approved | Pending | Pending |
| DEC-V2-175 | J | Mandatory Acceptance Gates | Approved | Approved | Pending | Pending |
| DEC-V2-176 | J | RTM v2.0 & Evidence Traceability | Approved | Approved | Pending | Pending |
| DEC-V2-177 | J | Objective Progress Measurement | Approved | Approved | Pending | Pending |
| DEC-V2-178 | J | Benchmark & Open-source Adoption Governance | Approved | Approved | Pending | Pending |
| DEC-V2-179 | J | Commercial Readiness & Risk Management | Approved | Approved | Pending | Pending |
| DEC-V2-180 | J | Milestone-driven Roadmap & Documentation | Approved | Approved | Pending | Pending |
| DEC-V2-181 | K | Master Blueprint v2.0 consolidated review candidate | Approved | Approved | Pending | Pending |
| DEC-V2-182 | K | Decision register and numbering reconciliation | Approved | Approved | Pending | Pending |
| DEC-V2-183 | K | Reconcile existing PR #284 without competing blueprint | Approved | Approved | Pending | Pending |
| DEC-V2-184 | K | Archive v0.1 only after final supersession | Approved | Approved | Pending | Pending |
| DEC-V2-185 | K | Ten Baz review gap corrections | Approved | Approved | Pending | Pending |
| DEC-V2-186 | K | Internal Mail & Enterprise Calendar | Approved | Approved | Pending | Pending |
| DEC-V2-187 | K | Meetings, Minutes & Follow-up Tasks | Approved | Approved | Pending | Pending |
| DEC-V2-188 | K | Independent exact-commit reviews | Approved | Approved | Pending | Pending |
| DEC-V2-189 | K | No unsupported consensus or acceptance | Approved | Approved | Pending | Pending |
| DEC-V2-190 | K | Continue safe development under governance | Approved | Approved | Pending | Pending |

## Appendix 2 — Legacy ADR crosswalk (proposed)

| ADR in PR #284 | DEC-V2 mapping | Disposition |
|---|---|---|
| ADR-001 governing source | 001–004, 162, 176 | Preserve direction; ratification pending, not a blanket override |
| ADR-002 giant ERP/no rebuild | 001–010, 063, 122 | Retain approved scope; no marketing claim |
| ADR-003 CI always report | 004, 119, 175 | Preserve required check names and validate docs-only reporting |
| ADR-004 managed migrations | 061–063, 075–076, 166 | Owner-approved live DDL only; no unauthorized costs |
| ADR-005 evidence and pricing | 038–040, 050–058, 161, 175–179 | No implied implementation, open pricing, no fabricated metrics |
| ADR-006 scheduled tasks | 168–170 | Five slots; actual prompt/model/runs not independently reverified |
| ADR-007 delivery and posting | 006, 051, 069, 108–110, 171–176 | Governed execution and independent review |

**Part C numbering reconciliation:** 024 engine; 025 semantic layer; 026 specification; 027 catalogue; 028 statement designer; 029 group/consolidation; 030 KPIs; 031 role dashboards; 032 filters/dimensions; 033 lineage; 034 designer; 035 export/schedule; 036 audit/exceptions; 037 progressive BI; 038 AI analytics; 039 security/acceptance; 040 documentation. Earlier C labels retained as historical aliases, not separate decisions.

**Validation rule:** all 190 unique sequential IDs, references to sections, review state and exact reviewed revision; structural validation is necessary, not sufficient. Test acceptance evidence separately against the actual release.

## Owner update 2026-12-18 — identity and financial engines
Temporary approved BMK logo (until animated approval), main navy-and-gold theme only, and three independent engines added to the plan: Prepaid Engine, Accrual Engine, Revenue Engine (IFRS 15). Full spec: `docs/blueprint/FINANCIAL_ENGINES_PREPAID_ACCRUAL_REVENUE_AR_EN.md`. Approved design, not live implementation.
