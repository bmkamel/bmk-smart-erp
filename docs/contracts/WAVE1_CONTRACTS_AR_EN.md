# عقود الموجة الأولى / Wave 1 Contracts (AR/EN)

> **وثيقة مولّدة آليًا من الكود الفعلي فقط — لا تُحرَّر يدويًا.**
> **Generated from checked-in code only — do not edit by hand.**
> إعادة التوليد / Regenerate: `python3 scripts/ci/generate_wave1_contracts.py`

## حدود النطاق / Scope limits (مهم / important)

- قاموس البيانات مأخوذ من عبارات `CREATE TABLE bmk.*` في `drizzle/migrations/*.sql` فقط؛ عبارات `ALTER TABLE` اللاحقة **غير** مدمجة، فهذا ليس ادعاءً عن المخطط الحالي أو الحي.
- The data dictionary reflects `CREATE TABLE bmk.*` statements in `drizzle/migrations/*.sql` only; later `ALTER TABLE` statements are **not** merged in, so this is not a claim about the current or live schema.
- كتالوج RPC مأخوذ من `src/lib/bmk/contract.ts` (`RPC_SIGNATURES`) فقط، لا من قاعدة بيانات حية. / The RPC catalogue reflects `src/lib/bmk/contract.ts` (`RPC_SIGNATURES`) only, not a live database.
- الوحدات مأخوذة من `src/lib/bmk/areas.ts` (`AREAS`) كما هي. / Units are `AREAS` from `src/lib/bmk/areas.ts`, as-is.
- تتبع RTM منقول من `docs/rtm/requirements.json` كما هو، بلا أي ترقية حالة. / RTM trace is copied from `docs/rtm/requirements.json` as-is, with no status upgraded.

## ملخص الأعداد / Counts

| البند / Item | العدد / Count | المصدر / Source |
|---|---:|---|
| جداول `bmk.*` (CREATE TABLE) / bmk tables | 87 | `drizzle/migrations/*.sql` |
| أعمدة معرفة في CREATE TABLE / columns in CREATE TABLE | 858 | `drizzle/migrations/*.sql` |
| RPC في العقد / RPCs in contract | 159 | `src/lib/bmk/contract.ts` |
| وسائط RPC إجمالًا / total RPC arguments | 871 | `src/lib/bmk/contract.ts` |
| وحدات/مناطق / areas | 21 | `src/lib/bmk/areas.ts` |
| متطلبات RTM / RTM requirements | 106 | `docs/rtm/requirements.json` |
| متطلبات RTM مقبولة (`accepted=true`) / accepted | 0 | `docs/rtm/requirements.json` |

## 1) قاموس البيانات / Data dictionary — `bmk.*`

| # | الجدول / Table | ملف المصدر / Source file | أعمدة / Cols | قيود جدول / Table constraints |
|---:|---|---|---:|---:|
| 1 | `bmk.units_of_measure` | `drizzle/migrations/0003_bmk_masterdata.sql` | 6 | 1 |
| 2 | `bmk.payment_terms` | `drizzle/migrations/0003_bmk_masterdata.sql` | 7 | 1 |
| 3 | `bmk.tax_codes` | `drizzle/migrations/0003_bmk_masterdata.sql` | 7 | 1 |
| 4 | `bmk.exchange_rates` | `drizzle/migrations/0003_bmk_masterdata.sql` | 7 | 2 |
| 5 | `bmk.customers` | `drizzle/migrations/0004_bmk_partners.sql` | 10 | 1 |
| 6 | `bmk.suppliers` | `drizzle/migrations/0004_bmk_partners.sql` | 10 | 1 |
| 7 | `bmk.ar_invoices` | `drizzle/migrations/0005_bmk_ar.sql` | 16 | 1 |
| 8 | `bmk.ar_invoice_lines` | `drizzle/migrations/0005_bmk_ar.sql` | 7 | 1 |
| 9 | `bmk.ap_invoices` | `drizzle/migrations/0006_bmk_ap.sql` | 16 | 1 |
| 10 | `bmk.ap_invoice_lines` | `drizzle/migrations/0006_bmk_ap.sql` | 7 | 1 |
| 11 | `bmk.cash_accounts` | `drizzle/migrations/0007_bmk_treasury.sql` | 8 | 1 |
| 12 | `bmk.ar_receipts` | `drizzle/migrations/0007_bmk_treasury.sql` | 14 | 1 |
| 13 | `bmk.ar_receipt_allocations` | `drizzle/migrations/0007_bmk_treasury.sql` | 5 | 1 |
| 14 | `bmk.ap_payments` | `drizzle/migrations/0007_bmk_treasury.sql` | 14 | 1 |
| 15 | `bmk.ap_payment_allocations` | `drizzle/migrations/0007_bmk_treasury.sql` | 5 | 1 |
| 16 | `bmk.warehouses` | `drizzle/migrations/0008_bmk_inventory.sql` | 7 | 1 |
| 17 | `bmk.items` | `drizzle/migrations/0008_bmk_inventory.sql` | 12 | 2 |
| 18 | `bmk.item_stock` | `drizzle/migrations/0008_bmk_inventory.sql` | 6 | 1 |
| 19 | `bmk.stock_movements` | `drizzle/migrations/0008_bmk_inventory.sql` | 18 | 1 |
| 20 | `bmk.modules` | `drizzle/migrations/0009_bmk_control_plane.sql` | 5 | 0 |
| 21 | `bmk.platform_admins` | `drizzle/migrations/0009_bmk_control_plane.sql` | 5 | 0 |
| 22 | `bmk.tenant_settings` | `drizzle/migrations/0009_bmk_control_plane.sql` | 5 | 0 |
| 23 | `bmk.tenant_subscriptions` | `drizzle/migrations/0009_bmk_control_plane.sql` | 7 | 0 |
| 24 | `bmk.tenant_module_subscriptions` | `drizzle/migrations/0009_bmk_control_plane.sql` | 3 | 1 |
| 25 | `bmk.company_module_activations` | `drizzle/migrations/0009_bmk_control_plane.sql` | 4 | 1 |
| 26 | `bmk.admin_invites` | `drizzle/migrations/0009_bmk_control_plane.sql` | 10 | 0 |
| 27 | `bmk.company_settings` | `drizzle/migrations/0011_bmk_company_settings.sql` | 7 | 0 |
| 28 | `bmk.workflow_definitions` | `drizzle/migrations/0014_bmk_workflow.sql` | 7 | 1 |
| 29 | `bmk.workflow_steps` | `drizzle/migrations/0014_bmk_workflow.sql` | 4 | 1 |
| 30 | `bmk.workflow_instances` | `drizzle/migrations/0014_bmk_workflow.sql` | 10 | 1 |
| 31 | `bmk.workflow_actions` | `drizzle/migrations/0014_bmk_workflow.sql` | 7 | 1 |
| 32 | `bmk.translations` | `drizzle/migrations/0019_bmk_bilingual_codes_numbering.sql` | 7 | 1 |
| 33 | `bmk.numbering_schemes` | `drizzle/migrations/0019_bmk_bilingual_codes_numbering.sql` | 11 | 0 |
| 34 | `bmk.platform_settings` | `drizzle/migrations/0019_bmk_bilingual_codes_numbering.sql` | 4 | 1 |
| 35 | `bmk.countries` | `drizzle/migrations/0020_bmk_reference_data.sql` | 5 | 0 |
| 36 | `bmk.document_types` | `drizzle/migrations/0022_bmk_document_numbering.sql` | 8 | 0 |
| 37 | `bmk.document_sequences` | `drizzle/migrations/0022_bmk_document_numbering.sql` | 9 | 1 |
| 38 | `bmk.clearings` | `drizzle/migrations/0023_bmk_open_items_clearing.sql` | 6 | 0 |
| 39 | `bmk.open_items` | `drizzle/migrations/0023_bmk_open_items_clearing.sql` | 15 | 1 |
| 40 | `bmk.ledgers` | `drizzle/migrations/0024_bmk_parallel_ledgers.sql` | 9 | 0 |
| 41 | `bmk.splitting_config` | `drizzle/migrations/0025_bmk_document_splitting.sql` | 7 | 0 |
| 42 | `bmk.budgets` | `drizzle/migrations/0029_bmk_budgeting.sql` | 12 | 1 |
| 43 | `bmk.budget_lines` | `drizzle/migrations/0029_bmk_budgeting.sql` | 10 | 0 |
| 44 | `bmk.asset_categories` | `drizzle/migrations/0030_bmk_fixed_assets.sql` | 12 | 1 |
| 45 | `bmk.fixed_assets` | `drizzle/migrations/0030_bmk_fixed_assets.sql` | 21 | 1 |
| 46 | `bmk.depreciation_runs` | `drizzle/migrations/0030_bmk_fixed_assets.sql` | 8 | 1 |
| 47 | `bmk.leases` | `drizzle/migrations/0031_bmk_leases_ifrs16.sql` | 24 | 1 |
| 48 | `bmk.lease_schedule` | `drizzle/migrations/0031_bmk_leases_ifrs16.sql` | 12 | 1 |
| 49 | `bmk.lease_postings` | `drizzle/migrations/0031_bmk_leases_ifrs16.sql` | 9 | 1 |
| 50 | `bmk.recurring_journals` | `drizzle/migrations/0034_bmk_recurring_journals.sql` | 12 | 1 |
| 51 | `bmk.recurring_runs` | `drizzle/migrations/0034_bmk_recurring_journals.sql` | 7 | 1 |
| 52 | `bmk.allocation_rules` | `drizzle/migrations/0035_bmk_cost_allocations.sql` | 8 | 1 |
| 53 | `bmk.allocation_targets` | `drizzle/migrations/0035_bmk_cost_allocations.sql` | 6 | 1 |
| 54 | `bmk.allocation_runs` | `drizzle/migrations/0035_bmk_cost_allocations.sql` | 8 | 1 |
| 55 | `bmk.purchase_orders` | `drizzle/migrations/0036_bmk_procurement.sql` | 16 | 1 |
| 56 | `bmk.purchase_order_lines` | `drizzle/migrations/0036_bmk_procurement.sql` | 14 | 1 |
| 57 | `bmk.goods_receipts` | `drizzle/migrations/0036_bmk_procurement.sql` | 9 | 0 |
| 58 | `bmk.goods_receipt_lines` | `drizzle/migrations/0036_bmk_procurement.sql` | 10 | 0 |
| 59 | `bmk.sales_orders` | `drizzle/migrations/0037_bmk_sales.sql` | 16 | 1 |
| 60 | `bmk.sales_order_lines` | `drizzle/migrations/0037_bmk_sales.sql` | 14 | 1 |
| 61 | `bmk.deliveries` | `drizzle/migrations/0037_bmk_sales.sql` | 9 | 0 |
| 62 | `bmk.delivery_lines` | `drizzle/migrations/0037_bmk_sales.sql` | 9 | 0 |
| 63 | `bmk.platform_lock` | `drizzle/migrations/0038_bmk_security_hardening.sql` | 3 | 0 |
| 64 | `bmk.academic_years` | `drizzle/migrations/0044_bmk_education_core.sql` | 9 | 1 |
| 65 | `bmk.academic_terms` | `drizzle/migrations/0044_bmk_education_core.sql` | 8 | 1 |
| 66 | `bmk.grade_levels` | `drizzle/migrations/0044_bmk_education_core.sql` | 7 | 1 |
| 67 | `bmk.sections` | `drizzle/migrations/0044_bmk_education_core.sql` | 9 | 1 |
| 68 | `bmk.students` | `drizzle/migrations/0044_bmk_education_core.sql` | 13 | 1 |
| 69 | `bmk.guardians` | `drizzle/migrations/0044_bmk_education_core.sql` | 9 | 1 |
| 70 | `bmk.student_guardians` | `drizzle/migrations/0044_bmk_education_core.sql` | 7 | 1 |
| 71 | `bmk.enrollments` | `drizzle/migrations/0044_bmk_education_core.sql` | 10 | 1 |
| 72 | `bmk.fee_items` | `drizzle/migrations/0045_bmk_education_fees_promotion.sql` | 8 | 1 |
| 73 | `bmk.student_fees` | `drizzle/migrations/0045_bmk_education_fees_promotion.sql` | 12 | 0 |
| 74 | `bmk.subjects` | `drizzle/migrations/0046_bmk_education_assessment.sql` | 7 | 1 |
| 75 | `bmk.assessments` | `drizzle/migrations/0046_bmk_education_assessment.sql` | 19 | 1 |
| 76 | `bmk.student_results` | `drizzle/migrations/0046_bmk_education_assessment.sql` | 9 | 1 |
| 77 | `bmk.result_audit` | `drizzle/migrations/0046_bmk_education_assessment.sql` | 11 | 0 |
| 78 | `bmk.teachers` | `drizzle/migrations/0047_bmk_education_timetable_attendance.sql` | 9 | 1 |
| 79 | `bmk.rooms` | `drizzle/migrations/0047_bmk_education_timetable_attendance.sql` | 7 | 1 |
| 80 | `bmk.timetable_slots` | `drizzle/migrations/0047_bmk_education_timetable_attendance.sql` | 14 | 0 |
| 81 | `bmk.attendance` | `drizzle/migrations/0047_bmk_education_timetable_attendance.sql` | 10 | 1 |
| 82 | `bmk.fx_revaluation_runs` | `drizzle/migrations/0048_bmk_fx_revaluation_workflow.sql` | 24 | 1 |
| 83 | `bmk.period_close_cases` | `drizzle/migrations/0049_bmk_period_close_readiness.sql` | 12 | 1 |
| 84 | `bmk.period_close_tasks` | `drizzle/migrations/0049_bmk_period_close_readiness.sql` | 7 | 1 |
| 85 | `bmk.lease_posting_requests` | `drizzle/migrations/0060_p0_finance_security_hardening.sql` | 22 | 1 |
| 86 | `bmk.stock_transfers` | `drizzle/migrations/0062_bmk_inventory_transfers.sql` | 21 | 6 |
| 87 | `bmk.setup_drafts` | `drizzle/migrations/0064_bmk_setup_drafts.sql` | 8 | 4 |

