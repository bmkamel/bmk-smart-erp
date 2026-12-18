# كتالوج الوحدات والاستحقاقات / Module & Entitlement Catalog — Wave 1 (#301)

Status: `review_candidate` · RTM 0/106 · Source: `src/lib/bmk/areas.ts` (21 areas) + WAVE1 §3 at main `6be1af5`.

## قاعدة الوصول / Access rule (normative for tests)

```
AllowedAccess(user, tenant, company, branch, module, action) =
  ActiveSubscription(tenant)            -- tenant_subscriptions.status='ACTIVE' AND starts_on<=today<=ends_on
  AND ModuleSubscribed(tenant, module)  -- tenant_module_subscriptions.enabled
  AND ModuleActivated(company, module)  -- company_module_activations.enabled
  AND RolePermits(user, action, scope)  -- role_assignments scope covers group/company/branch
  AND ScopeMatches(tenant, company, branch)  -- composite scope of the target row
```

Any false term ⇒ deny (fail-closed). Trial is a subscription state with explicit `ends_on`; expiry denies writes and reads of gated modules — never silent fail-open (PLT-006). Setup profiles (which modules/settings a new company starts with) are **distinct from pricing tiers** (what is paid for): a profile may activate only modules already subscribed; changing tier never silently changes a profile, and vice versa.

## Areas → module codes (as in code; 10 distinct module codes)

| Area (SCR)     | Module code    | EN                     | عربي                       |
| -------------- | -------------- | ---------------------- | -------------------------- |
| `chart`        | `gl`           | Chart of accounts      | دليل الحسابات              |
| `reports`      | `gl`           | Fiscal year & reports  | السنة المالية والتقارير    |
| `budgets`      | `gl`           | Budgets                | الموازنات                  |
| `assets`       | `fixed_assets` | Fixed assets           | الأصول الثابتة             |
| `leases`       | `fixed_assets` | Leases                 | عقود الإيجار               |
| `tax`          | `tax`          | Tax & VAT              | الضرائب                    |
| `recurring`    | `gl`           | Recurring journals     | القيود المتكررة            |
| `allocations`  | `gl`           | Cost allocations       | توزيع التكاليف             |
| `period-close` | `gl`           | Period close           | إقفال الفترة               |
| `fx`           | `gl`           | Foreign exchange       | العملات الأجنبية           |
| `reference`    | `gl`           | Reference & numbering  | البيانات المرجعية والترقيم |
| `procurement`  | `procurement`  | Procurement            | المشتريات                  |
| `sales`        | `sales`        | Sales orders           | أوامر البيع                |
| `receivables`  | `ar`           | Receivables            | الذمم المدينة              |
| `payables`     | `ap`           | Payables               | الذمم الدائنة              |
| `inventory`    | `inventory`    | Inventory              | المخزون                    |
| `treasury`     | `treasury`     | Treasury & cash        | الخزينة                    |
| `school`       | `education`    | Students & enrollment  | الطلاب والتسجيل            |
| `fees`         | `education`    | Fees                   | الرسوم                     |
| `assessments`  | `education`    | Assessments            | التقييمات                  |
| `timetable`    | `education`    | Timetable & attendance | الجدول والحضور             |

## العائلات / Families — honest boundary

- The blueprint has 30 functional families; their authoritative enumeration is **not** in `areas.ts` and is not reproduced/invented here. Mapping area→family remains open until the family catalog is imported as a checked-in source (same class of gap as PKG-001 import, GOV-004).
- **Family 31 — Enterprise Collaboration & Communications**: owner-confirmed 2026-12-17 (`docs/blueprint/final/OWNER_APPROVAL_2026-12-17_AR_EN.md`, DEC-V2-186/187), so the #301 'do not canonize before owner confirmation' condition is now satisfied. It has **no module code, area, RPC or entitlement row yet**; none is invented here. Adding it requires a module seed + negative entitlement tests below.

## اختبارات سلبية محددة / Negative entitlement tests (specified, PLT-007/008/009)

| #   | Setup                                      | Action                                         | Expected                                               |
| --- | ------------------------------------------ | ---------------------------------------------- | ------------------------------------------------------ |
| N1  | subscription EXPIRED                       | open `chart` area / call `bmk_chart_workspace` | deny                                                   |
| N2  | module not in tenant_module_subscriptions  | call area RPC                                  | deny, no data leak in error                            |
| N3  | subscribed but company activation disabled | same RPC, that company                         | deny; other company unaffected                         |
| N4  | role scoped to company A                   | RPC with company B id (same tenant)            | deny                                                   |
| N5  | role scoped to branch A                    | journal create for branch B                    | deny                                                   |
| N6  | foreign tenant id in `bmk_my_entitlements` | lookup                                         | deny/empty, never foreign rows                         |
| N7  | trial past ends_on                         | write RPC                                      | deny; renewal restores without data loss               |
| N8  | disabled module re-saved in setup          | save activations                               | disabled selection preserved (PLT-008), not re-enabled |

Existing evidence file: `scripts/ci/entitlement_scope_candidate.test.sql` (candidate — not acceptance).

## تنفيذ قابل للاختبار / Executable implementation (2026-12-18)

`src/lib/bmk/entitlements.ts` implements the rule above as a pure,
fail-closed decision (`evaluateAccess`, returning every failing term),
a module catalog derived from `AREAS` (no drift, no invented family-31
code), `authorizedAreas`, and setup profiles (`core_finance`, `trading`,
`education`, `enterprise`) that activate only subscribed modules and
preserve explicitly disabled ones (PLT-008). `entitlements.test.ts`
executes negative tests N1–N8 plus profile/tier separation. This mirrors
the server decision for explanation and tests; `bmk_my_entitlements`,
`require_module` and RLS remain the authority — a client-side allow never
grants access. Server-side negative evidence and independent acceptance
remain open; RTM stays 0/106.

Refs #301 #283.
