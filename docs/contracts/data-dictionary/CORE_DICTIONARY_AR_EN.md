# قاموس بيانات النواة / Core Data Dictionary — Wave 1 (#298)

Status: `review_candidate` · RTM accepted **0/106** · Source main `6be1af5ed4d2980f0bff98550b77f92621ff3cbd` · No live-schema claim.

## الفجوة التي يغلقها هذا الملف / Gap closed

`docs/contracts/WAVE1_CONTRACTS_AR_EN.md` (PR #310) generated 87 `bmk.*` tables / 858 columns from `drizzle/migrations/*.sql` CREATE TABLE only. It therefore **omits the 24 foundation tables** in `supabase/migrations/20261204120000_bmk_foundation.sql` — including the posting kernel (`journal_entries`, `journal_lines`, `chart_of_accounts`, `fiscal_periods`), onboarding (`tenants`, `business_groups`, `companies`, `branches`) and entitlement scope (`tenant_memberships`, `role_assignments`, `audit_events`) — and does not merge later `ALTER TABLE` statements. This file documents those 24 tables field-by-field from that source, verbatim definitions, no invented fields. Later ALTER-added columns (e.g. journal lifecycle/approval columns added after foundation) remain **not** in this dictionary until the generator merges ALTERs — that is the open remainder of #298, together with independent review on exact head.

## قواعد عامة / Conventions

- Scope keys: `tenant_id` (المستأجر) → `company_id` (الشركة) → `branch_id` (الفرع); composite FKs carry the full scope, so a child row cannot reference another tenant/company parent.
- Nullability/type/validation are exactly as written in the source definition column; `NOT NULL` absent = nullable.
- Audit: `audit_events` is the append-only trail (actor/action/entity/request); `created_by/created_at` where present. Posted journals are immutable — correction by reversal only (SoD: maker ≠ checker ≠ poster).
- Gated: fields depending on unratified ADR-A1/A2/A7 (parallel-ledger representation, leading GAAP per entity, family-31 scope) are **PROPOSED/gated**, not frozen; no schema freeze is claimed here.
- AR/EN label column gives the label for scope/audit/money fields; other fields keep their source name pending the bilingual label catalog (open remainder).

### `bmk.currencies` — scope: `global/reference`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `code` | `code text primary key check (code ~ '^[A-Z]{3}$')` | no | الكود/Code |
| `decimals` | `decimals smallint not null check(decimals between 0 and 6)` | no | — |

### `bmk.languages` — scope: `global/reference`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `code` | `code text primary key` | no | الكود/Code |
| `direction` | `direction text not null check(direction in ('ltr','rtl'))` | no | — |

### `bmk.tenants` — scope: `global/reference`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `id` | `id uuid primary key default gen_random_uuid()` | no | المعرف/ID |
| `code` | `code text not null unique` | no | الكود/Code |
| `name` | `name text not null` | no | الاسم/Name |

### `bmk.business_groups` — scope: `tenant_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null references bmk.tenants` | no | المستأجر/Tenant |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `code` | `code text not null` | no | الكود/Code |
| `name` | `name text not null` | no | الاسم/Name |

Constraints: `primary key(tenant_id,id)`, `unique(tenant_id,code)`

### `bmk.companies` — scope: `tenant_id+group_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `group_id` | `group_id uuid not null` | no | المجموعة/Group |
| `code` | `code text not null` | no | الكود/Code |
| `name` | `name text not null` | no | الاسم/Name |
| `base_currency` | `base_currency text not null references bmk.currencies` | no | — |

Constraints: `primary key(tenant_id,id)`, `unique(tenant_id,code)`, `foreign key(tenant_id,group_id) references bmk.business_groups`

### `bmk.branches` — scope: `tenant_id+company_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `code` | `code text not null` | no | الكود/Code |
| `name` | `name text not null` | no | الاسم/Name |

Constraints: `primary key(tenant_id,company_id,id)`, `unique(tenant_id,company_id,code)`, `foreign key(tenant_id,company_id) references bmk.companies`

### `bmk.users` — scope: `global/reference`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `id` | `id uuid primary key default gen_random_uuid()` | no | المعرف/ID |
| `display_name` | `display_name text not null` | no | — |

### `bmk.user_identities` — scope: `global/reference`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `auth_user_id` | `auth_user_id uuid primary key references auth.users(id)` | no | — |
| `user_id` | `user_id uuid not null references bmk.users` | no | — |

### `bmk.tenant_memberships` — scope: `tenant_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null references bmk.tenants` | no | المستأجر/Tenant |
| `user_id` | `user_id uuid not null references bmk.users` | no | — |
| `active` | `active boolean not null default true` | no | — |

Constraints: `primary key(tenant_id,user_id)`

### `bmk.roles` — scope: `global/reference`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `code` | `code text primary key` | no | الكود/Code |

### `bmk.permissions` — scope: `global/reference`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `code` | `code text primary key` | no | الكود/Code |

### `bmk.role_permissions` — scope: `global/reference`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `role_code` | `role_code text not null references bmk.roles` | no | — |
| `permission_code` | `permission_code text not null references bmk.permissions` | no | — |

Constraints: `primary key(role_code,permission_code)`

### `bmk.role_assignments` — scope: `tenant_id+company_id+branch_id+group_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `id` | `id uuid primary key default gen_random_uuid()` | no | المعرف/ID |
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `user_id` | `user_id uuid not null` | no | — |
| `role_code` | `role_code text not null references bmk.roles` | no | — |
| `group_id` | `group_id uuid` | yes | المجموعة/Group |
| `company_id` | `company_id uuid` | yes | الشركة/Company |
| `branch_id` | `branch_id uuid` | yes | الفرع/Branch |

Constraints: `foreign key(tenant_id,user_id) references bmk.tenant_memberships`, `foreign key(tenant_id,group_id) references bmk.business_groups`, `foreign key(tenant_id,company_id) references bmk.companies`, `foreign key(tenant_id,company_id,branch_id) references bmk.branches`, `check(num_nonnulls(group_id,company_id)<=1 and (branch_id is null or company_id is not null))`, `unique nulls not distinct(tenant_id,user_id,role_code,group_id,company_id,branch_id)`

### `bmk.tenant_languages` — scope: `tenant_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null references bmk.tenants` | no | المستأجر/Tenant |
| `language_code` | `language_code text not null references bmk.languages` | no | — |

Constraints: `primary key(tenant_id,language_code)`

### `bmk.tenant_currencies` — scope: `tenant_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null references bmk.tenants` | no | المستأجر/Tenant |
| `currency_code` | `currency_code text not null references bmk.currencies` | no | — |

Constraints: `primary key(tenant_id,currency_code)`

### `bmk.fiscal_years` — scope: `tenant_id+company_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `code` | `code text not null` | no | الكود/Code |
| `starts_on` | `starts_on date not null` | no | — |
| `ends_on` | `ends_on date not null` | no | — |

Constraints: `check(ends_on>=starts_on)`, `primary key(tenant_id,company_id,id)`, `unique(tenant_id,company_id,code)`, `foreign key(tenant_id,company_id) references bmk.companies`

### `bmk.fiscal_periods` — scope: `tenant_id+company_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `fiscal_year_id` | `fiscal_year_id uuid not null` | no | — |
| `code` | `code text not null` | no | الكود/Code |
| `starts_on` | `starts_on date not null` | no | — |
| `ends_on` | `ends_on date not null` | no | — |
| `is_open` | `is_open boolean not null default false` | no | — |

Constraints: `check(ends_on>=starts_on)`, `primary key(tenant_id,company_id,id)`, `unique(tenant_id,company_id,fiscal_year_id,code)`, `foreign key(tenant_id,company_id,fiscal_year_id) references bmk.fiscal_years`

### `bmk.chart_of_accounts` — scope: `tenant_id+company_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `parent_id` | `parent_id uuid` | yes | — |
| `code` | `code text not null` | no | الكود/Code |
| `name` | `name text not null` | no | الاسم/Name |
| `active` | `active boolean not null default true` | no | — |

Constraints: `primary key(tenant_id,company_id,id)`, `unique(tenant_id,company_id,code)`, `foreign key(tenant_id,company_id) references bmk.companies`, `foreign key(tenant_id,company_id,parent_id) references bmk.chart_of_accounts`, `check(parent_id is distinct from id)`

### `bmk.journal_entries` — scope: `tenant_id+company_id+branch_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `branch_id` | `branch_id uuid not null` | no | الفرع/Branch |
| `period_id` | `period_id uuid not null` | no | الفترة/Period |
| `entry_date` | `entry_date date not null` | no | تاريخ القيد/Entry date |
| `description` | `description text not null` | no | — |
| `created_by` | `created_by uuid not null` | no | أنشأه/Created by |
| `created_at` | `created_at timestamptz not null default now()` | no | تاريخ الإنشاء/Created at |

Constraints: `primary key(tenant_id,company_id,id)`, `foreign key(tenant_id,company_id,branch_id) references bmk.branches`, `foreign key(tenant_id,company_id,period_id) references bmk.fiscal_periods`, `foreign key(tenant_id,created_by) references bmk.tenant_memberships`

### `bmk.journal_lines` — scope: `tenant_id+company_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `journal_id` | `journal_id uuid not null` | no | — |
| `line_no` | `line_no integer not null check(line_no>0)` | no | — |
| `account_id` | `account_id uuid not null` | no | الحساب/Account |
| `debit` | `debit numeric(20,6) not null default 0` | no | مدين/Debit |
| `credit` | `credit numeric(20,6) not null default 0` | no | دائن/Credit |

Constraints: `check((debit>0 and credit=0) or (credit>0 and debit=0))`, `primary key(tenant_id,company_id,journal_id,line_no)`, `foreign key(tenant_id,company_id,journal_id) references bmk.journal_entries`, `foreign key(tenant_id,company_id,account_id) references bmk.chart_of_accounts`

### `bmk.audit_events` — scope: `tenant_id+company_id+branch_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null references bmk.tenants` | no | المستأجر/Tenant |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `company_id` | `company_id uuid` | yes | الشركة/Company |
| `branch_id` | `branch_id uuid` | yes | الفرع/Branch |
| `actor_id` | `actor_id uuid` | yes | المنفذ/Actor |
| `action` | `action text not null` | no | — |
| `entity_type` | `entity_type text not null` | no | — |
| `entity_id` | `entity_id uuid` | yes | — |
| `request_id` | `request_id uuid` | yes | معرف الطلب/Request ID |
| `occurred_at` | `occurred_at timestamptz not null default now()` | no | وقت الحدث/Occurred at |

Constraints: `primary key(tenant_id,id)`, `foreign key(tenant_id,company_id) references bmk.companies`, `foreign key(tenant_id,company_id,branch_id) references bmk.branches`, `foreign key(tenant_id,actor_id) references bmk.tenant_memberships`, `check(branch_id is null or company_id is not null)`

### `bmk.departments` — scope: `tenant_id+company_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `code` | `code text not null` | no | الكود/Code |
| `name` | `name text not null` | no | الاسم/Name |

Constraints: `primary key(tenant_id,company_id,id)`, `unique(tenant_id,company_id,code)`, `foreign key(tenant_id,company_id) references bmk.companies`

### `bmk.cost_centers` — scope: `tenant_id+company_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `code` | `code text not null` | no | الكود/Code |
| `name` | `name text not null` | no | الاسم/Name |

Constraints: `primary key(tenant_id,company_id,id)`, `unique(tenant_id,company_id,code)`, `foreign key(tenant_id,company_id) references bmk.companies`

### `bmk.profit_centers` — scope: `tenant_id+company_id`

| Field | Definition (verbatim) | Nullable | AR/EN label |
|---|---|---|---|
| `tenant_id` | `tenant_id uuid not null` | no | المستأجر/Tenant |
| `company_id` | `company_id uuid not null` | no | الشركة/Company |
| `id` | `id uuid not null default gen_random_uuid()` | no | المعرف/ID |
| `code` | `code text not null` | no | الكود/Code |
| `name` | `name text not null` | no | الاسم/Name |

Constraints: `primary key(tenant_id,company_id,id)`, `unique(tenant_id,company_id,code)`, `foreign key(tenant_id,company_id) references bmk.companies`

## Entitlement/onboarding tables already in WAVE1 / جداول موثقة سابقًا

`bmk.modules`, `bmk.tenant_subscriptions`, `bmk.tenant_module_subscriptions`, `bmk.company_module_activations`, `bmk.admin_invites`, `bmk.company_settings`, `bmk.tenant_settings`, `bmk.setup_drafts` are field-documented in `../WAVE1_CONTRACTS_AR_EN.md` §1 (source `0009/0011/0064`); not duplicated here. Note `company_module_activations` PK is `(company_id, module_code)` while the row also carries `tenant_id` — cross-tenant company-id collision is prevented only if company ids are globally unique UUIDs; flagged for independent review, not silently 'fixed' in docs.

## Crosswalk req → entity/field → RPC → test (specified) / الربط

| Req | Entity/fields | RPC (in contract.ts catalogue) | Test evidence / specified test |
|---|---|---|---|
| FIN-002 | journal_entries/lines: branch_id, period_id, debit/credit XOR check | `bmk_create_journal`, `bmk_create_reversal` | `scripts/ci/bmk_journal_lifecycle.test.sql`, `posted_journal_guards.test.sql` |
| FIN-001 | chart_of_accounts: parent_id ≠ id, unique (tenant,company,code) | `bmk_chart_workspace`, `bmk_save_account`, `bmk_seed_accounts` | specified: parent-posting denied, ≥5 levels, control-account same-company |
| PLT-001/002 | tenants→business_groups→companies→branches composite FKs | `bmk_signup_group`, `bmk_group_create_company` | `scripts/ci/two_tenant_uat.test.sql` |
| PLT-007/008 | tenant_module_subscriptions + company_module_activations.enabled | `bmk_my_entitlements` | `scripts/ci/entitlement_scope_candidate.test.sql` + negative matrix in module catalog |
| PLT-009 | role_assignments scope check `num_nonnulls(group_id,company_id)<=1` | all exposed RPCs | specified: cross-tenant ID, branch-scope, direct-grant negatives |
| FIN-009 | fiscal_periods.is_open, period_close_cases (WAVE1) | `bmk_period_close_workspace` | specified: reviewed ≠ locked, lock requires approved review |

Acceptance state: none of the above is accepted; RTM remains 0/106 until evidence + independent acceptance.

Refs #298 #283. Companion: `../module-catalog/`, `../accounting-seeds/`, `../../rtm/TRACEABILITY_AR_EN.md`.