### تفاصيل الأعمدة كما في CREATE TABLE / Column detail as written in CREATE TABLE

#### `bmk.units_of_measure` — `drizzle/migrations/0003_bmk_masterdata.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.payment_terms` — `drizzle/migrations/0003_bmk_masterdata.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `net_days` | `integer NOT NULL DEFAULT 0 CHECK (net_days >= 0)` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.tax_codes` — `drizzle/migrations/0003_bmk_masterdata.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `rate_percent` | `numeric(9,4) NOT NULL DEFAULT 0 CHECK (rate_percent >= 0)` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.exchange_rates` — `drizzle/migrations/0003_bmk_masterdata.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `from_code` | `text NOT NULL` |
| `to_code` | `text NOT NULL` |
| `rate_date` | `date NOT NULL` |
| `rate` | `numeric(20,10) NOT NULL CHECK (rate > 0)` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, from_code, to_code, rate_date)`
- `CHECK (from_code <> to_code)`

#### `bmk.customers` — `drizzle/migrations/0004_bmk_partners.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `tax_registration` | `text` |
| `payment_term_id` | `uuid` |
| `currency` | `text` |
| `receivable_account_id` | `uuid` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.suppliers` — `drizzle/migrations/0004_bmk_partners.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `tax_registration` | `text` |
| `payment_term_id` | `uuid` |
| `currency` | `text` |
| `payable_account_id` | `uuid` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.ar_invoices` — `drizzle/migrations/0005_bmk_ar.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `customer_id` | `uuid NOT NULL` |
| `invoice_number` | `text NOT NULL` |
| `invoice_date` | `date NOT NULL` |
| `currency` | `text` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED'))` |
| `subtotal` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `tax_amount` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `total` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `tax_account_id` | `uuid` |
| `journal_id` | `uuid` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, invoice_number)`

#### `bmk.ar_invoice_lines` — `drizzle/migrations/0005_bmk_ar.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `invoice_id` | `uuid NOT NULL` |
| `line_no` | `integer NOT NULL` |
| `account_id` | `uuid NOT NULL` |
| `description` | `text` |
| `amount` | `numeric(20,4) NOT NULL DEFAULT 0` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (invoice_id, line_no)`

#### `bmk.ap_invoices` — `drizzle/migrations/0006_bmk_ap.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `supplier_id` | `uuid NOT NULL` |
| `invoice_number` | `text NOT NULL` |
| `invoice_date` | `date NOT NULL` |
| `currency` | `text` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED'))` |
| `subtotal` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `tax_amount` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `total` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `tax_account_id` | `uuid` |
| `journal_id` | `uuid` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, supplier_id, invoice_number)`

#### `bmk.ap_invoice_lines` — `drizzle/migrations/0006_bmk_ap.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `invoice_id` | `uuid NOT NULL` |
| `line_no` | `integer NOT NULL` |
| `account_id` | `uuid NOT NULL` |
| `description` | `text` |
| `amount` | `numeric(20,4) NOT NULL DEFAULT 0` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (invoice_id, line_no)`

#### `bmk.cash_accounts` — `drizzle/migrations/0007_bmk_treasury.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `gl_account_id` | `uuid` |
| `currency` | `text` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.ar_receipts` — `drizzle/migrations/0007_bmk_treasury.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `customer_id` | `uuid NOT NULL` |
| `receipt_number` | `text NOT NULL` |
| `receipt_date` | `date NOT NULL` |
| `cash_account_id` | `uuid` |
| `currency` | `text` |
| `amount` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED'))` |
| `journal_id` | `uuid` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, receipt_number)`

#### `bmk.ar_receipt_allocations` — `drizzle/migrations/0007_bmk_treasury.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `receipt_id` | `uuid NOT NULL` |
| `invoice_id` | `uuid NOT NULL` |
| `amount` | `numeric(20,4) NOT NULL DEFAULT 0` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (receipt_id, invoice_id)`

#### `bmk.ap_payments` — `drizzle/migrations/0007_bmk_treasury.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `supplier_id` | `uuid NOT NULL` |
| `payment_number` | `text NOT NULL` |
| `payment_date` | `date NOT NULL` |
| `cash_account_id` | `uuid` |
| `currency` | `text` |
| `amount` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED'))` |
| `journal_id` | `uuid` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, payment_number)`

#### `bmk.ap_payment_allocations` — `drizzle/migrations/0007_bmk_treasury.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `payment_id` | `uuid NOT NULL` |
| `invoice_id` | `uuid NOT NULL` |
| `amount` | `numeric(20,4) NOT NULL DEFAULT 0` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (payment_id, invoice_id)`

#### `bmk.warehouses` — `drizzle/migrations/0008_bmk_inventory.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.items` — `drizzle/migrations/0008_bmk_inventory.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `sku` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `item_type` | `text NOT NULL DEFAULT 'GOODS' CHECK (item_type IN ('GOODS','SERVICE'))` |
| `tracked` | `boolean NOT NULL DEFAULT true` |
| `uom_id` | `uuid` |
| `inventory_account_id` | `uuid` |
| `cogs_account_id` | `uuid` |
| `revenue_account_id` | `uuid` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, sku)`
- `CONSTRAINT bmk_items_service_untracked CHECK (item_type = 'GOODS' OR tracked = false)`

#### `bmk.item_stock` — `drizzle/migrations/0008_bmk_inventory.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `item_id` | `uuid NOT NULL` |
| `warehouse_id` | `uuid NOT NULL` |
| `on_hand` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `avg_cost` | `numeric(20,4) NOT NULL DEFAULT 0` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (item_id, warehouse_id)`

#### `bmk.stock_movements` — `drizzle/migrations/0008_bmk_inventory.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `movement_number` | `text NOT NULL` |
| `movement_date` | `date NOT NULL` |
| `item_id` | `uuid NOT NULL` |
| `warehouse_id` | `uuid NOT NULL` |
| `movement_type` | `text NOT NULL CHECK (movement_type IN ('RECEIPT','ISSUE','ADJUST'))` |
| `quantity` | `numeric(20,4) NOT NULL` |
| `unit_cost` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `value` | `numeric(20,4) NOT NULL DEFAULT 0` |
| `offset_account_id` | `uuid` |
| `reference` | `text` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED'))` |
| `journal_id` | `uuid` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, movement_number)`

#### `bmk.modules` — `drizzle/migrations/0009_bmk_control_plane.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `code` | `text PRIMARY KEY` |
| `name` | `text NOT NULL` |
| `category` | `text NOT NULL DEFAULT 'general'` |
| `sort` | `int NOT NULL DEFAULT 0` |
| `active` | `boolean NOT NULL DEFAULT true` |

#### `bmk.platform_admins` — `drizzle/migrations/0009_bmk_control_plane.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `auth_user_id` | `uuid NOT NULL UNIQUE` |
| `display_name` | `text` |
| `active` | `boolean NOT NULL DEFAULT true` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.tenant_settings` — `drizzle/migrations/0009_bmk_control_plane.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid PRIMARY KEY` |
| `country_code` | `text` |
| `tax_regime` | `text` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.tenant_subscriptions` — `drizzle/migrations/0009_bmk_control_plane.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `starts_on` | `date NOT NULL` |
| `ends_on` | `date NOT NULL` |
| `status` | `text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','EXPIRED','CANCELLED'))` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.tenant_module_subscriptions` — `drizzle/migrations/0009_bmk_control_plane.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `module_code` | `text NOT NULL` |
| `enabled` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (tenant_id, module_code)`

#### `bmk.company_module_activations` — `drizzle/migrations/0009_bmk_control_plane.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `module_code` | `text NOT NULL` |
| `enabled` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (company_id, module_code)`

#### `bmk.admin_invites` — `drizzle/migrations/0009_bmk_control_plane.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `email` | `text NOT NULL` |
| `role_code` | `text NOT NULL` |
| `group_id` | `uuid` |
| `company_id` | `uuid` |
| `branch_id` | `uuid` |
| `claimed` | `boolean NOT NULL DEFAULT false` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.company_settings` — `drizzle/migrations/0011_bmk_company_settings.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid PRIMARY KEY` |
| `country_code` | `text` |
| `tax_regime` | `text` |
| `fiscal_calendar` | `text` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.workflow_definitions` — `drizzle/migrations/0014_bmk_workflow.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `module` | `text NOT NULL` |
| `doc_type` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, module, doc_type)`

