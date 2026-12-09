# BMK SMART ERP — Project Vision (permanent reference)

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

## Enterprise model (flexible, not one fixed hierarchy)
Platform → Tenants → Groups → (Holding/Legal Entities/Companies) → Branches →
Business Units → Departments → Cost/Profit Centers → Warehouses → Projects.
Data isolated per tenant/company by **server + RLS**, never UI-only.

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
numeric/decimal money (no floats), audit trail, segregation of duties, server/DB
permission checks, reports tie to GL, subledgers tie to control accounts.

## Shared engines
Organization, Authorization, Configuration, Master Data, Financial Posting, GL,
Period, Currency, Tax, Inventory, Valuation, Costing, Pricing, Budget Control,
Consolidation, Reconciliation, Workflow, Approval, Business Rules, Number Sequence,
Audit, Notification, Reporting, Integration, Event, Localization, Document, AI
Orchestration, Subscription, Job Scheduling, Data Validation, Transaction Integrity.

## Tech & delivery principles
Modular (Modular Monolith first), DDD, separation of concerns, API-first, shared
services, secure DB access, transactional integrity, versioned migrations, automated
tests, extensible config, scalable. Use the current approved DB (Lovable Cloud /
Supabase Postgres, `public` schema) unless a fundamental reason forces change.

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
