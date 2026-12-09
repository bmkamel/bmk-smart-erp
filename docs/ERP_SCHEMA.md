# BMK Smart ERP — database schema map

The ERP data model lives in the **Lovable database** (`public` schema), authored as
numbered Drizzle SQL migrations in `drizzle/migrations/` and applied by Lovable via
`LOVABLE_DB_MIGRATION_URL`. This document maps the full model. All migrations are
**additive** (no `DROP`/`TRUNCATE`); they build on the existing foundation
(`0000_financial_core_foundation`, `0001_cash_management`).

## Conventions

- `public` schema; PK `id uuid DEFAULT gen_random_uuid()`.
- Bilingual labels `name_en` / `name_ar`; money `numeric(18,2)`; quantities `numeric(18,4)`; currency `char(3)` → `currencies`.
- Every operational table carries `company_id` and is isolated by RLS using
  `public.user_company_ids()` (read/insert/update/delete policies).
- `public.erp_secure_tables(text[])` (migration 0002) applies grants + RLS + the
  `write_audit()` audit trigger consistently to each company-scoped table.
- `public.guard_doc_status()` locks a document once its status leaves `draft`
  (edits via reversal/amendment); posted journal entries remain immutable (0000).

## Module map

| Migration | Module | Key tables |
| --- | --- | --- |
| 0000 | Financial core | tenants, groups, companies, branches, user_roles, user_company_scopes, accounts, fiscal_periods, journal_entries, journal_lines, audit_log |
| 0001 | Cash & bank | cash_accounts, bank_reconciliations, bank_statement_lines |
| 0002 | Reference & dimensions | currencies, exchange_rates, units_of_measure, departments, cost_centers, profit_centers, tax_authorities, tax_codes, tax_rates, payment_terms, number_sequences; GL dimension columns on journal_lines |
| 0003 | Partners | customers, suppliers, partner_contacts, partner_addresses, partner_bank_accounts |
| 0004 | Inventory | item_categories, items, item_barcodes, warehouses, stock_bins, item_warehouse_settings, stock_moves, stock_valuation_layers, inventory_counts(+lines) |
| 0005 | Procure-to-Pay | purchase_requisitions, purchase_orders, goods_receipts, ap_invoices, ap_payments (+ lines/allocations) |
| 0006 | Order-to-Cash | price_lists, sales_quotations, sales_orders, deliveries, ar_invoices, ar_receipts (+ lines/allocations) |
| 0007 | HR & Payroll | job_grades, job_positions, employees, employment_contracts, payroll_components, payroll_runs, payslips(+lines), leave_types, leave_requests, attendance_records |
| 0008 | Fixed Assets | asset_categories, fixed_assets, depreciation_schedules, asset_disposals, asset_transfers, asset_maintenance |
| 0009 | Projects | projects, project_tasks, project_budget_lines, timesheets, project_expenses, project_milestones |
| 0010 | Consolidation | company_ownership, intercompany_transactions, elimination_rules, consolidation_runs, fx_translation_rates |
| 0011 | CRM | crm_pipelines, crm_stages, campaigns, leads, opportunities, crm_activities |
| 0012 | Manufacturing | work_centers, bills_of_materials(+lines), routings(+operations), production_orders(+operations), material_issues |
| 0013 | Workflow & documents | workflow_definitions, workflow_steps, approval_requests, approval_actions, document_attachments, document_links, notifications |
| 0014 | Platform extensibility | countries, country_regions, company_settings, feature_flags, custom_field_definitions, custom_field_values, tags, entity_tags, document_templates |
| 0015 | Budgeting & controlling | budgets(+lines), recurring_journals(+lines), allocation_rules, allocation_targets |
| 0016 | POS / Retail | pos_terminals, pos_sessions, pos_orders(+lines), pos_payments |
| 0017 | Subscriptions & contracts | subscription_plans, subscriptions(+lines), contracts |
| 0018 | Service & maintenance (EAM) | equipment, service_contracts, service_tickets, maintenance_work_orders(+lines) |
| 0019 | Real estate / leasing | properties, property_units, leases, lease_charges |
| 0020 | Logistics & quality | carriers, shipments(+lines), qc_inspections(+lines) |
| 0021 | Warranty & non-profit | warranties, rma_requests(+lines), funds, grants_received, donations |

## Extensibility for any industry

Beyond the sector modules above, `0014` adds a configuration + custom-field (EAV)
layer — `company_settings`, `feature_flags`, `custom_field_definitions` /
`custom_field_values`, `tags` / `entity_tags`, `document_templates` — so any
vertical not covered by a dedicated table can be modeled per company without schema
changes.

## Validated totals (local Postgres, full chain 0000→0021)

155 tables · 461 foreign keys · 1,239 check constraints · 112 unique constraints ·
421 indexes · 585 RLS policies · RLS enabled on every table · all FKs valid.

## Applying to the Lovable database

These migrations are committed for Lovable to apply via `LOVABLE_DB_MIGRATION_URL`
on sync/deploy. They are additive and were validated end-to-end against a local
Postgres 16 (with Supabase-style `auth`/role stubs). Writes remain governed by RLS
and the posting/locking guards; no `service_role` path is introduced.

---

**ملخص بالعربية:** نموذج بيانات ERP كامل (مستوى الأنظمة الكبرى) في قاعدة Lovable
(مخطط `public`) مكتوب كـ migrations إضافية عبر Drizzle في `drizzle/migrations/`،
مبني فوق الأساس المالي القائم. يغطّي: المالية، المرجعيات والأبعاد والضرائب، الشركاء،
المخزون، المشتريات، المبيعات، الموارد البشرية والرواتب، الأصول الثابتة، المشاريع،
التوحيد، إدارة العلاقات، التصنيع، سير العمل والاعتمادات والمرفقات والتتبّع، وطبقة
قابلية التوسّع (إعدادات + حقول مخصّصة + وسوم)، إضافة إلى وحدات قطاعية: الموازنات
والرقابة، نقاط البيع والتجزئة، الاشتراكات والعقود، الخدمة والصيانة، العقارات والإيجار،
اللوجستيات والجودة، والضمان والقطاع غير الربحي. كل جدول عليه RLS وعزل حسب الشركة،
وتدقيق تلقائي، وأقفال على المستندات غير المسوّدة. تم التحقق من السلسلة كاملة محلياً:
155 جدولاً، 461 مفتاحاً أجنبياً، 1239 قيد تحقق، 585 سياسة RLS، دون أي عملية هدم. طبقة
الحقول المخصّصة تتيح تغطية أي قطاع إضافي دون تعديل المخطط. تُطبَّق على قاعدة Lovable
عبر المزامنة/النشر.