#### `bmk.workflow_steps` — `drizzle/migrations/0014_bmk_workflow.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `workflow_id` | `uuid NOT NULL` |
| `step_no` | `int NOT NULL` |
| `name` | `text NOT NULL` |
| `approver_role` | `text NOT NULL` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (workflow_id, step_no)`

#### `bmk.workflow_instances` — `drizzle/migrations/0014_bmk_workflow.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `workflow_id` | `uuid NOT NULL` |
| `entity_type` | `text NOT NULL` |
| `entity_id` | `uuid NOT NULL` |
| `status` | `text NOT NULL DEFAULT 'IN_REVIEW' CHECK (status IN ('IN_REVIEW','APPROVED','REJECTED'))` |
| `current_step` | `int NOT NULL DEFAULT 1` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, entity_type, entity_id)`

#### `bmk.workflow_actions` — `drizzle/migrations/0014_bmk_workflow.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `instance_id` | `uuid NOT NULL` |
| `seq` | `int NOT NULL` |
| `step_no` | `int` |
| `action` | `text NOT NULL` |
| `actor` | `uuid` |
| `note` | `text` |
| `acted_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (instance_id, seq)`

#### `bmk.translations` — `drizzle/migrations/0019_bmk_bilingual_codes_numbering.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `entity_type` | `text NOT NULL` |
| `entity_id` | `uuid NOT NULL` |
| `lang` | `text NOT NULL` |
| `field` | `text NOT NULL DEFAULT 'name'` |
| `value` | `text NOT NULL` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (entity_type, entity_id, lang, field)`

#### `bmk.numbering_schemes` — `drizzle/migrations/0019_bmk_bilingual_codes_numbering.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid` |
| `entity_type` | `text NOT NULL` |
| `prefix` | `text NOT NULL DEFAULT ''` |
| `suffix` | `text NOT NULL DEFAULT ''` |
| `separator` | `text NOT NULL DEFAULT ''` |
| `pad` | `int NOT NULL DEFAULT 4` |
| `seq_next` | `bigint NOT NULL DEFAULT 1` |
| `active` | `boolean NOT NULL DEFAULT true` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.platform_settings` — `drizzle/migrations/0019_bmk_bilingual_codes_numbering.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `id` | `boolean PRIMARY KEY DEFAULT true` |
| `public_signup_enabled` | `boolean NOT NULL DEFAULT true` |
| `default_trial_days` | `int NOT NULL DEFAULT 90` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `CONSTRAINT platform_settings_singleton CHECK (id)`

#### `bmk.countries` — `drizzle/migrations/0020_bmk_reference_data.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `code` | `char(2) PRIMARY KEY` |
| `name_en` | `text NOT NULL` |
| `name_ar` | `text NOT NULL` |
| `default_currency` | `text` |
| `active` | `boolean NOT NULL DEFAULT true` |

#### `bmk.document_types` — `drizzle/migrations/0022_bmk_document_numbering.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name_en` | `text NOT NULL` |
| `name_ar` | `text NOT NULL` |
| `module` | `text NOT NULL DEFAULT 'gl'` |
| `active` | `boolean NOT NULL DEFAULT true` |

#### `bmk.document_sequences` — `drizzle/migrations/0022_bmk_document_numbering.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `doc_type` | `text NOT NULL` |
| `fiscal_year_id` | `uuid NOT NULL` |
| `prefix` | `text NOT NULL DEFAULT ''` |
| `separator` | `text NOT NULL DEFAULT '-'` |
| `pad` | `int NOT NULL DEFAULT 5` |
| `next_no` | `bigint NOT NULL DEFAULT 1` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (company_id, doc_type, fiscal_year_id)`

#### `bmk.clearings` — `drizzle/migrations/0023_bmk_open_items_clearing.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `cleared_on` | `date NOT NULL DEFAULT current_date` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.open_items` — `drizzle/migrations/0023_bmk_open_items_clearing.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `account_id` | `uuid NOT NULL` |
| `partner_type` | `text` |
| `partner_id` | `uuid` |
| `journal_id` | `uuid NOT NULL` |
| `line_no` | `int NOT NULL` |
| `entry_date` | `date NOT NULL` |
| `document_no` | `text` |
| `amount` | `numeric NOT NULL` |
| `currency` | `text` |
| `open` | `boolean NOT NULL DEFAULT true` |
| `clearing_id` | `uuid` |
| `cleared_at` | `timestamptz` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, journal_id, line_no)`

#### `bmk.ledgers` — `drizzle/migrations/0024_bmk_parallel_ledgers.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name_en` | `text NOT NULL` |
| `name_ar` | `text NOT NULL` |
| `accounting_principle` | `text` |
| `is_leading` | `boolean NOT NULL DEFAULT false` |
| `active` | `boolean NOT NULL DEFAULT true` |

#### `bmk.splitting_config` — `drizzle/migrations/0025_bmk_document_splitting.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `characteristic` | `text NOT NULL CHECK (characteristic IN ('profit_center','segment'))` |
| `zero_balance_account_id` | `uuid` |
| `mandatory` | `boolean NOT NULL DEFAULT true` |
| `active` | `boolean NOT NULL DEFAULT true` |

#### `bmk.budgets` — `drizzle/migrations/0029_bmk_budgeting.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `fiscal_year_id` | `uuid NOT NULL` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `ledger_id` | `uuid` |
| `version` | `int NOT NULL DEFAULT 1` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','ARCHIVED'))` |
| `currency` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, fiscal_year_id, code, version)`

#### `bmk.budget_lines` — `drizzle/migrations/0029_bmk_budgeting.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `budget_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `account_id` | `uuid NOT NULL` |
| `period_id` | `uuid` |
| `cost_center_id` | `uuid` |
| `profit_center_id` | `uuid` |
| `segment` | `text` |
| `amount` | `numeric NOT NULL DEFAULT 0` |

#### `bmk.asset_categories` — `drizzle/migrations/0030_bmk_fixed_assets.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `asset_account_id` | `uuid` |
| `accum_depr_account_id` | `uuid` |
| `depr_expense_account_id` | `uuid` |
| `method` | `text NOT NULL DEFAULT 'STRAIGHT_LINE' CHECK (method IN ('STRAIGHT_LINE','DECLINING'))` |
| `useful_life_months` | `int NOT NULL DEFAULT 60` |
| `salvage_pct` | `numeric NOT NULL DEFAULT 0` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.fixed_assets` — `drizzle/migrations/0030_bmk_fixed_assets.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `category_id` | `uuid NOT NULL` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `display_code` | `text` |
| `acquisition_date` | `date NOT NULL` |
| `cost` | `numeric NOT NULL` |
| `salvage_value` | `numeric NOT NULL DEFAULT 0` |
| `useful_life_months` | `int NOT NULL` |
| `method` | `text NOT NULL DEFAULT 'STRAIGHT_LINE'` |
| `accumulated_depreciation` | `numeric NOT NULL DEFAULT 0` |
| `status` | `text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISPOSED','FULLY_DEPRECIATED'))` |
| `cost_center_id` | `uuid` |
| `profit_center_id` | `uuid` |
| `segment` | `text` |
| `disposed_date` | `date` |
| `disposal_proceeds` | `numeric` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.depreciation_runs` — `drizzle/migrations/0030_bmk_fixed_assets.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `asset_id` | `uuid NOT NULL` |
| `period_id` | `uuid NOT NULL` |
| `run_date` | `date NOT NULL` |
| `amount` | `numeric NOT NULL` |
| `journal_id` | `uuid` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (asset_id, period_id)`

#### `bmk.leases` — `drizzle/migrations/0031_bmk_leases_ifrs16.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `display_code` | `text` |
| `lessor` | `text` |
| `commencement_date` | `date NOT NULL` |
| `term_months` | `int NOT NULL` |
| `payment_amount` | `numeric NOT NULL` |
| `payment_freq_months` | `int NOT NULL DEFAULT 1` |
| `annual_rate` | `numeric NOT NULL DEFAULT 0` |
| `rou_asset` | `numeric NOT NULL DEFAULT 0` |
| `lease_liability` | `numeric NOT NULL DEFAULT 0` |
| `rou_asset_account_id` | `uuid` |
| `lease_liability_account_id` | `uuid` |
| `interest_expense_account_id` | `uuid` |
| `amortization_expense_account_id` | `uuid` |
| `cost_center_id` | `uuid` |
| `profit_center_id` | `uuid` |
| `segment` | `text` |
| `status` | `text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','TERMINATED'))` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.lease_schedule` — `drizzle/migrations/0031_bmk_leases_ifrs16.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `lease_id` | `uuid NOT NULL` |
| `period_no` | `int NOT NULL` |
| `due_date` | `date NOT NULL` |
| `opening_liability` | `numeric NOT NULL` |
| `payment` | `numeric NOT NULL` |
| `interest` | `numeric NOT NULL` |
| `principal` | `numeric NOT NULL` |
| `closing_liability` | `numeric NOT NULL` |
| `rou_amortization` | `numeric NOT NULL` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (lease_id, period_no)`

#### `bmk.lease_postings` — `drizzle/migrations/0031_bmk_leases_ifrs16.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `lease_id` | `uuid NOT NULL` |
| `period_id` | `uuid NOT NULL` |
| `schedule_period_no` | `int` |
| `journal_id` | `uuid` |
| `interest` | `numeric` |
| `amortization` | `numeric` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (lease_id, period_id)`

#### `bmk.recurring_journals` — `drizzle/migrations/0034_bmk_recurring_journals.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `description` | `text` |
| `frequency` | `text NOT NULL DEFAULT 'MONTHLY' CHECK (frequency IN ('MONTHLY','QUARTERLY','YEARLY'))` |
| `next_run` | `date` |
| `template` | `jsonb NOT NULL DEFAULT '[]'::jsonb` |
| `active` | `boolean NOT NULL DEFAULT true` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.recurring_runs` — `drizzle/migrations/0034_bmk_recurring_journals.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `recurring_id` | `uuid NOT NULL` |
| `period_id` | `uuid NOT NULL` |
| `run_date` | `date NOT NULL` |
| `journal_id` | `uuid` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (recurring_id, period_id)`

#### `bmk.allocation_rules` — `drizzle/migrations/0035_bmk_cost_allocations.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `source_account_id` | `uuid NOT NULL` |
| `source_cost_center_id` | `uuid` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.allocation_targets` — `drizzle/migrations/0035_bmk_cost_allocations.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `rule_id` | `uuid NOT NULL` |
| `target_cost_center_id` | `uuid NOT NULL` |
| `pct` | `numeric NOT NULL` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (rule_id, target_cost_center_id)`

#### `bmk.allocation_runs` — `drizzle/migrations/0035_bmk_cost_allocations.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `rule_id` | `uuid NOT NULL` |
| `period_id` | `uuid NOT NULL` |
| `run_date` | `date NOT NULL` |
| `amount` | `numeric` |
| `journal_id` | `uuid` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (rule_id, period_id)`

#### `bmk.purchase_orders` — `drizzle/migrations/0036_bmk_procurement.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `po_number` | `text NOT NULL` |
| `display_code` | `text` |
| `supplier_id` | `uuid NOT NULL` |
| `order_date` | `date NOT NULL` |
| `currency` | `text` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','RECEIVED','INVOICED','CLOSED','CANCELLED'))` |
| `subtotal` | `numeric NOT NULL DEFAULT 0` |
| `tax_amount` | `numeric NOT NULL DEFAULT 0` |
| `total` | `numeric NOT NULL DEFAULT 0` |
| `notes` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, po_number)`

#### `bmk.purchase_order_lines` — `drizzle/migrations/0036_bmk_procurement.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `po_id` | `uuid NOT NULL` |
| `line_no` | `int NOT NULL` |
| `item_id` | `uuid` |
| `description` | `text` |
| `quantity` | `numeric NOT NULL` |
| `unit_price` | `numeric NOT NULL` |
| `line_amount` | `numeric NOT NULL DEFAULT 0` |
| `expense_account_id` | `uuid` |
| `tax_code_id` | `uuid` |
| `received_qty` | `numeric NOT NULL DEFAULT 0` |
| `invoiced_qty` | `numeric NOT NULL DEFAULT 0` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (po_id, line_no)`

#### `bmk.goods_receipts` — `drizzle/migrations/0036_bmk_procurement.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `po_id` | `uuid NOT NULL` |
| `receipt_number` | `text` |
| `receipt_date` | `date NOT NULL` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.goods_receipt_lines` — `drizzle/migrations/0036_bmk_procurement.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `receipt_id` | `uuid NOT NULL` |
| `po_line_id` | `uuid NOT NULL` |
| `item_id` | `uuid` |
| `warehouse_id` | `uuid` |
| `quantity` | `numeric NOT NULL` |
| `unit_cost` | `numeric NOT NULL DEFAULT 0` |
| `stock_movement_id` | `uuid` |

#### `bmk.sales_orders` — `drizzle/migrations/0037_bmk_sales.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `so_number` | `text NOT NULL` |
| `display_code` | `text` |
| `customer_id` | `uuid NOT NULL` |
| `order_date` | `date NOT NULL` |
| `currency` | `text` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','CONFIRMED','DELIVERED','INVOICED','CLOSED','CANCELLED'))` |
| `subtotal` | `numeric NOT NULL DEFAULT 0` |
| `tax_amount` | `numeric NOT NULL DEFAULT 0` |
| `total` | `numeric NOT NULL DEFAULT 0` |
| `notes` | `text` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, so_number)`

#### `bmk.sales_order_lines` — `drizzle/migrations/0037_bmk_sales.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `so_id` | `uuid NOT NULL` |
| `line_no` | `int NOT NULL` |
| `item_id` | `uuid` |
| `description` | `text` |
| `quantity` | `numeric NOT NULL` |
| `unit_price` | `numeric NOT NULL` |
| `line_amount` | `numeric NOT NULL DEFAULT 0` |
| `revenue_account_id` | `uuid` |
| `tax_code_id` | `uuid` |
| `delivered_qty` | `numeric NOT NULL DEFAULT 0` |
| `invoiced_qty` | `numeric NOT NULL DEFAULT 0` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (so_id, line_no)`

#### `bmk.deliveries` — `drizzle/migrations/0037_bmk_sales.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `so_id` | `uuid NOT NULL` |
| `delivery_number` | `text` |
| `delivery_date` | `date NOT NULL` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.delivery_lines` — `drizzle/migrations/0037_bmk_sales.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `delivery_id` | `uuid NOT NULL` |
| `so_line_id` | `uuid NOT NULL` |
| `item_id` | `uuid` |
| `warehouse_id` | `uuid` |
| `quantity` | `numeric NOT NULL` |
| `stock_movement_id` | `uuid` |

#### `bmk.platform_lock` — `drizzle/migrations/0038_bmk_security_hardening.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `singleton` | `boolean PRIMARY KEY DEFAULT true CHECK (singleton)` |
| `locked` | `boolean NOT NULL DEFAULT false` |
| `locked_at` | `timestamptz` |

#### `bmk.academic_years` — `drizzle/migrations/0044_bmk_education_core.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `starts_on` | `date` |
| `ends_on` | `date` |
| `is_current` | `boolean NOT NULL DEFAULT false` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.academic_terms` — `drizzle/migrations/0044_bmk_education_core.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `academic_year_id` | `uuid NOT NULL` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `starts_on` | `date` |
| `ends_on` | `date` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (academic_year_id, code)`

#### `bmk.grade_levels` — `drizzle/migrations/0044_bmk_education_core.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `sort` | `int NOT NULL DEFAULT 0` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.sections` — `drizzle/migrations/0044_bmk_education_core.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `academic_year_id` | `uuid NOT NULL` |
| `grade_level_id` | `uuid NOT NULL` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `capacity` | `int NOT NULL DEFAULT 0` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (academic_year_id, grade_level_id, code)`

#### `bmk.students` — `drizzle/migrations/0044_bmk_education_core.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `student_no` | `text NOT NULL` |
| `display_code` | `text` |
| `name` | `text NOT NULL` |
| `dob` | `date` |
| `gender` | `text` |
| `national_id` | `text` |
| `customer_id` | `uuid` |
| `status` | `text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE','GRADUATED','WITHDRAWN'))` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, student_no)`

#### `bmk.guardians` — `drizzle/migrations/0044_bmk_education_core.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `phone` | `text` |
| `email` | `text` |
| `national_id` | `text` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.student_guardians` — `drizzle/migrations/0044_bmk_education_core.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `student_id` | `uuid NOT NULL` |
| `guardian_id` | `uuid NOT NULL` |
| `relationship` | `text` |
| `is_primary` | `boolean NOT NULL DEFAULT false` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (student_id, guardian_id)`

#### `bmk.enrollments` — `drizzle/migrations/0044_bmk_education_core.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `student_id` | `uuid NOT NULL` |
| `academic_year_id` | `uuid NOT NULL` |
| `grade_level_id` | `uuid NOT NULL` |
| `section_id` | `uuid` |
| `status` | `text NOT NULL DEFAULT 'ENROLLED' CHECK (status IN ('ENROLLED','PROMOTED','REPEATED','TRANSFERRED','WITHDRAWN'))` |
| `enrolled_on` | `date NOT NULL DEFAULT current_date` |
| `created_by` | `uuid` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (student_id, academic_year_id)`

#### `bmk.fee_items` — `drizzle/migrations/0045_bmk_education_fees_promotion.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `amount` | `numeric NOT NULL DEFAULT 0` |
| `revenue_account_id` | `uuid` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.student_fees` — `drizzle/migrations/0045_bmk_education_fees_promotion.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `student_id` | `uuid NOT NULL` |
| `academic_year_id` | `uuid` |
| `fee_item_id` | `uuid NOT NULL` |
| `amount` | `numeric NOT NULL` |
| `due_date` | `date` |
| `status` | `text NOT NULL DEFAULT 'BILLED' CHECK (status IN ('BILLED','CANCELLED'))` |
| `ar_invoice_id` | `uuid` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.subjects` — `drizzle/migrations/0046_bmk_education_assessment.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `grade_level_id` | `uuid` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.assessments` — `drizzle/migrations/0046_bmk_education_assessment.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `academic_year_id` | `uuid` |
| `term_id` | `uuid` |
| `grade_level_id` | `uuid` |
| `subject_id` | `uuid NOT NULL` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `max_marks` | `numeric NOT NULL DEFAULT 100` |
| `weight` | `numeric NOT NULL DEFAULT 1` |
| `assessment_date` | `date` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','PUBLISHED'))` |
| `approved_by` | `uuid` |
| `approved_at` | `timestamptz` |
| `published_by` | `uuid` |
| `published_at` | `timestamptz` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.student_results` — `drizzle/migrations/0046_bmk_education_assessment.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `assessment_id` | `uuid NOT NULL` |
| `student_id` | `uuid NOT NULL` |
| `marks` | `numeric` |
| `grade` | `text` |
| `entered_by` | `uuid` |
| `entered_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (assessment_id, student_id)`

#### `bmk.result_audit` — `drizzle/migrations/0046_bmk_education_assessment.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `student_result_id` | `uuid NOT NULL` |
| `assessment_id` | `uuid` |
| `student_id` | `uuid` |
| `old_marks` | `numeric` |
| `new_marks` | `numeric` |
| `changed_by` | `uuid` |
| `changed_at` | `timestamptz NOT NULL DEFAULT now()` |
| `reason` | `text` |

#### `bmk.teachers` — `drizzle/migrations/0047_bmk_education_timetable_attendance.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `email` | `text` |
| `phone` | `text` |
| `user_id` | `uuid` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.rooms` — `drizzle/migrations/0047_bmk_education_timetable_attendance.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `name` | `text NOT NULL` |
| `capacity` | `int NOT NULL DEFAULT 0` |
| `active` | `boolean NOT NULL DEFAULT true` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id, code)`

#### `bmk.timetable_slots` — `drizzle/migrations/0047_bmk_education_timetable_attendance.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `academic_year_id` | `uuid NOT NULL` |
| `term_id` | `uuid` |
| `section_id` | `uuid NOT NULL` |
| `subject_id` | `uuid` |
| `teacher_id` | `uuid` |
| `room_id` | `uuid` |
| `day_of_week` | `int NOT NULL CHECK (day_of_week BETWEEN 0 AND 6)` |
| `start_time` | `time NOT NULL` |
| `end_time` | `time NOT NULL CHECK (end_time > start_time)` |
| `created_by` | `uuid` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

#### `bmk.attendance` — `drizzle/migrations/0047_bmk_education_timetable_attendance.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `section_id` | `uuid NOT NULL` |
| `student_id` | `uuid NOT NULL` |
| `attendance_date` | `date NOT NULL` |
| `status` | `text NOT NULL DEFAULT 'PRESENT' CHECK (status IN ('PRESENT','ABSENT','LATE','EXCUSED'))` |
| `note` | `text` |
| `recorded_by` | `uuid` |
| `recorded_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (section_id, student_id, attendance_date)`

#### `bmk.fx_revaluation_runs` — `drizzle/migrations/0048_bmk_fx_revaluation_workflow.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `display_code` | `text NOT NULL` |
| `cash_account_id` | `uuid NOT NULL` |
| `account_id` | `uuid NOT NULL` |
| `currency` | `text NOT NULL` |
| `as_of` | `date NOT NULL` |
| `period_id` | `uuid NOT NULL` |
| `gain_account_id` | `uuid NOT NULL` |
| `loss_account_id` | `uuid NOT NULL` |
| `snapshot` | `jsonb NOT NULL` |
| `status` | `text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','APPROVED','POSTED','CANCELLED'))` |
| `prepared_by` | `uuid NOT NULL` |
| `prepared_at` | `timestamptz NOT NULL DEFAULT now()` |
| `approved_by` | `uuid` |
| `approved_at` | `timestamptz` |
| `posted_by` | `uuid` |
| `posted_at` | `timestamptz` |
| `journal_id` | `uuid UNIQUE` |
| `cancelled_by` | `uuid` |
| `cancelled_at` | `timestamptz` |
| `cancel_reason` | `text` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (company_id,code)`

#### `bmk.period_close_cases` — `drizzle/migrations/0049_bmk_period_close_readiness.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `code` | `text NOT NULL` |
| `display_code` | `text NOT NULL` |
| `period_id` | `uuid NOT NULL` |
| `status` | `text NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','REVIEWED'))` |
| `prepared_by` | `uuid NOT NULL` |
| `prepared_at` | `timestamptz NOT NULL DEFAULT now()` |
| `reviewed_by` | `uuid` |
| `reviewed_at` | `timestamptz` |
| `reviewed_snapshot` | `jsonb` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE(company_id,code)`

#### `bmk.period_close_tasks` — `drizzle/migrations/0049_bmk_period_close_readiness.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `case_id` | `uuid NOT NULL` |
| `task_code` | `text NOT NULL` |
| `evidence` | `text` |
| `attested_by` | `uuid` |
| `attested_at` | `timestamptz` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY(case_id,task_code)`

#### `bmk.lease_posting_requests` — `drizzle/migrations/0060_p0_finance_security_hardening.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `lease_id` | `uuid NOT NULL REFERENCES bmk.leases(id) ON DELETE RESTRICT` |
| `period_id` | `uuid NOT NULL` |
| `schedule_period_no` | `int NOT NULL` |
| `cash_account_id` | `uuid` |
| `snapshot` | `jsonb NOT NULL` |
| `status` | `text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','APPROVED','REJECTED','POSTED','CANCELLED'))` |
| `requested_by` | `uuid NOT NULL` |
| `requested_at` | `timestamptz NOT NULL DEFAULT now()` |
| `approved_by` | `uuid` |
| `approved_at` | `timestamptz` |
| `rejected_by` | `uuid` |
| `rejected_at` | `timestamptz` |
| `rejection_reason` | `text` |
| `posted_by` | `uuid` |
| `posted_at` | `timestamptz` |
| `journal_id` | `uuid UNIQUE` |
| `cancelled_by` | `uuid` |
| `cancelled_at` | `timestamptz` |
| `cancellation_reason` | `text` |

قيود على مستوى الجدول / Table-level constraints:

- `CONSTRAINT lease_posting_requests_period_fkey FOREIGN KEY (tenant_id, company_id, period_id) REFERENCES bmk.fiscal_periods(tenant_id, company_id, id) ON DELETE RESTRICT`

#### `bmk.stock_transfers` — `drizzle/migrations/0062_bmk_inventory_transfers.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `company_id` | `uuid NOT NULL` |
| `id` | `uuid PRIMARY KEY DEFAULT gen_random_uuid()` |
| `branch_id` | `uuid` |
| `transfer_number` | `text NOT NULL` |
| `request_key` | `uuid NOT NULL` |
| `transfer_date` | `date NOT NULL` |
| `item_id` | `uuid NOT NULL` |
| `from_warehouse_id` | `uuid NOT NULL` |
| `to_warehouse_id` | `uuid NOT NULL` |
| `quantity` | `numeric(20,4) NOT NULL CHECK (quantity > 0)` |
| `reference` | `text` |
| `status` | `text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','POSTED'))` |
| `created_by` | `uuid NOT NULL` |
| `approved_by` | `uuid` |
| `posted_by` | `uuid` |
| `source_movement_id` | `uuid` |
| `destination_movement_id` | `uuid` |
| `journal_id` | `uuid` |
| `value` | `numeric(20,4) NOT NULL DEFAULT 0 CHECK (value >= 0)` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |

قيود على مستوى الجدول / Table-level constraints:

- `UNIQUE (tenant_id, company_id, transfer_number)`
- `UNIQUE (tenant_id, company_id, request_key)`
- `CHECK (from_warehouse_id <> to_warehouse_id)`
- `CHECK (approved_by IS NULL OR approved_by <> created_by)`
- `CHECK (posted_by IS NULL OR (posted_by <> created_by AND posted_by <> approved_by))`
- `CHECK ((status = 'DRAFT' AND approved_by IS NULL AND posted_by IS NULL AND journal_id IS NULL AND source_movement_id IS NULL AND destination_movement_id IS NULL) OR (status = 'APPROVED' AND approved_by IS NOT NULL AND posted_by IS NULL AND journal_id IS NULL AND source_movement_id IS NULL AND destination_movement_id IS NULL) OR (status = 'POSTED' AND approved_by IS NOT NULL AND posted_by IS NOT NULL AND journal_id IS NOT NULL AND source_movement_id IS NOT NULL AND destination_movement_id IS NOT NULL))`

#### `bmk.setup_drafts` — `drizzle/migrations/0064_bmk_setup_drafts.sql`

| العمود / Column | التعريف كما في المصدر / Definition as in source |
|---|---|
| `tenant_id` | `uuid NOT NULL` |
| `id` | `uuid NOT NULL DEFAULT gen_random_uuid()` |
| `owner_id` | `uuid NOT NULL` |
| `payload` | `jsonb NOT NULL` |
| `version` | `integer NOT NULL DEFAULT 1 CHECK (version > 0)` |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` |
| `expires_at` | `timestamptz NOT NULL DEFAULT (now() + interval '30 days')` |

قيود على مستوى الجدول / Table-level constraints:

- `PRIMARY KEY (tenant_id, id)`
- `FOREIGN KEY (tenant_id, owner_id) REFERENCES bmk.tenant_memberships (tenant_id, user_id) ON DELETE CASCADE`
- `CHECK (jsonb_typeof(payload) = 'object')`
- `CHECK (octet_length(payload::text) <= 65536)`

## 2) كتالوج RPC / RPC catalogue — `src/lib/bmk/contract.ts`

| # | RPC | عدد الوسائط / Args | الوسائط (الاسم:النوع) / Arguments (name:type) |
|---:|---|---:|---|
| 1 | `bmk_add_platform_admin` | 2 | `p_auth_user_id:uuid, p_display_name:text` |
| 2 | `bmk_allocation_workspace` | 2 | `t:uuid, c:uuid` |
| 3 | `bmk_ap_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 4 | `bmk_approve_assessment` | 3 | `t:uuid, c:uuid, p_assessment:uuid` |
| 5 | `bmk_approve_po` | 4 | `t:uuid, c:uuid, b:uuid, p_po:uuid` |
| 6 | `bmk_ar_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 7 | `bmk_assessment_results` | 3 | `t:uuid, c:uuid, p_assessment:uuid` |
| 8 | `bmk_assets_workspace` | 2 | `t:uuid, c:uuid` |
| 9 | `bmk_balances_by_dimension` | 5 | `t:uuid, c:uuid, p_from:date, p_to:date, p_dim:text` |
| 10 | `bmk_bill_student_fee` | 12 | `t:uuid, c:uuid, b:uuid, p_student:uuid, p_year:uuid, p_fee_item:uuid, p_amount:numeric, p_invoice_number:text, p_invoice_date:date, p_due_date:date, p_tax_account:uuid, p_tax_amount:numeric` |
| 11 | `bmk_budget_vs_actual` | 5 | `t:uuid, c:uuid, p_budget_id:uuid, p_from:date, p_to:date` |
| 12 | `bmk_budget_workspace` | 3 | `t:uuid, c:uuid, p_fiscal_year_id:uuid` |
| 13 | `bmk_calc_tax` | 4 | `t:uuid, c:uuid, p_code:text, p_base:numeric` |
| 14 | `bmk_cash_flow_statement` | 4 | `t:uuid, c:uuid, p_from:date, p_to:date` |
| 15 | `bmk_chart_workspace` | 2 | `t:uuid, c:uuid` |
| 16 | `bmk_check_splitting` | 3 | `t:uuid, c:uuid, p_je:uuid` |
| 17 | `bmk_claim_invite` | 0 | `—` |
| 18 | `bmk_claim_platform_admin` | 1 | `p_display_name:text` |
| 19 | `bmk_clear_items` | 3 | `t:uuid, c:uuid, p_item_ids:uuid[]` |
| 20 | `bmk_close_fiscal_year` | 5 | `t:uuid, c:uuid, p_fiscal_year_id:uuid, p_retained_earnings_account_id:uuid, p_next_fiscal_year_id:uuid` |
| 21 | `bmk_company_settings_get` | 2 | `t:uuid, c:uuid` |
| 22 | `bmk_confirm_so` | 4 | `t:uuid, c:uuid, b:uuid, p_so:uuid` |
| 23 | `bmk_create_journal` | 8 | `t:uuid, c:uuid, b:uuid, period:uuid, entry_day:date, memo:text, request_id:uuid, lines:jsonb` |
| 24 | `bmk_create_reversal` | 8 | `t:uuid, c:uuid, b:uuid, original_id:uuid, period:uuid, entry_day:date, reason:text, request_id:uuid` |
| 25 | `bmk_create_stock_movement` | 12 | `t:uuid, c:uuid, b:uuid, p_item_id:uuid, p_warehouse_id:uuid, p_date:date, p_type:text, p_quantity:numeric, p_unit_cost:numeric, p_offset_account_id:uuid, p_number:text, p_reference:text` |
| 26 | `bmk_deliver_so` | 7 | `t:uuid, c:uuid, b:uuid, p_so:uuid, p_delivery_date:date, p_cogs_account:uuid, p_lines:jsonb` |
| 27 | `bmk_dispose_asset` | 8 | `t:uuid, c:uuid, p_asset_id:uuid, p_date:date, p_proceeds:numeric, p_cash_account:uuid, p_gain_loss_account:uuid, p_period_id:uuid` |
| 28 | `bmk_education_workspace` | 2 | `t:uuid, c:uuid` |
| 29 | `bmk_enroll_student` | 7 | `t:uuid, c:uuid, p_student:uuid, p_year:uuid, p_grade:uuid, p_section:uuid, p_enrolled_on:date` |
| 30 | `bmk_enter_opening_balances` | 5 | `t:uuid, c:uuid, p_fiscal_year_id:uuid, p_as_of:date, p_lines:jsonb` |
| 31 | `bmk_enter_result` | 6 | `t:uuid, c:uuid, p_assessment:uuid, p_student:uuid, p_marks:numeric, p_reason:text` |
| 32 | `bmk_fees_workspace` | 2 | `t:uuid, c:uuid` |
| 33 | `bmk_financial_statements` | 4 | `t:uuid, c:uuid, p_from:date, p_to:date` |
| 34 | `bmk_fx_revalue` | 10 | `t:uuid, c:uuid, b:uuid, p_monetary_account:uuid, p_foreign_amount:numeric, p_old_rate:numeric, p_new_rate:numeric, p_as_of:date, p_gain_account:uuid, p_loss_account:uuid` |
| 35 | `bmk_fx_revaluation_action` | 5 | `t:uuid, c:uuid, p_run:uuid, p_action:text, p_reason:text` |
| 36 | `bmk_fx_revaluation_workspace` | 2 | `t:uuid, c:uuid` |
| 37 | `bmk_fx_workspace` | 2 | `t:uuid, c:uuid` |
| 38 | `bmk_prepare_fx_revaluation` | 6 | `t:uuid, c:uuid, p_cash_account:uuid, p_as_of:date, p_gain_account:uuid, p_loss_account:uuid` |
| 39 | `bmk_general_ledger` | 4 | `t:uuid, c:uuid, b:uuid, period:uuid` |
| 40 | `bmk_group_add_trial_modules` | 2 | `t:uuid, p_modules:text[]` |
| 41 | `bmk_group_consolidated_tb` | 4 | `t:uuid, p_group_id:uuid, p_from:date, p_to:date` |
| 42 | `bmk_group_create_company` | 7 | `t:uuid, p_group_id:uuid, p_code:text, p_name:text, p_currency:text, p_branch_code:text, p_branch_name:text` |
| 43 | `bmk_group_overview` | 1 | `t:uuid` |
| 44 | `bmk_inventory_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 45 | `bmk_stock_transfers_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 46 | `bmk_create_stock_transfer` | 11 | `t:uuid, c:uuid, b:uuid, p_item_id:uuid, p_from_warehouse_id:uuid, p_to_warehouse_id:uuid, p_date:date, p_quantity:numeric, p_number:text, p_reference:text, p_request_key:uuid` |
| 47 | `bmk_approve_stock_transfer` | 4 | `t:uuid, c:uuid, b:uuid, p_transfer_id:uuid` |
| 48 | `bmk_post_stock_transfer` | 4 | `t:uuid, c:uuid, b:uuid, p_transfer_id:uuid` |
| 49 | `bmk_invite_admin` | 4 | `t:uuid, p_email:text, p_role:text, p_company_id:uuid` |
| 50 | `bmk_invoice_po` | 10 | `t:uuid, c:uuid, b:uuid, p_po:uuid, p_invoice_number:text, p_invoice_date:date, p_tax_account:uuid, p_tax_amount:numeric, p_grni_account:uuid, p_lines:jsonb` |
| 51 | `bmk_invoice_so` | 9 | `t:uuid, c:uuid, b:uuid, p_so:uuid, p_invoice_number:text, p_invoice_date:date, p_tax_account:uuid, p_tax_amount:numeric, p_lines:jsonb` |
| 52 | `bmk_journal_workspace` | 7 | `t:uuid, c:uuid, b:uuid, period:uuid, after_date:date, after_id:uuid, page_size:integer` |
| 53 | `bmk_lease_schedule` | 3 | `t:uuid, c:uuid, p_lease:uuid` |
| 54 | `bmk_leases_workspace` | 2 | `t:uuid, c:uuid` |
| 55 | `bmk_lease_posting_workspace` | 2 | `t:uuid, c:uuid` |
| 56 | `bmk_request_lease_period` | 5 | `t:uuid, c:uuid, p_lease:uuid, p_period_id:uuid, p_cash_account:uuid` |
| 57 | `bmk_action_lease_posting_request` | 5 | `t:uuid, c:uuid, p_request:uuid, p_action:text, p_reason:text` |
| 58 | `bmk_ledgers_workspace` | 2 | `t:uuid, c:uuid` |
| 59 | `bmk_link_guardian` | 6 | `t:uuid, c:uuid, p_student:uuid, p_guardian:uuid, p_relationship:text, p_is_primary:boolean` |
| 60 | `bmk_masterdata_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 61 | `bmk_module_catalog` | 1 | `t:uuid` |
| 62 | `bmk_my_entitlements` | 2 | `t:uuid, c:uuid` |
| 63 | `bmk_numbering_workspace` | 2 | `t:uuid, c:uuid` |
| 64 | `bmk_open_items_workspace` | 4 | `t:uuid, c:uuid, p_account_id:uuid, p_only_open:boolean` |
| 65 | `bmk_partners_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 66 | `bmk_attest_period_close_task` | 5 | `t:uuid, c:uuid, p_case:uuid, p_task:text, p_evidence:text` |
| 67 | `bmk_period_close_workspace` | 3 | `t:uuid, c:uuid, p_period:uuid` |
| 68 | `bmk_review_period_close` | 3 | `t:uuid, c:uuid, p_case:uuid` |
| 69 | `bmk_start_period_close` | 3 | `t:uuid, c:uuid, p_period:uuid` |
| 70 | `bmk_platform_overview` | 0 | `—` |
| 71 | `bmk_post_ap_invoice` | 4 | `t:uuid, c:uuid, b:uuid, p_invoice_id:uuid` |
| 72 | `bmk_post_ap_payment` | 4 | `t:uuid, c:uuid, b:uuid, p_id:uuid` |
| 73 | `bmk_post_ar_invoice` | 4 | `t:uuid, c:uuid, b:uuid, p_invoice_id:uuid` |
| 74 | `bmk_post_ar_receipt` | 4 | `t:uuid, c:uuid, b:uuid, p_id:uuid` |
| 75 | `bmk_post_lease_period` | 5 | `t:uuid, c:uuid, p_lease:uuid, p_period_id:uuid, p_cash_account:uuid` |
| 76 | `bmk_post_stock_movement` | 4 | `t:uuid, c:uuid, b:uuid, p_id:uuid` |
| 77 | `bmk_procurement_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 78 | `bmk_promote_students` | 5 | `t:uuid, c:uuid, p_from_year:uuid, p_to_year:uuid, p_rows:jsonb` |
| 79 | `bmk_provision_company` | 10 | `tenant_code:text, tenant_name:text, group_code:text, group_name:text, company_code:text, company_name:text, base_currency:text, branch_code:text, branch_name:text, display_name:text` |
| 80 | `bmk_provision_tenant` | 9 | `p_tenant_code:text, p_tenant_name:text, p_group_code:text, p_group_name:text, p_country:text, p_starts_on:date, p_ends_on:date, p_modules:text[], p_admin_email:text` |
| 81 | `bmk_public_signup_enabled` | 0 | `—` |
| 82 | `bmk_publish_assessment` | 3 | `t:uuid, c:uuid, p_assessment:uuid` |
| 83 | `bmk_receive_po` | 7 | `t:uuid, c:uuid, b:uuid, p_po:uuid, p_receipt_date:date, p_grni_account:uuid, p_lines:jsonb` |
| 84 | `bmk_record_attendance` | 5 | `t:uuid, c:uuid, p_section:uuid, p_date:date, p_rows:jsonb` |
| 85 | `bmk_recurring_workspace` | 2 | `t:uuid, c:uuid` |
| 86 | `bmk_reference_lists` | 0 | `—` |
| 87 | `bmk_renew_subscription` | 3 | `p_tenant_id:uuid, p_starts_on:date, p_ends_on:date` |
| 88 | `bmk_run_allocation` | 4 | `t:uuid, c:uuid, p_rule:uuid, p_period_id:uuid` |
| 89 | `bmk_run_depreciation` | 3 | `t:uuid, c:uuid, p_period_id:uuid` |
| 90 | `bmk_run_recurring` | 4 | `t:uuid, c:uuid, p_recurring:uuid, p_period_id:uuid` |
| 91 | `bmk_sales_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 92 | `bmk_save_academic_year` | 11 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_name_ar:text, p_name_en:text, p_starts:date, p_ends:date, p_is_current:boolean, p_active:boolean` |
| 93 | `bmk_save_account` | 8 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_parent_id:uuid, p_category:text, p_active:boolean` |
| 94 | `bmk_save_allocation` | 9 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_source_account:uuid, p_source_cc:uuid, p_targets:jsonb, p_active:boolean` |
| 95 | `bmk_save_ap_invoice` | 11 | `t:uuid, c:uuid, b:uuid, p_id:uuid, p_supplier_id:uuid, p_number:text, p_date:date, p_currency:text, p_tax_account_id:uuid, p_tax_amount:numeric, p_lines:jsonb` |
| 96 | `bmk_save_ap_payment` | 11 | `t:uuid, c:uuid, b:uuid, p_id:uuid, p_supplier_id:uuid, p_number:text, p_date:date, p_cash_account_id:uuid, p_currency:text, p_amount:numeric, p_allocations:jsonb` |
| 97 | `bmk_save_ar_invoice` | 11 | `t:uuid, c:uuid, b:uuid, p_id:uuid, p_customer_id:uuid, p_number:text, p_date:date, p_currency:text, p_tax_account_id:uuid, p_tax_amount:numeric, p_lines:jsonb` |
| 98 | `bmk_save_ar_receipt` | 11 | `t:uuid, c:uuid, b:uuid, p_id:uuid, p_customer_id:uuid, p_number:text, p_date:date, p_cash_account_id:uuid, p_currency:text, p_amount:numeric, p_allocations:jsonb` |
| 99 | `bmk_save_assessment` | 12 | `t:uuid, c:uuid, p_id:uuid, p_year:uuid, p_term:uuid, p_grade:uuid, p_subject:uuid, p_code:text, p_name:text, p_max_marks:numeric, p_weight:numeric, p_date:date` |
| 100 | `bmk_save_asset` | 15 | `t:uuid, c:uuid, p_id:uuid, p_category_id:uuid, p_code:text, p_name:text, p_name_ar:text, p_name_en:text, p_acq_date:date, p_cost:numeric, p_salvage:numeric, p_useful_life_months:integer, p_cost_center:uuid, p_profit_center:uuid, p_segment:text` |
| 101 | `bmk_save_asset_category` | 12 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_asset_acct:uuid, p_accum_acct:uuid, p_expense_acct:uuid, p_method:text, p_useful_life_months:integer, p_salvage_pct:numeric, p_active:boolean` |
| 102 | `bmk_save_budget` | 11 | `t:uuid, c:uuid, p_id:uuid, p_fiscal_year_id:uuid, p_code:text, p_name:text, p_name_ar:text, p_name_en:text, p_ledger_id:uuid, p_status:text, p_lines:jsonb` |
| 103 | `bmk_save_cash_account` | 8 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_gl_account_id:uuid, p_currency:text, p_active:boolean` |
| 104 | `bmk_save_customer` | 10 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_tax:text, p_payment_term_id:uuid, p_currency:text, p_receivable_account_id:uuid, p_active:boolean` |
| 105 | `bmk_save_exchange_rate` | 6 | `t:uuid, c:uuid, p_from:text, p_to:text, p_date:date, p_rate:numeric` |
| 106 | `bmk_save_fee_item` | 10 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_name_ar:text, p_name_en:text, p_amount:numeric, p_revenue_account:uuid, p_active:boolean` |
| 107 | `bmk_save_grade_level` | 9 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_name_ar:text, p_name_en:text, p_sort:integer, p_active:boolean` |
| 108 | `bmk_save_guardian` | 9 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_phone:text, p_email:text, p_national_id:text, p_active:boolean` |
| 109 | `bmk_save_item` | 12 | `t:uuid, c:uuid, p_id:uuid, p_sku:text, p_name:text, p_item_type:text, p_tracked:boolean, p_uom_id:uuid, p_inventory_account_id:uuid, p_cogs_account_id:uuid, p_revenue_account_id:uuid, p_active:boolean` |
| 110 | `bmk_save_lease` | 20 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_name_ar:text, p_name_en:text, p_lessor:text, p_commence:date, p_term_months:integer, p_payment:numeric, p_freq_months:integer, p_annual_rate:numeric, p_rou_acct:uuid, p_liab_acct:uuid, p_int_acct:uuid, p_amort_acct:uuid, p_cost_center:uuid, p_profit_center:uuid, p_segment:text` |
| 111 | `bmk_save_payment_term` | 7 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_net_days:integer, p_active:boolean` |
| 112 | `bmk_save_po` | 10 | `t:uuid, c:uuid, b:uuid, p_id:uuid, p_supplier:uuid, p_po_number:text, p_order_date:date, p_currency:text, p_notes:text, p_lines:jsonb` |
| 113 | `bmk_save_recurring` | 10 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_desc:text, p_frequency:text, p_next_run:date, p_template:jsonb, p_active:boolean` |
| 114 | `bmk_save_room` | 7 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_capacity:integer, p_active:boolean` |
| 115 | `bmk_save_section` | 9 | `t:uuid, c:uuid, p_id:uuid, p_year:uuid, p_grade:uuid, p_code:text, p_name:text, p_capacity:integer, p_active:boolean` |
| 116 | `bmk_save_so` | 10 | `t:uuid, c:uuid, b:uuid, p_id:uuid, p_customer:uuid, p_so_number:text, p_order_date:date, p_currency:text, p_notes:text, p_lines:jsonb` |
| 117 | `bmk_save_student` | 12 | `t:uuid, c:uuid, p_id:uuid, p_student_no:text, p_name:text, p_name_ar:text, p_name_en:text, p_dob:date, p_gender:text, p_national_id:text, p_customer_id:uuid, p_status:text` |
| 118 | `bmk_save_subject` | 9 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_name_ar:text, p_name_en:text, p_grade_level:uuid, p_active:boolean` |
| 119 | `bmk_save_supplier` | 10 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_tax:text, p_payment_term_id:uuid, p_currency:text, p_payable_account_id:uuid, p_active:boolean` |
| 120 | `bmk_save_tax_code` | 7 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_rate:numeric, p_active:boolean` |
| 121 | `bmk_save_teacher` | 11 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_name_ar:text, p_name_en:text, p_email:text, p_phone:text, p_user_id:uuid, p_active:boolean` |
| 122 | `bmk_save_term` | 8 | `t:uuid, c:uuid, p_id:uuid, p_year:uuid, p_code:text, p_name:text, p_starts:date, p_ends:date` |
| 123 | `bmk_save_timetable_slot` | 12 | `t:uuid, c:uuid, p_id:uuid, p_year:uuid, p_term:uuid, p_section:uuid, p_subject:uuid, p_teacher:uuid, p_room:uuid, p_dow:integer, p_start:time without time zone, p_end:time without time zone` |
| 124 | `bmk_save_unit` | 6 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_active:boolean` |
| 125 | `bmk_save_warehouse` | 7 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_branch_id:uuid, p_active:boolean` |
| 126 | `bmk_save_workflow` | 7 | `t:uuid, c:uuid, p_id:uuid, p_module:text, p_doc_type:text, p_name:text, p_steps:jsonb` |
| 127 | `bmk_seed_accounts` | 2 | `t:uuid, c:uuid` |
| 128 | `bmk_set_account_cashflow` | 5 | `t:uuid, c:uuid, p_account:uuid, p_cash_equivalent:boolean, p_section:text` |
| 129 | `bmk_set_company_modules` | 3 | `t:uuid, c:uuid, p_enabled:text[]` |
| 130 | `bmk_set_company_settings` | 5 | `t:uuid, c:uuid, p_country:text, p_tax_regime:text, p_fiscal_calendar:text` |
| 131 | `bmk_set_document_sequence` | 8 | `t:uuid, c:uuid, p_doc_type:text, p_fiscal_year_id:uuid, p_prefix:text, p_separator:text, p_pad:integer, p_next_no:bigint` |
| 132 | `bmk_set_document_type` | 7 | `t:uuid, c:uuid, p_code:text, p_name_en:text, p_name_ar:text, p_module:text, p_active:boolean` |
| 133 | `bmk_set_group_presentation_currency` | 2 | `p_tenant_id:uuid, p_currency:text` |
| 134 | `bmk_set_ledger` | 8 | `t:uuid, c:uuid, p_code:text, p_name_en:text, p_name_ar:text, p_principle:text, p_is_leading:boolean, p_active:boolean` |
| 135 | `bmk_set_numbering_scheme` | 8 | `t:uuid, c:uuid, p_entity_type:text, p_prefix:text, p_suffix:text, p_separator:text, p_pad:integer, p_seq_start:bigint` |
| 136 | `bmk_set_platform_settings` | 2 | `p_public_signup:boolean, p_trial_days:integer` |
| 137 | `bmk_set_splitting_config` | 6 | `t:uuid, c:uuid, p_characteristic:text, p_zero_balance_account_id:uuid, p_mandatory:boolean, p_active:boolean` |
| 138 | `bmk_set_subscription_status` | 2 | `p_tenant_id:uuid, p_status:text` |
| 139 | `bmk_set_tax_code` | 9 | `t:uuid, c:uuid, p_id:uuid, p_code:text, p_name:text, p_kind:text, p_rate:numeric, p_account_id:uuid, p_active:boolean` |
| 140 | `bmk_set_tenant_country` | 3 | `p_tenant_id:uuid, p_country:text, p_tax_regime:text` |
| 141 | `bmk_set_tenant_modules` | 2 | `p_tenant_id:uuid, p_modules:text[]` |
| 142 | `bmk_setup_fiscal_year` | 5 | `t:uuid, c:uuid, year_code:text, starts_on:date, ends_on:date` |
| 143 | `bmk_setup_draft_get` | 2 | `t:uuid, p_id:uuid` |
| 144 | `bmk_setup_draft_list` | 1 | `t:uuid` |
| 145 | `bmk_setup_draft_save` | 4 | `t:uuid, p_id:uuid, p_expected_version:integer, p_payload:jsonb` |
| 146 | `bmk_signup_group` | 8 | `p_tenant_code:text, p_tenant_name:text, p_group_code:text, p_group_name:text, p_country:text, p_email:text, p_phone:text, p_trial_days:integer` |
| 147 | `bmk_signup_status` | 0 | `—` |
| 148 | `bmk_tax_workspace` | 2 | `t:uuid, c:uuid` |
| 149 | `bmk_timetable_workspace` | 3 | `t:uuid, c:uuid, p_year:uuid` |
| 150 | `bmk_transition_journal` | 5 | `t:uuid, c:uuid, b:uuid, entry_id:uuid, operation:text` |
| 151 | `bmk_treasury_workspace` | 3 | `t:uuid, c:uuid, b:uuid` |
| 152 | `bmk_trial_balance` | 4 | `t:uuid, c:uuid, b:uuid, period:uuid` |
| 153 | `bmk_trial_balance_report` | 4 | `t:uuid, c:uuid, p_from:date, p_to:date` |
| 154 | `bmk_upsert_country` | 5 | `p_code:text, p_name_en:text, p_name_ar:text, p_default_currency:text, p_active:boolean` |
| 155 | `bmk_upsert_currency` | 5 | `p_code:text, p_decimals:integer, p_name_en:text, p_name_ar:text, p_active:boolean` |
| 156 | `bmk_vat_return` | 4 | `t:uuid, c:uuid, p_from:date, p_to:date` |
| 157 | `bmk_workflow_act` | 5 | `t:uuid, c:uuid, p_instance_id:uuid, p_action:text, p_note:text` |
| 158 | `bmk_workflow_start` | 6 | `t:uuid, c:uuid, p_module:text, p_doc_type:text, p_entity_type:text, p_entity_id:uuid` |
| 159 | `bmk_workflow_status` | 3 | `t:uuid, c:uuid, p_instance_id:uuid` |

## 3) الوحدات / Units (areas) — `src/lib/bmk/areas.ts`

| # | id | module | section | EN | عربي | views (RPC) | actions (RPC) |
|---:|---|---|---|---|---|---|---|
| 1 | `chart` | `gl` | `financials` | Chart of accounts | دليل الحسابات | `bmk_chart_workspace` | `bmk_save_account` |
| 2 | `reports` | `gl` | `financials` | Fiscal year and legacy report tools | السنة المالية وأدوات التقارير السابقة | `bmk_financial_statements`, `bmk_cash_flow_statement`, `bmk_balances_by_dimension` | `bmk_setup_fiscal_year`, `bmk_close_fiscal_year` |
| 3 | `budgets` | `gl` | `financials` | Budgets | الموازنات | `bmk_budget_workspace`, `bmk_budget_vs_actual` | `bmk_save_budget` |
| 4 | `assets` | `fixed_assets` | `financials` | Fixed assets | الأصول الثابتة | `bmk_assets_workspace` | `bmk_save_asset_category`, `bmk_save_asset`, `bmk_run_depreciation`, `bmk_dispose_asset` |
| 5 | `leases` | `fixed_assets` | `financials` | Leases | عقود الإيجار | `bmk_leases_workspace`, `bmk_lease_schedule` | `bmk_save_lease`, `bmk_post_lease_period` |
| 6 | `tax` | `tax` | `financials` | Tax & VAT | الضرائب وضريبة القيمة المضافة | `bmk_tax_workspace`, `bmk_vat_return`, `bmk_calc_tax` | `bmk_set_tax_code` |
| 7 | `recurring` | `gl` | `financials` | Recurring journals | القيود المتكررة | `bmk_recurring_workspace` | `bmk_save_recurring`, `bmk_run_recurring` |
| 8 | `allocations` | `gl` | `financials` | Cost allocations | توزيع التكاليف | `bmk_allocation_workspace` | `bmk_save_allocation`, `bmk_run_allocation` |
| 9 | `period-close` | `gl` | `financials` | Period-close readiness | جاهزية إقفال الفترة | `bmk_period_close_workspace` | — |
| 10 | `fx` | `gl` | `financials` | Foreign exchange | العملات الأجنبية | `bmk_fx_workspace` | `bmk_save_exchange_rate` |
| 11 | `reference` | `gl` | `financials` | Reference data & numbering | البيانات المرجعية والترقيم | `bmk_reference_lists`, `bmk_numbering_workspace` | `bmk_set_numbering_scheme`, `bmk_set_document_sequence` |
| 12 | `procurement` | `procurement` | `commercial` | Procurement | المشتريات | `bmk_procurement_workspace` | `bmk_save_po`, `bmk_approve_po`, `bmk_receive_po`, `bmk_invoice_po` |
| 13 | `sales` | `sales` | `commercial` | Sales orders | أوامر البيع | `bmk_sales_workspace` | `bmk_save_so`, `bmk_confirm_so`, `bmk_deliver_so`, `bmk_invoice_so` |
| 14 | `receivables` | `ar` | `commercial` | Receivables (AR) | الذمم المدينة | `bmk_ar_workspace`, `bmk_partners_workspace`, `bmk_open_items_workspace` | `bmk_save_customer`, `bmk_save_ar_invoice`, `bmk_post_ar_invoice`, `bmk_save_ar_receipt`, `bmk_post_ar_receipt`, `bmk_clear_items` |
| 15 | `payables` | `ap` | `commercial` | Payables (AP) | الذمم الدائنة | `bmk_ap_workspace`, `bmk_partners_workspace`, `bmk_open_items_workspace` | `bmk_save_supplier`, `bmk_save_ap_invoice`, `bmk_post_ap_invoice`, `bmk_save_ap_payment`, `bmk_post_ap_payment`, `bmk_clear_items` |
| 16 | `inventory` | `inventory` | `commercial` | Inventory | المخزون | `bmk_inventory_workspace` | `bmk_save_item`, `bmk_create_stock_movement`, `bmk_post_stock_movement` |
| 17 | `treasury` | `treasury` | `financials` | Treasury & cash | الخزينة والنقدية | `bmk_treasury_workspace` | `bmk_save_cash_account` |
| 18 | `school` | `education` | `education` | Students & enrollment | الطلاب والتسجيل | `bmk_education_workspace` | `bmk_save_academic_year`, `bmk_save_term`, `bmk_save_grade_level`, `bmk_save_section`, `bmk_save_student`, `bmk_save_guardian`, `bmk_link_guardian`, `bmk_enroll_student`, `bmk_promote_students` |
| 19 | `fees` | `education` | `education` | Fees | الرسوم الدراسية | `bmk_fees_workspace` | `bmk_save_fee_item`, `bmk_bill_student_fee` |
| 20 | `assessments` | `education` | `education` | Assessments & results | التقييمات والنتائج | `bmk_education_workspace`, `bmk_assessment_results` | `bmk_save_subject`, `bmk_save_assessment`, `bmk_enter_result`, `bmk_approve_assessment`, `bmk_publish_assessment` |
| 21 | `timetable` | `education` | `education` | Timetable & attendance | الجدول والحضور | `bmk_timetable_workspace` | `bmk_save_teacher`, `bmk_save_room`, `bmk_save_timetable_slot`, `bmk_record_attendance` |

## 4) تتبع RTM / RTM trace — `docs/rtm/requirements.json` (كما هو / as-is)

- `as_of`: `2026-12-14` — `source_commit`: `43972c3edcc9c7ae31658057c5306f15a21fa31c` — `schema_version`: `1`
- الإجمالي / Total: **106** — المقبول (`accepted=true`) / Accepted: **0** — غير المقبول / Not accepted: **106**
- **لا يوجد أي متطلب مقبول في المصدر (0 مقبول). / No requirement is accepted in the source (0 accepted).**

**حالة الكود / code**

| القيمة / Value | العدد / Count |
|---|---:|
| `partial` | 61 |
| `unknown` | 42 |
| `catalog` | 3 |

**حالة الاختبارات / tests**

| القيمة / Value | العدد / Count |
|---|---:|
| `unknown` | 72 |
| `verified` | 29 |
| `reported` | 5 |

**حالة الواجهة / ui**

| القيمة / Value | العدد / Count |
|---|---:|
| `unknown` | 48 |
| `partial` | 28 |
| `generic` | 18 |
| `na` | 12 |

**حالة الحي / live**

| القيمة / Value | العدد / Count |
|---|---:|
| `partial` | 52 |
| `unknown` | 50 |
| `absent` | 3 |
| `na` | 1 |

**المجال / domain**

| القيمة / Value | العدد / Count |
|---|---:|
| `Finance` | 28 |
| `Platform` | 19 |
| `Education` | 13 |
| `Industry` | 13 |
| `Commercial` | 10 |
| `Enterprise` | 9 |
| `Governance` | 6 |
| `Intelligence` | 3 |
| `Scale` | 3 |
| `BADP` | 2 |

**الأولوية / priority**

| القيمة / Value | العدد / Count |
|---|---:|
| `P4` | 30 |
| `P1` | 29 |
| `P0` | 24 |
| `P3` | 13 |
| `P2` | 10 |

**النطاق / scope**

| القيمة / Value | العدد / Count |
|---|---:|
| `Expansion` | 53 |
| `R1` | 51 |
| `Separate` | 2 |

### كل المتطلبات وحالاتها كما في المصدر / All requirements and statuses as in source

| # | id | domain | priority | scope | code | tests | ui | live | accepted |
|---:|---|---|---|---|---|---|---|---|---|
| 1 | `GOV-001` | Governance | `P0` | `R1` | `partial` | `unknown` | `na` | `unknown` | `False` |
| 2 | `GOV-002` | Governance | `P0` | `R1` | `partial` | `verified` | `na` | `partial` | `False` |
| 3 | `GOV-003` | Governance | `P0` | `R1` | `partial` | `verified` | `na` | `unknown` | `False` |
| 4 | `GOV-004` | Governance | `P1` | `R1` | `partial` | `unknown` | `na` | `na` | `False` |
| 5 | `GOV-005` | Governance | `P0` | `R1` | `unknown` | `verified` | `na` | `unknown` | `False` |
| 6 | `GOV-006` | Governance | `P0` | `R1` | `partial` | `verified` | `partial` | `unknown` | `False` |
| 7 | `PLT-001` | Platform | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 8 | `PLT-002` | Platform | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 9 | `PLT-003` | Platform | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 10 | `PLT-004` | Platform | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 11 | `PLT-005` | Platform | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 12 | `PLT-006` | Platform | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 13 | `PLT-007` | Platform | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 14 | `PLT-008` | Platform | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 15 | `PLT-009` | Platform | `P0` | `R1` | `partial` | `verified` | `na` | `partial` | `False` |
| 16 | `PLT-010` | Platform | `P1` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 17 | `PLT-011` | Platform | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 18 | `PLT-012` | Platform | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 19 | `PLT-013` | Platform | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 20 | `PLT-014` | Platform | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 21 | `PLT-015` | Platform | `P1` | `R1` | `partial` | `unknown` | `unknown` | `partial` | `False` |
| 22 | `PLT-016` | Platform | `P1` | `R1` | `partial` | `verified` | `generic` | `partial` | `False` |
| 23 | `PLT-017` | Platform | `P1` | `R1` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 24 | `PLT-018` | Platform | `P1` | `R1` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 25 | `PLT-019` | Platform | `P1` | `R1` | `partial` | `unknown` | `partial` | `partial` | `False` |
| 26 | `FIN-001` | Finance | `P0` | `R1` | `partial` | `unknown` | `partial` | `partial` | `False` |
| 27 | `FIN-002` | Finance | `P0` | `R1` | `partial` | `unknown` | `partial` | `partial` | `False` |
| 28 | `FIN-003` | Finance | `P0` | `R1` | `partial` | `reported` | `na` | `partial` | `False` |
| 29 | `FIN-004` | Finance | `P0` | `R1` | `partial` | `reported` | `na` | `absent` | `False` |
| 30 | `FIN-005` | Finance | `P0` | `R1` | `partial` | `reported` | `na` | `partial` | `False` |
| 31 | `FIN-006` | Finance | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 32 | `FIN-007` | Finance | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 33 | `FIN-008` | Finance | `P0` | `R1` | `partial` | `verified` | `generic` | `partial` | `False` |
| 34 | `FIN-009` | Finance | `P0` | `R1` | `partial` | `verified` | `partial` | `absent` | `False` |
| 35 | `FIN-010` | Finance | `P0` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 36 | `FIN-011` | Finance | `P1` | `R1` | `partial` | `verified` | `partial` | `absent` | `False` |
| 37 | `FIN-012` | Finance | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 38 | `FIN-013` | Finance | `P1` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 39 | `FIN-014` | Finance | `P1` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 40 | `FIN-015` | Finance | `P1` | `R1` | `partial` | `verified` | `partial` | `unknown` | `False` |
| 41 | `FIN-016` | Finance | `P1` | `R1` | `partial` | `reported` | `partial` | `partial` | `False` |
| 42 | `FIN-017` | Finance | `P1` | `R1` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 43 | `FIN-018` | Finance | `P1` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 44 | `FIN-019` | Finance | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 45 | `FIN-020` | Finance | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 46 | `FIN-021` | Finance | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 47 | `FIN-022` | Finance | `P1` | `R1` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 48 | `FIN-023` | Finance | `P1` | `R1` | `partial` | `verified` | `partial` | `partial` | `False` |
| 49 | `FIN-024` | Finance | `P1` | `R1` | `partial` | `unknown` | `unknown` | `partial` | `False` |
| 50 | `FIN-025` | Finance | `P1` | `R1` | `partial` | `unknown` | `unknown` | `partial` | `False` |
| 51 | `FIN-026` | Finance | `P1` | `R1` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 52 | `FIN-027` | Finance | `P1` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 53 | `FIN-028` | Finance | `P1` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 54 | `OPS-001` | Commercial | `P2` | `Expansion` | `partial` | `verified` | `partial` | `partial` | `False` |
| 55 | `OPS-002` | Commercial | `P2` | `Expansion` | `partial` | `verified` | `partial` | `partial` | `False` |
| 56 | `OPS-003` | Commercial | `P2` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 57 | `OPS-004` | Commercial | `P2` | `Expansion` | `partial` | `reported` | `partial` | `partial` | `False` |
| 58 | `OPS-005` | Commercial | `P2` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 59 | `OPS-006` | Commercial | `P2` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 60 | `OPS-007` | Commercial | `P2` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 61 | `OPS-008` | Commercial | `P2` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 62 | `OPS-009` | Commercial | `P2` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 63 | `OPS-010` | Commercial | `P2` | `Expansion` | `partial` | `verified` | `partial` | `unknown` | `False` |
| 64 | `EDU-001` | Education | `P3` | `Expansion` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 65 | `EDU-002` | Education | `P3` | `Expansion` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 66 | `EDU-003` | Education | `P3` | `Expansion` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 67 | `EDU-004` | Education | `P3` | `Expansion` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 68 | `EDU-005` | Education | `P3` | `Expansion` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 69 | `EDU-006` | Education | `P3` | `Expansion` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 70 | `EDU-007` | Education | `P3` | `Expansion` | `partial` | `unknown` | `generic` | `partial` | `False` |
| 71 | `EDU-008` | Education | `P3` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 72 | `EDU-009` | Education | `P3` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 73 | `EDU-010` | Education | `P3` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 74 | `EDU-011` | Education | `P3` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 75 | `EDU-012` | Education | `P3` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 76 | `EDU-013` | Education | `P3` | `Expansion` | `partial` | `unknown` | `unknown` | `partial` | `False` |
| 77 | `ENT-001` | Enterprise | `P4` | `Expansion` | `catalog` | `unknown` | `unknown` | `unknown` | `False` |
| 78 | `ENT-002` | Enterprise | `P4` | `Expansion` | `catalog` | `unknown` | `unknown` | `unknown` | `False` |
| 79 | `ENT-003` | Enterprise | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 80 | `ENT-004` | Enterprise | `P4` | `Expansion` | `catalog` | `unknown` | `unknown` | `unknown` | `False` |
| 81 | `ENT-005` | Enterprise | `P4` | `Expansion` | `partial` | `unknown` | `unknown` | `partial` | `False` |
| 82 | `ENT-006` | Enterprise | `P4` | `Expansion` | `partial` | `unknown` | `unknown` | `partial` | `False` |
| 83 | `ENT-007` | Enterprise | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 84 | `ENT-008` | Enterprise | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 85 | `ENT-009` | Enterprise | `P4` | `Expansion` | `partial` | `unknown` | `unknown` | `partial` | `False` |
| 86 | `AI-001` | Intelligence | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 87 | `AI-002` | Intelligence | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 88 | `AI-003` | Intelligence | `P4` | `Expansion` | `unknown` | `unknown` | `na` | `unknown` | `False` |
| 89 | `BADP-001` | BADP | `P4` | `Separate` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 90 | `BADP-002` | BADP | `P4` | `Separate` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 91 | `SCALE-001` | Scale | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 92 | `SCALE-002` | Scale | `P4` | `Expansion` | `unknown` | `unknown` | `na` | `unknown` | `False` |
| 93 | `SCALE-003` | Scale | `P4` | `Expansion` | `unknown` | `unknown` | `na` | `unknown` | `False` |
| 94 | `IND-001` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 95 | `IND-002` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 96 | `IND-003` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 97 | `IND-004` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 98 | `IND-005` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 99 | `IND-006` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 100 | `IND-007` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 101 | `IND-008` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 102 | `IND-009` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 103 | `IND-010` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 104 | `IND-011` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 105 | `IND-012` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
| 106 | `IND-013` | Industry | `P4` | `Expansion` | `unknown` | `unknown` | `unknown` | `unknown` | `False` |
