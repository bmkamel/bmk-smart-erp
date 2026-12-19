# AI State — BMK Nexus (single source of truth for Baz ⇄ ChatGPT)

Updated by Baz after every merge. Read this before starting any session.
Protocol: `docs/AI_COORDINATION.md`.

- **Last updated:** 2026-12-19 (Asia/Dubai)
- **main at last update:** `16b3bc7` (merge of PR #375, migration 0083
  code only closing the 18-finding Advanced-checks scope found after 0082
  went live; PR #374 input/report screens merged before it and verified
  live in the bmknexus.com bundle 2026-12-19. 0083 is NOT applied live:
  live application needs explicit owner approval naming 0083, then
  registry verification and an Advanced checks re-run. Earlier: merge of PR #373 recording migration 0082 applied live once via the managed path after PR #372, registry 86 -> 88 incl. carrier; migrations through 0082 applied live). This batch (owner order 2026-12-19 14:21 Dubai, input/report
  screens): enables the twelve client flags whose migrations are already
  live (0034/0048/0049/0051/0052/0054/0056/0062/0072/0074/0075/0077, plus
  0079 already on) in `.env`/`.env.example` with a CI guard test
  (`appliedMigrationFlags.test.ts`) so a live-applied flag cannot silently
  flip back to false; evidence: live RPCs verified present 2026-12-19
  (trial balance, financial statements, cash flow, period close,
  calculation runs, bank reconciliation, governed posting, lease posting,
  FX revaluation, stock transfers, recurring, year close, depreciation and
  recurring generation). Adds AR/AP aging report (open items only,
  current/31-60/61-90/over-90 by partner type and currency, exact decimal,
  future-dated warning, CSV/XLSX/print) and inventory movement report
  export (CSV/XLSX/print of the displayed register). No new live
  migration, no Lovable credits, free publish only. MFA enforcement still
  OFF pending admin TOTP enrollment. RTM 0/106 accepted.)
- **Lovable:** project BMK Nexus, published, bmknexus.com. Database on
  Lovable Cloud. Credits for necessity only.
- **Sync:** Lovable ⇄ GitHub in sync; Lovable app has ruleset bypass for
  direct pushes; force-push/deletion of `main` blocked for everyone.

## Input / report screens inventory (2026-12-19, owner order)

Standing rule (owner, 2026-12-19): **every future group/batch is not
closed until its input screens, its reports and its exports are built**
(bilingual, exact-decimal, CSV/XLSX/print via `reportExport` where a
report exists). A calculation core without an input screen and a report
is unfinished work, not a delivered system.

Honest status key: **Operational** = input screen + server persistence
(+ posting where the domain posts) + report/workspace read;
**Calculation+save** = input screen + calculation + durable save via
`calculation_runs` (0077), no domain posting yet;
**Calculation only** = input screen + calculation, nothing saved;
**Skeleton** = structure/read surface only. RTM acceptance is 0/106 for
every row; "operational" here means the screens exist and call live RPCs,
not UAT acceptance.

| System                                                      | Input                       | Save             | Posting                             | Report / export                                                                                  | Status                                                                              |
| ----------------------------------------------------------- | --------------------------- | ---------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Setup wizard / organisation admin                           | yes                         | server           | n/a                                 | workspace read                                                                                   | Operational                                                                         |
| Chart of accounts                                           | yes                         | server           | n/a                                 | workspace read                                                                                   | Operational                                                                         |
| General ledger / governed posting (0072)                    | yes                         | server           | maker-checker governed              | workspace read + **journal register CSV/XLSX/print (new, live 2026-12-19)**                      | Operational (flag enabled 2026-12-19)                                               |
| Financial reports (statements/cash flow/trial balance 0052) | period inputs               | n/a (read)       | n/a                                 | CSV/XLSX/print                                                                                   | Operational (trial-balance flag enabled 2026-12-19)                                 |
| Budgets                                                     | yes                         | server           | n/a                                 | budget vs actual workspace + **budgets register & budget-vs-actual CSV/XLSX/print (2026-12-19)** | Operational                                                                         |
| Period close (0049)                                         | checklist inputs            | server           | close controls                      | readiness workspace + **readiness report CSV/XLSX/print (new, live 2026-12-19)**                 | Operational (flag enabled)                                                          |
| Fiscal year close (0051)                                    | yes                         | server           | year close                          | workspace read                                                                                   | Operational (flag enabled)                                                          |
| Recurring journals (0034 + generation 0075)                 | templates                   | server           | governed generation                 | workspace read + **templates register CSV/XLSX/print (new, live 2026-12-19)**                    | Operational (flags enabled)                                                         |
| FX rates + revaluation (0048)                               | rates                       | server           | revaluation workspace               | workspace read                                                                                   | Operational (flag enabled)                                                          |
| Fixed assets + depreciation (0075)                          | assets/categories           | server           | governed depreciation generation    | workspace read + **register CSV/XLSX/print (2026-12-19)**                                        | Operational                                                                         |
| Leases (0056)                                               | leases                      | server           | lease posting workspace             | schedule read + **schedule & requests CSV/XLSX/print (2026-12-19)**                              | Operational (flag enabled)                                                          |
| Tax / VAT                                                   | tax codes                   | server           | n/a                                 | VAT return workspace + **tax codes & VAT return CSV/XLSX/print (2026-12-19)**                    | Operational                                                                         |
| Bank reconciliation (0074)                                  | statements/matching         | server           | n/a                                 | reconciliation workspace + **statement CSV/XLSX/print (2026-12-19)**                             | Operational (flag enabled)                                                          |
| Treasury / cash accounts                                    | yes                         | server           | n/a                                 | workspace read                                                                                   | Operational                                                                         |
| Allocations                                                 | yes                         | server           | run allocation                      | workspace read                                                                                   | Operational                                                                         |
| Reference data & numbering                                  | yes                         | server           | n/a                                 | workspace read                                                                                   | Operational                                                                         |
| Procurement (0054 guards)                                   | PO/receive/invoice          | server           | invoice posting                     | workspace read                                                                                   | Operational (guards flag enabled)                                                   |
| Sales orders (0054 guards)                                  | SO/confirm/deliver/invoice  | server           | invoice posting                     | workspace read                                                                                   | Operational (guards flag enabled)                                                   |
| Receivables AR (0079 governed receipts)                     | customers/invoices/receipts | server           | posting + governed receipt requests | open items + **aging report CSV/XLSX/print (new)**                                               | Operational                                                                         |
| Payables AP (0079 governed payments)                        | suppliers/bills/payments    | server           | posting + governed payment requests | open items + **aging report CSV/XLSX/print (new)**                                               | Operational                                                                         |
| Inventory movements                                         | receipt/issue drafts        | server           | post movement (stock + GL)          | on-hand + register + **movement report CSV/XLSX/print (new)**                                    | Operational                                                                         |
| Stock transfers (0062)                                      | transfers                   | server           | transfer posting                    | workspace read                                                                                   | Operational (flag enabled)                                                          |
| Financial engines (prepaid/accrual/revenue)                 | yes                         | calculation_runs | no                                  | saved-run read                                                                                   | Calculation+save (0077 flag enabled)                                                |
| Inventory costing (IAS 2)                                   | yes                         | calculation_runs | no                                  | saved-run read                                                                                   | Calculation+save                                                                    |
| End-of-service (UAE/Saudi)                                  | yes                         | calculation_runs | no                                  | saved-run read                                                                                   | Calculation+save                                                                    |
| Income tax (IAS 12)                                         | yes                         | calculation_runs | no                                  | saved-run read                                                                                   | Calculation+save                                                                    |
| Subscription billing                                        | yes                         | calculation_runs | no (no gateway/prices)              | saved-run read                                                                                   | Calculation+save                                                                    |
| Payroll / HR                                                | yes                         | calculation_runs | no (no employee records yet)        | saved-run read                                                                                   | Calculation+save                                                                    |
| Consolidation / intercompany                                | yes                         | calculation_runs | no                                  | saved-run read                                                                                   | Calculation+save                                                                    |
| Parallel ledgers / multi-GAAP                               | yes                         | calculation_runs | no                                  | saved-run read                                                                                   | Calculation+save                                                                    |
| Pricing / price lists (OPS-008)                             | yes                         | **no**           | no                                  | on-screen result only                                                                            | Calculation only                                                                    |
| Returns / credit-debit notes (OPS-003)                      | yes                         | **no**           | no                                  | on-screen proposal only                                                                          | Calculation only                                                                    |
| Education (students/fees/assessments/timetable)             | yes                         | server           | fee billing                         | workspace reads                                                                                  | Operational (generic screens; no dedicated exports yet)                             |
| Admin MFA                                                   | TOTP enrollment             | server           | n/a                                 | MFA status                                                                                       | Skeleton for enforcement: enrollment built, enforcement OFF until all admins enroll |
| Implementation / configuration centres                      | partial                     | local/server mix | n/a                                 | read surfaces                                                                                    | Skeleton                                                                            |

Known remaining report/export gaps (honest, not hidden): most
Operational rows above read through their workspace but have no dedicated
CSV/XLSX/print report yet (budgets, tax/VAT, procurement, sales,
transfers, education, calculation suites' saved runs); pricing and
returns still save nothing. Fixed-assets register, lease schedule and
requests, and bank-statement exports were added 2026-12-19 (pure builders
in `src/lib/bmk/financeReports.ts`, shared `ReportExportButtons`;
displayed/filtered data only, exact-decimal totals; bank totals sum as
displayed across accounts/currencies because the payload has no per-line
currency). Closing
those gaps is part of the standing rule above for the next groups.
Governed-posting, period-close and recurring-journal exports were added
and merged/published free/live-verified 2026-12-19 (PR #379, main
`091b06e`; see Verified state).

## Verified state

- 2026-12-19: Group 2 budgets + tax/VAT exports (closing the last Group 2
  export gaps): bilingual CSV/XLSX/print for the budgets register,
  budget-vs-actual lines (exact-decimal displayed-line totals re-summed
  from decimal-text lines; numeric payload totals not trusted), tax codes
  register and VAT return by code plus displayed summary. Pure builders in
  `src/lib/bmk/budgetTaxReports.ts` wired into the generic
  `ModuleWorkspace` for the four budgets/tax views only (bmk_calc_tax is a
  scalar calculator, no export), shared `ReportExportButtons`, vitest
  coverage in `src/test/budgetTaxReports.test.ts`. Local execution was
  blocked by a system security check this run despite the recorded owner
  approval, so verification is GitHub CI on the exact head plus free
  publish and live bundle check; no local test claim. No migration, no
  Lovable credits. RTM stays 0/106; Group 1 blockers unchanged (0083 live
  approval naming 0083; admin TOTP enrollment before MFA enforcement).
  0082 already live (registry 88), not re-applied.

- 2026-12-19: Group 2 finance exports merged (PR #381, checks 4/4 green
  on head `e05f3b2`, main `7975407`), published free via Lovable deploy
  and live-verified (bmknexus.com 200; `fixed-assets-register`,
  `lease-schedule-`, `lease-posting-requests` and `bank-statement-`
  strings present in the served ManagedWorkspace bundle; no migration, no
  Lovable credits): bilingual CSV/XLSX/print exports for the fixed-assets
  register (search-filtered, exact-decimal displayed totals), lease
  next-schedule lines and lease-posting requests, and bank-reconciliation
  statement lines (matched/unmatched exact totals, summed as displayed
  across accounts/currencies). Pure builders in
  `src/lib/bmk/financeReports.ts` with vitest coverage (full suite 97
  files / 655 tests green locally, tsc clean); shared
  `ReportExportButtons`. Remaining Group 2 export gaps: budgets and
  tax/VAT workspaces (closed by the budgetTaxReports batch below). RTM stays 0/106; Group 1 blockers unchanged (0083
  live approval naming 0083; admin TOTP enrollment before MFA
  enforcement). 0082 already live (registry 88), not re-applied.

- 2026-12-19: Group 2 core-accounting exports merged (PR #379, checks
  4/4 green on head `c2e4b24`, main `091b06e`), published free via
  Lovable deploy and live-verified (bmknexus.com 200; new export strings
  present in the served ManagedWorkspace bundle; no migration, no
  Lovable credits): bilingual CSV/XLSX/print exports via `reportExport` /
  `reportCsv` for the three workspaces that lacked them —
  `GovernedPostingWorkspace` journal register (kind, fiscal period,
  posting date, description, exact-decimal total, localised status, plus
  a labelled total of displayed requests; the RPC payload carries no
  maker/checker/poster identities, so none are shown),
  `PeriodCloseWorkspace` readiness report (automated-check counts and
  result, each case with attested-task count, every checklist task with
  saved evidence and attestation time), and `RecurringJournalWorkspace`
  templates register (code, name, localised frequency, lines, runs,
  active status, next run, plus displayed totals). Pure row builders in
  `src/lib/bmk/coreAccountingReports.ts` with vitest coverage
  (`src/test/coreAccountingReports.test.ts`: bilingual headers/status
  labels, exact-decimal preservation and totals, empty data, CSV
  formula-injection guard). Exports cover the currently displayed data
  only. RTM stays 0/106; Group 1 blockers unchanged (0083 live approval
  naming 0083; admin TOTP enrollment before MFA enforcement).

- 2026-12-19: Group 2 core-accounting closing journey composed as one
  rollback-only regression (`scripts/ci/core_accounting_closing_e2e.test.sql`,
  wired into `apply_chain.sh`): COA -> journal create/submit/approve/post
  with maker-checker-poster SoD -> trial balance (1550/1550, draft invisible)
  -> financial statements (net 250, BS 1250 balanced) -> cash flow
  (operating 250, financing 1000, reconciles) -> period-close prepare/
  attest/independent review (pending draft blocks review; preparer cannot
  review) -> fiscal year close (net 250 to retained earnings, year/period
  locked, second close rejected) -> post-close FS/TB (1950/1950). Verified
  locally on disposable PostgreSQL 16 after full chain apply+re-apply;
  CI gate is the merge evidence. This is test evidence, not UAT acceptance:
  RTM stays 0/106. Group 1 blockers unchanged (0083 live approval naming
  0083; admin TOTP enrollment before MFA enforcement).

- 2026-12-19 15:05 Dubai scheduled run (Group 1 check): verified no
  open PRs, main at merge of PR #376, bmknexus.com 200. 0082 already
  live so not re-applied. A system execution-risk check stopped local
  execution of repository code in this run despite the recorded owner
  approval for local processing; no local code was run, and the run
  continued by connector reads/writes only. Group 1 remains blocked
  solely on (a) explicit owner approval naming 0083 for its one live
  managed application and (b) admin TOTP enrollment for MFA.
  RTM 0/106, Blueprint review_candidate.

- 2026-12-19: Advanced checks re-run after 0082 live showed 18 findings;
  migration 0083 (PR #375, merged to main `16b3bc7` after fixing the
  commercial_quantity_guards legacy test to accept the explicit 22023
  cross-company rejection; full local apply_chain + RPC regressions green)
  closes the real scope in code only. NOT live, panel closure NOT claimed.
  PR #374 (12 live-applied flags enabled, AR/AP aging, inventory movement
  export) merged `c6c33a9` and verified live: bmknexus.com 200 and the
  aging strings present in the served bundle. MFA enforcement still OFF
  pending admin TOTP enrollment. RTM 0/106, Blueprint review_candidate.

- 2026-12-19: live audit of the 18 Lovable Security findings (registry 88,
  0082 applied) — verdict table. Migration 0083
  (`0083_lovable_security_18_scope`, rollback regression
  `scripts/ci/lovable_security_18_scope.test.sql` wired into apply_chain)
  fixes every real one; panel closure is NOT claimed until a fresh Advanced
  checks re-run after 0083 applies live. The panel reads stale migration
  files for several already-closed items, which is why they reappear.

  | Finding                                                                       | Verdict | Why / fix                                                                                                                                                                                                    |
  | ----------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `bmk_post_ap_invoice` / `bmk_post_ar_invoice` branch                          | Real    | Guard used caller branch `b`, invoice branch never compared → `actor_can_branch(t,c,perm,inv.branch_id)`; journal/audit take `inv.branch_id` (0083)                                                          |
  | `bmk_post_stock_transfer` branch                                              | Real    | No transfer/warehouse branch check → actor bound to transfer branch + both warehouse branches; journal/movements/audit take record branch (0083)                                                             |
  | `bmk_post_stock_movement` / `bmk_create_stock_movement` branch                | Real    | No movement/warehouse branch check → bound likewise (0083)                                                                                                                                                   |
  | `bmk_promote_students` scoping                                                | Real    | Enrollment UPDATE and references unscoped → years/student/grade/section scoped, UPDATE tenant/company-bound (0083)                                                                                           |
  | `bmk_record_attendance` scoping                                               | Real    | Section/student unverified, ON CONFLICT could overwrite another company → scoped + conflict-update WHERE tenant/company (0083)                                                                               |
  | `bmk_enter_result` student                                                    | Real    | Student unverified → scoped, existing result read/update bound (0083)                                                                                                                                        |
  | `bmk_bill_student_fee` year                                                   | Real    | `p_year` unscoped → academic year (and tax account) scoped before billing (0083)                                                                                                                             |
  | `bmk_save_allocation` permission/module/refs                                  | Real    | `ledger.read` sufficed, no module, unscoped refs → admin or `masterdata.manage` + `require_module gl` + scoped account/cost centers (0083)                                                                   |
  | `bmk_save_po` permission/refs/edit branch                                     | Real    | `ledger.read`, unscoped refs, branch-free edit → new `procurement.manage` (company/system admin + journal_maker)/admin + `procurement` module + scoped supplier/item/account/tax + record-branch edit (0083) |
  | `bmk_save_so` / `bmk_confirm_so` other-branch DRAFT                           | Real    | Edit/confirm bound to record branch via `actor_can_branch` (0083)                                                                                                                                            |
  | `bmk_approve_stock_transfer` NULL-branch                                      | Real    | Branch checker could approve company-wide transfer → NULL branch requires company-wide assignment (0083)                                                                                                     |
  | `bmk_balances_by_dimension` module                                            | Real    | No gate → `require_module gl` (0083)                                                                                                                                                                         |
  | `bmk.fx_rate` tenant read                                                     | Real    | Any tenant readable, no membership, client-granted, no client caller → membership-only body + grant revoked from public/anon/authenticated (0083)                                                            |
  | `bmk_open_items_workspace` module                                             | Real    | GL open items with no gate → `require_module gl` (0083)                                                                                                                                                      |
  | Draft-edit pattern `save_ap/ar_invoice`, `save_ap_payment`, `save_ar_receipt` | Real    | Other-branch DRAFT editable → edit bound to record branch (0083)                                                                                                                                             |
  | Invitation claim                                                              | Closed  | Revalidated 0078/0080; panel reads stale file                                                                                                                                                                |
  | Recurring / classifications / asset categories                                | Closed  | Write permission fixed 0080; panel reads stale file                                                                                                                                                          |
  | Exchange-rates write                                                          | Closed  | `fx.manage` + `gl` gate 0082                                                                                                                                                                                 |
  | Open balances read                                                            | Closed  | Grant revoked earlier; not client-executable                                                                                                                                                                 |
  | SO deliver/invoice                                                            | Closed  | Branch-bound 0076/0080                                                                                                                                                                                       |
  | 0041 module gates                                                             | Closed  | False positive; closed by 0060/0076/0078/0080                                                                                                                                                                |

- 2026-12-19: Lovable Advanced checks re-run after 0079/0080/0081 live
  application showed 21 findings (9 Critical, 12 Warning); 15 are marked
  Outdated in the panel and 6 current. Current verdicts: 0041 is a false
  positive (closed by 0060/0076/0078/0080); five are real and fixed by
  migration 0082 (education write permission + scoped references, sales
  write permission + scoped customer/item/account/tax, FX 'gl' module gate,
  inventory module gate on four RPCs + workspace, partners ar/ap and tax
  workspace gates) with rollback regression
  scripts/ci/lovable_security_current_scope.test.sql wired into apply_chain.
  The 15 Outdated findings map to closing migrations: branch posting of
  supplier/stock/customer invoices and stock (0076, tightened 0080),
  invitation claim (0078, revalidated 0080), branch transfer approval
  (0076/0080), purchase-order edit and read-only recurring/classification/
  asset-category/allocation changes (0080), dimensional balances, rates,
  tax setup and open balances reads (0080 workspace scoping). 0082 applied
  live once via the managed path after PR #372 fixed its journal timestamp
  above the previous carrier row (registry 86 -> 88 incl. carrier, live
  gate verification passed, bmknexus.com 200; first managed attempt cost
  1.4 credits and applied nothing). Panel closure is NOT claimed until a
  fresh Advanced checks re-run. MFA enforcement still OFF pending admin
  TOTP enrollment.
  RTM 0/106, Blueprint review_candidate.

- 2026-12-19: versioned price lists & discount approvals (OPS-008):
  pure core `src/lib/bmk/pricing.ts` (integer minor units, fail closed)
  plus bilingual `PricingWorkspace.tsx` wired as area `pricing`
  (commercial section, sales module gate, presentation only) in
  `areas.ts` / `ModuleWorkspace.tsx`. Only an approved version effective
  on the quote date (from inclusive, to exclusive) prices a line;
  customer-group scope beats general scope, highest version wins within
  a scope and a tie is refused as ambiguous; quantity breaks pick the
  highest reached minimum; a discount above the price line's hard cap is
  refused, above the auto threshold needs manager approval and above the
  manager threshold director approval; every priced version must match
  the quote currency (no exchange rate invented). Honest labelling on
  screen: calculation only — nothing saved, no quote converted to an
  order; views/actions empty, no persistence/RPC/migration in this
  batch, so OPS-008 stays unlinked and not accepted. Remaining for
  OPS-008: server persistence/RPCs for price lists and quotes,
  quote-to-contract/order conversion with approval enforcement, and live
  acceptance evidence, all behind an owner-approved managed migration.
  RTM 0/106, Blueprint review_candidate, no Lovable credits.

- 2026-12-19: Group 1 (security, live migrations, MFA) executed on owner
  order: migrations 0079/0080/0081 applied live once via the Lovable
  managed path (registry 82 -> 86 incl. carrier; credit amount not
  reported by the system). Live-verified: bmk_generate_ar_receipt_request,
  bmk_generate_ap_payment_request, bmk.require_admin_aal2,
  bmk_admin_mfa_status, bmk_set_admin_mfa_enforced, bmk_vat_return all
  present; no anon/authenticated grants on journal/bank-statement tables;
  bmknexus.com 200. Client flag VITE_BMK_ARAP_GOVERNED_0079_APPLIED=true
  enabled after live verification. MFA enforcement remains OFF:
  0 verified TOTP factors among 3 users, so enabling would lock admins
  out; admins must enroll first, then enforcement + client flag.
  Advanced checks re-run in Lovable UI still required to prove the ten
  findings closed in the panel. RTM 0/106, Blueprint review_candidate.

- 2026-12-19: returns / credit-debit note workspace screen (OPS-003):
  `ReturnsWorkspace.tsx` wired as area `returns` (commercial section,
  inventory module gate, presentation only) in `areas.ts` /
  `ModuleWorkspace.tsx` like the other specialised screens. Bilingual
  formal Arabic/English with RTL via the existing label pattern and
  semantic theme tokens: sales credit note and purchase debit note tabs,
  editable original-document lines (id, quantity, unit price, tax %,
  unit cost), return quantity + previously returned + restock/scrap
  condition (scrap never offered on purchase returns), account codes,
  computed net/tax/gross, restock vs scrap cost, line detail and the
  balanced journal proposal from `src/lib/bmk/returns.ts`, with the
  core's fail-closed errors surfaced as alerts. Honest labelling on
  screen: calculation/proposal only — nothing saved, posted or
  stock-moved; views/actions empty, no persistence/RPC/migration in this
  batch, so OPS-003 stays unlinked and not accepted. Remaining for
  OPS-003: server persistence/RPCs tied to real original documents,
  governed posting + stock movement, and live acceptance evidence, all
  behind an owner-approved managed migration. RTM 0/106, Blueprint
  review_candidate, no Lovable credits.

- 2026-12-19: server-side admin MFA AAL2 enforcement point authored as
  migration 0081 (code only, resumed from the 06:05 checkpoint and rebased
  onto main `3eb2fdb`): `bmk.security_settings.admin_mfa_enforced` ships
  false, `bmk.require_admin_aal2()` fails closed for platform/group/company
  admins below AAL2 (JWT `aal` claim; missing/malformed claims rejected),
  enabling — and any change while enforced, including disabling — requires
  a platform admin already at AAL2, and the gate is wired into
  `bmk_add_platform_admin` + `bmk_invite_admin` only (wider admin-RPC
  coverage is a later batch, not claimed). Contract signatures registered
  for `bmk_admin_mfa_status` / `bmk_set_admin_mfa_enforced`; rollback-only
  SQL regression `scripts/ci/admin_mfa_aal2.test.sql` runs in apply_chain.
  NOT live: 0079/0080/0081 await explicit owner approval naming them;
  enforcement stays off until every admin has a verified TOTP factor and
  the client flag is enabled. RTM 0/106, Blueprint review_candidate.

- 2026-12-19: returns / credit-debit note core (code only, OPS-003):
  `src/lib/bmk/returns.ts` ties every return to its original document —
  prices, tax rates and unit costs come from the original lines only,
  cumulative prior + current quantity can never exceed the original,
  unknown/duplicate lines and note-id reuse fail closed. Sales return
  reverses revenue + output tax against the receivable, restocks at
  original cost against cost of sales, and reclassifies scrapped cost to
  a scrap loss; purchase return reduces the payable, reverses input tax
  and removes inventory at original cost (scrap refused). Balanced
  journal proposals only: at that point no screen, RPC, persistence or
  stock movement (the screen followed in the batch above),
  so OPS-003 stays unlinked and not accepted; RTM still 0/106, Blueprint
  review_candidate, no migration, no Lovable credits. The 46 unlinked
  RTM requirements were re-checked this run: they are genuinely unbuilt
  (governance, future packs/industries), so no further links were added.

- 2026-12-19: RTM traceability expansion (#302): links 44 -> 60 in
  `docs/rtm/traceability.json` against main `3b820a5`, adding FIN-012,
  FIN-022, FIN-026, FIN-027, FIN-028, OPS-005, EDU-002..EDU-007, ENT-001,
  ENT-005, ENT-009 and PLT-014, each resolving to a real area id, contract
  RPC and existing evidence path; vitest floor raised 44 -> 60 so the
  expansion cannot silently regress. A resolved link is not acceptance,
  not completeness and not live proof: RTM accepted still 0/106, Blueprint
  review_candidate, 46 requirements remain explicitly unlinked, and
  0079/0080 remain code only. No migration, no Lovable credits.

- 2026-12-19: Lovable Security ten-finding closure (code only): migration
  0080 makes translation/role helpers internal-only, revalidates inviter
  authority at invite claim, binds 0041 receive/invoice/deliver actions to
  the actor's assigned branch (not a caller-supplied branch), requires write
  permissions for recurring rules/account classification/asset categories,
  removes direct client reads of legacy journal/bank/chart tables, and hides
  the disabled GL chart in partners/treasury/inventory/tax workspaces.
  Rollback-only regression wired into apply_chain. NOT live: 0080 remains
  code only until owner-approved managed application, live verification, and
  Advanced checks re-run. No Lovable credits spent on this GitHub fix;
  RTM still 0/106, Blueprint review_candidate.

- 2026-12-19: governed AR/AP settlement readiness (code only): migration
  0079 adds `bmk_generate_ar_receipt_request` /
  `bmk_generate_ap_payment_request` — server-computed balanced lines from
  the draft receipt/payment (cash GL vs customer/supplier control, full
  amount, unallocated remainder on-account), submitted through the governed
  maker/checker/poster path or atomic direct post under the company's 0073
  policy, duplicate active requests refused, allocation snapshot frozen and
  revalidated fail-closed at posting, `paid_amount`/document POSTED applied
  only on actual posting via `apply_governed_source`; reject/cancel leaves
  the document DRAFT. This closes the gap 0071 would otherwise open live
  (direct posters revoked, no governed document path). Client:
  `arapSettlement.ts` exact 4dp oldest-first multi-invoice allocation +
  aging buckets; treasury forms allocate oldest-first (excess on-account)
  and submit via the new RPCs only when
  `VITE_BMK_ARAP_GOVERNED_0079_APPLIED=true` after managed application +
  live verification. Rollback-only SQL regression wired into apply_chain.
  NOT live: 0079 remains code only; 0070-0078 were applied live by owner-approved
  managed application (live registry 82). A new explicit owner approval
  naming 0079 is required before its managed application or credit use. No Lovable
  credits spent; RTM still 0/106, Blueprint review_candidate.

- 2026-12-19: Lovable Security six-finding closure (code only): migration
  0078 scopes invites to platform/tenant-wide group admins, scoped group
  admins, or own-company operational invites; expires/revokes invites and
  prevents expired/revoked reactivation; requires active membership for
  company/group admin and workflow roles (closing former-admin posting-policy
  and deleted-collaborator 0011/0046 paths); branch-filters remaining 0041
  procurement/sales workspaces; and hides the chart in AP/AR/procurement/
  sales/assets when GL is disabled, including explicit disable on unmanaged
  tenants. Rollback-only regression wired into apply_chain. Applied live
  by owner-approved managed application (live registry 82); Advanced
  checks re-run pending. No Lovable credits spent on this GitHub fix;
  RTM still 0/106, Blueprint review_candidate.

- 2026-12-19: durable calculation persistence & readiness (code only):
  migration 0077 adds one governed store for all eight calculation suites
  (income-tax, billing, payroll, consolidation, parallel-ledgers,
  financial-engines, end-of-service, inventory-costing):
  `bmk.calculation_runs` + append-only events, RLS on, direct table access
  revoked for anon/authenticated, SECURITY DEFINER RPCs only
  (workspace/get/save/transition) enforcing tenant/company/branch scope,
  suite module gate, bounded JSON payload/result, SHA-256 envelope hash,
  idempotent replay (same key + different content conflicts), optimistic
  versioning, draft-only edits, and maker/reviewer/approver separation.
  Saving never posts a journal. Client: canonical-JSON envelope
  (`calculationPersistence.ts`), shared bilingual panel under every suite
  workspace; until `VITE_BMK_CALCULATION_PERSISTENCE_0077_APPLIED=true`
  after managed application + live verification, the panel exports a
  portable envelope and explicitly does not claim a server save.
  Rollback-only SQL regression wired into apply_chain. NOT live:
  0070-0077 remain code only, live registry still 71, Lovable credits
  exhausted, five Security findings still open until managed application
  - live verification + Advanced checks re-run. No Lovable credits spent;
    RTM still 0/106, Blueprint review_candidate.

- 2026-12-18: Nexus-5Batch-5/5 parallel ledgers & multi-GAAP suite
  (code) — FINAL batch of the owner's five-batch order, no sixth batch:
  new `parallel-ledgers` area (module `gl`, Financials) renders
  `ParallelLedgersWorkspace` — bilingual formal AR/EN tabs for ledgers
  & trial balances, GAAP differences, reconciliation, and close &
  controls. `parallelLedgers.ts` is the executable core for RTM
  FIN-024 and the owner rule that the governing accounting principle
  is configurable per entity/jurisdiction, never IFRS imposed: ledger
  set with exactly one primary, per-ledger principle/currency/fiscal
  calendar/reporting purposes, exactly one ledger per purpose and
  exactly one consolidation ledger per entity (double-count refused);
  common postings reach every ledger, ledger-specific postings exactly
  one, unbalanced/duplicate/unknown-target entries fail closed; trial
  balance and profit per ledger (acceptance: primary profit 270,000,
  tax profit 350,000 after +50,000 tax depreciation on a 500,000 asset
  over 5 vs 10 years, +50,000 revenue timing on a 200,000 contract at
  100% vs 75%, and an 80,000 provision recognised in the primary
  only); GAAP-difference generators for depreciation life, revenue
  timing, provision recognition, capitalisation and inventory
  valuation as balanced signed ledger-specific proposals;
  primary-vs-parallel reconciliation explained by category with any
  unexplained remainder reported, never plugged; independent period
  close per ledger (open -> soft_closed -> closed, reopen only by a
  different approver, closed periods refuse posting) with a closing
  proposal to that ledger's retained earnings; ledger-specific
  reversal leaving other ledgers untouched; presentation-currency
  translation tying exactly through a CTA line; adjustment controls
  draft -> reviewed -> approved -> posted with separation of duties
  and posted immutability. Honest boundary on screen:
  calculation/proposals only — nothing saved/posted; ledger
  persistence awaits an owner-approved Lovable managed migration
  (0070-0076 also still code only), posting then follows the
  per-company policy. No migration, no live-DB change, no logo/theme
  change, no Lovable credits; RTM still 0/106 (FIN-024 not accepted),
  Blueprint review_candidate.

- 2026-12-18: Nexus-5Batch-4/5 group consolidation & intercompany suite
  (code): new `consolidation` area (module `gl`, Financials) renders
  `ConsolidationWorkspace` — bilingual formal AR/EN tabs for acquisition
  & NCI, eliminations & worksheet, translation & associates, and
  matching & controls. `consolidation.ts` is the executable core for
  RTM FIN-026 (intercompany/Gate 4, the largest remaining P1 finance
  scope with no screen or core): IFRS 3 goodwill under proportionate and
  fair-value (full-goodwill) NCI bases with bargain-purchase gain and a
  documented-control-basis gate at/below 50% (acceptance: 80% for
  960,000 over net assets 1,000,000 = NCI 200,000, goodwill 160,000;
  full goodwill 210,000 at NCI fair value 250,000); IFRS 10 NCI
  roll-forward attributing losses into a debit balance (200,000 +
  30,000 + 2,000 - 10,000 = 222,000); balanced elimination journals for
  investment-vs-equity, intercompany balances (mismatch reported, never
  plugged), intercompany sales with unrealised profit in inventory
  (500,000 at 20% margin, 40% unsold = 40,000; upstream NCI bears
  8,000), loan interest, dividends (NCI share stays a real
  distribution) and intra-group asset transfers released through excess
  depreciation; IAS 21 foreign-operation translation (closing/average/
  historical/dividend rates, CTA 48,250 in OCI split parent/NCI, FC
  balance enforced); IAS 28 equity method with loss cap at zero carrying
  amount and unrecognised-loss tracking (400,000 + 60,000 - 15,000 -
  20,000 = 425,000); IFRS 10 ownership change without loss of control
  as an equity transaction and loss-of-control disposal with retained
  interest at fair value (gain 182,000); consolidation worksheet
  aggregating entity trial balances plus eliminations to an exactly
  balancing consolidated balance (duplicate/unbalanced entities fail
  closed); intercompany matching with tolerance and differences listed
  with both sides; pack controls draft -> matched ->
  eliminations_reviewed -> approved -> published with preparer/
  reviewer/approver/publisher separation. Honest boundary on screen:
  calculation/proposals only — nothing saved/posted, no consolidated
  statements published; cross-company access stays restricted to users
  authorised in the group companies for intercompany (owner rule);
  entity packs and persistence await an owner-approved Lovable managed
  migration (0070-0076 also still code only), posting then follows the
  per-company policy. No migration, no live-DB change, no logo/theme
  change, no Lovable credits; RTM still 0/106 (FIN-026 not accepted),
  Blueprint review_candidate.

- 2026-12-18: Nexus-5Batch-3/5 HCM payroll suite (code): new `payroll`
  area (module `hr_payroll` — the code already existed in the module seed /
  trial signup and RTM ENT-001 but had no area, screen or calculation core;
  end-of-service was the only people calculation) renders
  `PayrollWorkspace` — bilingual formal AR/EN tabs for payslip, payroll
  run & WPS summary, leave & employee loans, and maker/checker run
  controls. `payroll.ts` is the executable core: basic + fixed allowances
  prorated by paid days, overtime from an exact rational hourly rate,
  social insurance on the contributory wage bounded by caller floor/cap
  with employee/employer shares separate, progressive income tax after
  non-taxable items, employee insurance and the personal exemption, a loan
  instalment capped at a caller share of take-home with the excess carried
  forward (never a negative net), employer cost with EOSB accrual and a
  balanced journal proposal (acceptance: gross 14,721.15, employee
  insurance 1,320 on the 12,000 cap, tax 785.17, net 10,915.98, employer
  cost 17,381.15); run totals with duplicate employees refused and
  cost-centre totals reconciling to employer cost; WPS summary paying
  positive nets only, accounts masked, shared-account fraud flag; leave
  accrual/encashment; loan schedules summing exactly; run lifecycle
  draft -> calculated -> reviewed -> approved -> paid with calculator
  unable to review/approve and approver unable to pay; signed retro
  arrears/recovery. Jurisdiction honesty on screen and in code: insurance
  rates, caps/floors, tax brackets, multipliers and accrual rates are
  caller inputs per enacted Egypt/Saudi/UAE rules, never hard-coded law.
  Honest boundary: calculation/proposals only — no employee records,
  attendance, WPS file, payment or posting; persistence and restricted
  salary-data access await an owner-approved Lovable managed migration
  (0070-0076 also still code only), posting then follows the per-company
  policy. Entitlement catalog now derives 11 module codes from AREAS. No
  migration, no live-DB change, no logo/theme change, no Lovable credits;
  RTM still 0/106 (ENT-001 not accepted), Blueprint review_candidate.

- 2026-12-18: Nexus-5Batch-2/5 subscription billing suite (code): new
  `billing` area (module `gl`, Financials) renders `BillingWorkspace` —
  bilingual formal AR/EN tabs for quote/invoice, mid-cycle proration,
  collection/dunning and deferred revenue. `billing.ts` is the executable
  core for AI_STATE next task 2 (payments before any commercial push):
  seat x module quote with discount before tax and largest-remainder line
  nets (acceptance: (10x50+10x30)x12 = 9,600 gross, -10% = 8,640 net,
  +5% tax 432, total 9,072; Dr receivable / Cr deferred revenue + Cr tax
  payable, tax never revenue), proration crediting unused old plan and
  charging the new plan for remaining days (1,200->1,800, 20/30 days left:
  credit 800, charge 1,200, net due 400; downgrade credit carried, never
  silently refunded), oldest-due-first payment allocation with partial
  remainders exact and overpayment as customer credit, dunning lifecycle
  trial/active/past_due grace/suspended/cancelled with fail-closed access
  and recovery on payment, refunds capped at cash paid and not yet
  refunded, IFRS 15 straight-line deferred-revenue recognition summing
  exactly (8,640/12 = 720/month), and payment-event idempotency for a
  future gateway (duplicate event ids apply once, currency mismatch fails
  closed, success is terminal). Honest boundary on screen: calculation/
  proposals only — NO gateway connected, no card data, no published
  prices, nothing saved/charged/posted; live collection still awaits a
  confirmed legal entity, a gateway account, owner-approved pricing and
  an owner-approved Lovable managed migration for persistence/webhooks
  (0070-0076 also still code only). No migration, no live-DB change, no
  logo/theme change, no Lovable credits; RTM still 0/106, Blueprint
  review_candidate.

- 2026-12-18: Nexus-5Batch-1/5 income-tax suite (code): new `income-tax` area (module `tax`,
  Financials section) renders `IncomeTaxWorkspace` — bilingual formal AR/EN
  tabs for current tax, deferred tax and reconciliation/effective rate.
  `incomeTax.ts` adds the IAS 12 current-tax core (accounting profit adjusted
  for permanent/temporary differences, fail-closed loss-utilisation caps,
  enacted-rate measurement, credits/payments as settlement not expense,
  prior-period under/(over) provision, net payable/(receivable), balanced
  journal proposal; acceptance: taxable 1,000,000 at 9% = 90,000, expense
  92,000 with prior-period 2,000, net payable 27,000 after credits 5,000 and
  payments 60,000), the IAS 12.81 statutory-to-effective reconciliation
  (unexplained remainder reported, never plugged; effective rate null at
  zero profit) and total tax expense joining current tax with the deferred
  profit-or-loss movement from `deferredTax.ts` (#350, now with its screen:
  gross DTA 12,700 / DTL 9,000 presented net 3,700 when IAS 12.74 conditions
  hold, gross when they do not). Honest boundary shown on screen:
  calculation/proposals only, nothing saved or posted; persistence
  tables/RPCs still await an owner-approved Lovable managed migration
  (0070-0076 also still code only), posting then follows the per-company
  policy. Group relief, loss carry-back/expiry and IFRIC 23 are disclosed
  jurisdiction inputs outside the core. No migration, no live-DB change, no
  logo/theme change, no Lovable credits; RTM still 0/106, Blueprint
  review_candidate.

- 2026-12-18: migration integrity fixes (code only, NOT live-applied):
  0071 snapshot `prevId` corrected to the 0070 snapshot id
  `071d238e-5ee0-45fb-b464-d432559b8fc2` (snapshot chain now enforced by
  `scripts/ci/check_migrations.py`); 0073 `public.bmk_create_journal`
  restored the live gl module gate `PERFORM bmk.require_module(t,c,'gl');`
  (registry row 67) that its redefinition had dropped, asserted by
  `posting_policy.test.sql` now wired into `apply_chain.sh`. Managed
  application of 0070-0076 still pending owner approval; no live migration
  applied here, no Lovable credits.

- 2026-12-18: Lovable Security five findings closure in code (migration
  0076, code only): branch-scoped actors can no longer approve another
  branch's stock transfer or purchase order (company-admin bypass bound to
  the record branch), receive/invoice another branch's PO, or
  deliver/invoice another branch's SO; AP/AR workspaces list only the
  caller's branch plus company-wide invoices; chart workspace requires the
  gl module. Company-wide records (branch_id IS NULL) remain actionable.
  Rollback-only regression `lovable_security_branch_scope.test.sql` runs in
  apply_chain. NOT live: panel closure still needs owner-approved managed
  application of 0070-0076, live verification, and an Advanced checks
  re-run in Lovable. No Lovable credits; RTM still 0/106, Blueprint
  review_candidate.

- 2026-12-18: company_admin signal in the real sign-in MFA gate (code):
  `probeAdminSignal` now also probes `bmk_company_settings_get` once per
  unique (tenant, company) in the user's scopes (deduped by the pure,
  tested `companyAdminProbeScopes`); the server restricts that RPC to
  platform/group/company admins (`can_admin_company`, migration 0011, live),
  so under `VITE_BMK_ADMIN_MFA_ENFORCED=true` a company admin without a
  verified factor is blocked until enrollment, closing the last admin-tier
  gap in the sign-in signal. Flag still default off; remaining for MFA
  go-live: every admin enrolled, server-side AAL2 for admin RPCs, then
  enable the flag. No migration, no live-DB change, no Lovable credits;
  RTM still 0/106, Blueprint review_candidate.

- 2026-12-18: sign-in MFA challenge in the real ManagedWorkspace path
  (code): after password or OAuth sign-in, before the session opens, the
  flow reads the token AAL claim and the account's verified TOTP factors
  over GoTrue REST (`mfa-signin.ts` pure decision + `MfaChallengeCard`
  bilingual formal AR/EN). Any account with a verified factor below AAL2
  must complete the 6-digit challenge — enrollment is the opt-in — and the
  session opens only on the upgraded AAL2 token GoTrue returns (verify
  response parsed fail-closed in `mfa-rest.ts`); cancelling or a blocked
  attempt signs the half-open AAL1 session out, and a later refresh of the
  pre-challenge token cannot replace the AAL2 session. With
  `VITE_BMK_ADMIN_MFA_ENFORCED=true` (still default off), platform/group
  admins without a verified factor are blocked until enrollment, using the
  same server-authorized overview RPCs as navigation as the admin signal;
  an undeterminable admin state fails closed. (The company_admin tier was
  added to that signal later the same day; see the entry above.) Honest
  limits: no server-side AAL2 enforcement for admin RPCs, flag still
  off — MFA is not fully live.
  No migration, no live-DB change, no Lovable credits; RTM still 0/106,
  Blueprint review_candidate.

- 2026-12-18: end-of-service benefit engine + screens (code): new
  `end-of-service` area (module `gl`, Financials section) renders
  `EndOfServiceWorkspace` — bilingual formal AR/EN UAE / Saudi Arabia tabs
  computed by `endOfService.ts` in integer minor units with exact rational
  arithmetic and fail-closed inputs. UAE per Federal Decree-Law 33/2021
  Article 51 (no entitlement before one continuous year; 21 days of last
  basic wage per year for the first five years, 30 days thereafter,
  fractions pro-rated by whole month after year one, daily = basic/30,
  two-year cap applied conservatively as 24 x monthly basic with the
  total-wage reading disclosed, no resignation reduction; acceptance:
  basic 10,000 x 8 years = 65,000, 30 years capped at 240,000). Saudi
  Arabia per Labour Law Articles 84-85 (half month of last wage incl.
  fixed allowances per year for the first five years, full month
  thereafter; resignation fractions 0 / one third / two thirds / full;
  acceptance: wage 12,000 x 7 years = 54,000, resignation 36,000).
  Article 87 exceptions and special regimes (DIFC/ADGM/citizens' pensions)
  are disclosed as out of scope; references are not legal advice. Balanced
  Dr EOSB expense / Cr EOSB provision proposal for the total payable plus
  the current-year accrual. Honest boundary shown on screen:
  calculation/proposals only, nothing saved or posted; persistence
  tables/RPCs still await an owner-approved Lovable managed migration
  (0070-0075 also still code only), posting then follows the per-company
  policy. No migration, no live-DB change, no Lovable credits; RTM still
  0/106, Blueprint review_candidate.

- 2026-12-18: inventory costing screens (code): new `inventory-costing`
  area (module `inventory`, Commercial section) renders
  `InventoryCostingWorkspace` — bilingual formal AR/EN tabs comparing FIFO
  layers with the moving weighted average on the same receipts/issue
  (100x10 + 50x12, issue 120: FIFO 1,240 vs average 1,280) with a balanced
  cost-of-sales journal proposal, landed-cost allocation by value with
  IAS 2.16 expense categories refused on screen, and lower-of-cost-and-NRV
  measurement with capped reversal (IAS 2.33) plus balanced write-down /
  reversal proposals, all computed by `inventoryCosting.ts` with
  fail-closed inputs (over-issue rejected). Honest boundary shown on
  screen: calculation/proposals only, nothing saved or posted; persistence
  tables/RPCs still await an owner-approved Lovable managed migration
  (0070-0075 also still code only), posting then follows the per-company
  policy. No migration, no live-DB change, no Lovable credits; RTM still
  0/106, Blueprint review_candidate.

- 2026-12-18: financial engines screens (code): new `financial-engines`
  area (module `gl`, Financials section) renders
  `FinancialEnginesWorkspace` — bilingual formal AR/EN tabs for Prepaid
  (schedule table + balanced first-period journal proposal, acceptance
  example 120,000/12 = 10,000), Accrual (IAS 37 provision roll-forward,
  settlement difference, IFRS 9 ECL) and Revenue (IFRS 15 relative-SSP
  allocation, progress-capped cumulative/period revenue, contract
  asset/liability), all computed by `financialEngines.ts` with fail-closed
  input errors. Honest boundary shown on screen: calculation/proposals
  only, nothing saved or posted; persistence tables/RPCs still await an
  owner-approved Lovable managed migration (0070-0075 also still code
  only), posting then follows the per-company policy. No migration, no
  live-DB change, no Lovable credits; RTM still 0/106, Blueprint
  review_candidate.

- 2026-12-18: executable inventory costing engine (code):
  `src/lib/bmk/inventoryCosting.ts` implements IAS 2 as a pure calculation
  core — FIFO layers and moving weighted average in integer milli-units /
  minor units with exact cost conservation through rounding, fail-closed
  over-issue (no negative inventory), landed-cost capitalisation of
  IAS 2.11 categories allocated by value (largest remainder) while
  IAS 2.16 expense categories (abnormal waste, storage, admin overhead,
  selling) and unknown categories are refused, lower-of-cost-and-NRV
  measurement, and write-down reversal capped at the prior write-down and
  original cost (IAS 2.33). Balanced COGS / write-down / reversal journal
  proposals only: posting stays on the governed path, server remains
  authority. No migration, no live-DB change, no screen, no Lovable
  credits; tables/RPCs/screens/reports and live acceptance remain
  pending, RTM still 0/106, Blueprint review_candidate.

- 2026-12-18: executable financial engines (code): `src/lib/bmk/financialEngines.ts`
  implements the owner-approved Prepaid / Accrual / Revenue design as a pure
  calculation core — integer minor units, largest-remainder allocation that
  always sums to the source amount, straight-line prepaid/deferred-revenue
  schedules (120,000/12 = 10,000 acceptance example) with closed-period and
  idempotency guards, IAS 37 provision roll-forward, accrual settlement
  difference, IFRS 9 ECL (exposure x PD x LGD), one-time auto-reversal guard,
  IFRS 15 relative-SSP allocation, progress-capped recognition, contract
  asset/liability and constrained variable consideration. Proposals only:
  posting stays on the governed path, server remains authority. No migration,
  no live-DB change, no Lovable credits; tables/RPCs/screens/reports and live
  acceptance remain pending, RTM still 0/106, Blueprint review_candidate.

- 2026-12-18: executable accounting seeds (#300, code): `src/lib/bmk/accountingSeeds.ts`
  makes COA_SEEDS_AR_EN.md executable — COA template + structural validation
  (unique codes, parents, leaf-only posting, control dimensions),
  deterministic account determination (explicit > partner/item/tax >
  company table > template, fail-closed), balanced journal builders in
  integer minor units (sales/purchase/goods-receipt/customer-receipt, VAT on
  VAT accounts), numbering `{TYPE}-{YYYY}-{seq:06}` no-reuse allocator
  semantics, Maker/Checker/Poster SoD state machine. Pure module + tests;
  no migration, no live seed apply, no live-DB change, no Lovable credits;
  server remains authority, RTM still 0/106.

- 2026-12-18: admin MFA enrollment UI (code): the gate from the earlier
  batch had no way for anyone to enroll, so enforcement could never be
  switched on safely. `AdminMfaEnrollment` (Configuration Center, bilingual
  formal AR/EN) lists verified TOTP factors, enrolls via QR + manual setup
  key, verifies the 6-digit code, and removes factors only after explicit
  confirmation; stale unverified factors are cleared on re-enroll. Calls go
  over GoTrue REST with the live session token (`src/lib/security/mfa-rest.ts`)
  because the real ManagedWorkspace sign-in issues its token via REST and
  the Supabase JS client holds no session for password users — the earlier
  gate wiring in `supabase-provider.ts` is therefore NOT on the real sign-in
  path and must not be described as such. MFA is still NOT enforced/live:
  remaining are every admin enrolled, an admin-role signal in the real
  sign-in path, sign-in challenge UI, and server-side AAL2 for admin RPCs.
  No migration, no live-DB change, no Lovable credits; RTM still 0/106.

- 2026-12-18: RTM traceability expansion (#302, code+docs): links 10 -> 44
  in `docs/rtm/traceability.json` (PLT/FIN/OPS/EDU core; every SCR/RPC/
  evidence path verified real before push) and CI enforcement via
  `src/test/rtmTraceability.test.ts` (vitest required checks fail on broken
  links or unrecorded acceptance claims) — no workflow-file edit needed.
  62 requirements explicitly unlinked; RTM accepted still 0/106, Blueprint
  review_candidate. No migration, no live-DB change, no Lovable credits.
  Theme/logo note: main navy & gold theme already applied in PR #324;
  PR #329 (transparent-logo integration) is conflicted (dirty) after
  #330/#332 merged and must be rebased before merge — do not merge as-is.

- 2026-12-18: admin MFA (TOTP) + CSP hardening (code): fail-closed admin
  MFA gate in `src/lib/security/admin-mfa.ts` (admin roles or `*.admin`
  permissions; AAL2 allow, verified factor -> challenge, none -> enroll,
  unknown state never allows) with a structural Supabase `auth.mfa.*`
  adapter (enroll/challenge/verify, verified-factor listing) and unit
  tests. Wired into the real session provider sign-in/restore behind
  `VITE_BMK_ADMIN_MFA_ENFORCED` (default false; enable only after every
  admin has a verified factor, plus server-side AAL2 enforcement for admin
  RPCs — neither done yet, so MFA is NOT live). Report-only CSP gained
  worker/manifest/media/frame source restrictions; broad policy stays
  Report-Only pending violation review, narrow policy stays enforced.
  No migration, no live-DB change; RTM still 0/106.

- 2026-12-18: approved logo + main theme (owner directive "نفذ وانشر"):
  owner-approved BMK logo (Business . Management . Knowledge / Nexus Cloud
  ERP, symbol unchanged, resized/compressed only, embedded as data URI in
  `src/assets/nexus-cloud-erp-logo.ts` because the GitHub snapshot route is
  UTF-8 only) on sign-in BrandPanel, workspace header, command-center
  sidebar and favicon. Main theme is now Nexus navy & gold (light
  #F6F8FC/#0A234E/#1B3A6B, gold #C9A227/#E8C96A accent, navy sidebar) as
  DEFAULT_THEME `bmk`, with `midnight-executive` recolored as its dark
  counterpart; other themes remain selectable, animated logo pending owner
  approval later. No migration, no live-DB change; RTM still 0/106.

- 2026-12-18: executable module/entitlement catalog (#301, code):
  `src/lib/bmk/entitlements.ts` — fail-closed AllowedAccess
  (subscription AND subscribed AND company-activated AND role AND scope,
  every failing term reported), catalog derived from `AREAS` (10 module
  codes, 21 areas, no drift), family 31 recorded owner-confirmed with no
  invented module code, setup profiles distinct from pricing tiers
  (activate only subscribed modules, preserve explicit disables).
  `entitlements.test.ts` executes negative tests N1–N8. Presentation-side
  mirror only; server RPC/RLS remain the authority. No migration, no
  live-DB change; RTM still 0/106, Blueprint review_candidate.

- 2026-12-18: legal/SEO batch (code): public bilingual (formal Arabic RTL +
  English) /terms and /privacy for Nexus Cloud ERP by BMK Nexus
  (BMK = Business . Management . Knowledge), footer links, sitemap entries,
  and root/index title/description naming correction (product Nexus Cloud
  ERP, company BMK Nexus; logo symbol unchanged). Honest active-development
  status; no operator/licence/registration details and no governing-law
  claim; contact info@bmknexus.com. Payments/subscriptions still NOT done
  and not offered through the website. Migrations 0070-0075 remain code
  only, not live.

- 2026-12-18: PR #319 merged (main `80fdc68`, governed generation 0075 +
  generation UI, head `2e43d01`); Lovable synced 04:55:20Z, is_published.
  PR #318 merged (main `5df771a`), published free, live bundle
  verified (bank-reconciliation 0074 gate message present, flag off).
  Governed generation (migration 0075, code only): legacy depreciation/
  recurring direct posters were revoked in 0060, leaving manual-line entry
  only with no register link. 0075 adds server-generated depreciation
  (register-computed lines) and recurring (template lines) governed requests,
  duplicate-per-period guard, and register side effects (depreciation_runs +
  accumulated depreciation; recurring_runs + next_run) applied only at
  posting (maker/checker/poster or atomic direct policy). UI generation
  section gated by `VITE_BMK_GOVERNED_GENERATION_0075_APPLIED`. NOT live
  until owner-approved managed application of 0070-0075 + live verification.
  Workflow CI wiring for the new SQL regressions remains blocked by the
  GitHub App workflows permission (403, see #303); patch kept locally.

- 2026-12-18: canonical bank reconciliation (migration 0074, code only) —
  0071 bank import/match validated legacy `public.cash_accounts` /
  `public.journal_lines` while treasury/governed journals live in `bmk.*`,
  so it could never reconcile real data. 0074 adds `bmk.bank_statement_lines`
  (dedupe key, one-match-per-journal-line), scoped workspace/import/match
  RPCs (treasury permissions, exact-amount posted-line match, audit), revokes
  the legacy-table RPCs, and wires Treasury UI (governed posting defaulting
  to treasury receipt; bank reconciliation gated by
  `VITE_BMK_BANK_RECONCILIATION_0074_APPLIED`). Assets/recurring governed
  inboxes now default to depreciation/recurring kinds. NOT live until
  owner-approved managed application of 0070-0074 and live verification.

- 2026-12-18: per-company posting policy (owner directive) — Setup Wizard and
  Configuration Center choose `direct` (save posts automatically, for companies
  without enough users) or `maker_checker_poster` (safe default); migration
  0073 enforces it server-side for manual journals and governed requests with
  balance/period/account/scope/audit checks retained. Code only until
  owner-approved managed application of 0070-0074 and live verification.

- 2026-12-18: PR #315 merged (0069 sync, 0070 accounts ACL, 0071 governed
  maker/checker/poster posting + bank import/match, contract types) — code
  only, NOT live; live apply of 0070-0074 needs owner-approved Lovable
  managed path (credit question explicit). Governed inbox UI gated by
  VITE_BMK_GOVERNED_POSTING_0072_APPLIED until verified live. VAT 0068/0069
  applied live earlier (registry 71). RTM still 0/106.

- Migration registry **69 rows live** after 0066/0067 (reported 2026-12-17;
  journal 68 entries idx 0–67, prefix 0056 absent, 0030 duplicated). Exactly
  one live row has no repository file: the former tail row 67, a morning
  2026-12-17 security migration applied live before 0066 — see
  `docs/security/missing-security-migration-reconciliation_AR_EN.md`
  (managed read-only fingerprint/content recovery, recreate identical, never
  re-run; registration is not acceptance). **#270 closed live**
  (`bank_statement_lines` isolation, 0066+0067). VAT fix in progress as
  **0068** (prepared in this change; code only until managed application).
  P0 exposures closed (legacy write RPCs revoked, journal tables SELECT-only
  for authenticated, `lease_posting_requests` RLS on).
- PR #212 (docs checkpoint), PR #217 (setup draft persistence, merge
  `ae1b78e`), PR #218 (GOV-002 evidence gap, merge `2336336`, closes #214)
  PR #220 (Maker/Checker reject + reversal, merge `c47c5df`, closes
  #213) and PR #222 (README/PROJECT_STATE checkpoint, merge `bf4acec`,
  closes #215) merged 2026-12-16. Repository journal now includes 0062–0067;
  0062–0065 timestamps matched live registry rows, but registration alone
  does not prove acceptance/verification live.
- GOV-002 remains partial / not accepted; RTM 0/106.
- 2026-12-17 merges (all 7/7 checks on exact head, verified independently):
  PR #232 (#231 onboarding jurisdiction test), PR #234 (#233 bank-statement
  ACL CI wiring; the production `bank_statement_lines` exposure was later
  closed live as #270 via 0066/0067, registry 69 rows), PR #236 (#235 PLT-009 evidence), PR #242 (#241 FIN-002 opening
  balance CI), PR #237 (#228 O2C VAT/tenant isolation), PR #238 (#229 Sales
  action notices), PR #240 (#239 branch-scoped journal authorization).
- Lovable free Publish 2026-12-17 exposed that untracking `.env` (PR #226)
  broke the live build config; `.env` restored publishable-only (see
  AI_LESSONS). Verify live after every publish.
- Commercial readiness ~45–50/100; RTM formal acceptance still the gap;
  legal/SEO done in code (this batch); payments not yet done.

## Open claims

- PR #329 (transparent-logo integration) is closed; the approved
  transparent logo landed via #331/#332/#333. Do not reopen #329. Open
  `ai-task` issues: #298 (data dictionary remainder: ALTER-merged columns +
  bilingual labels), #300 (executable seeds merged in PR #337; issue closure
  pending), #302 (RTM traceability expanded to 60 links in PR #364; 46 unlinked, genuinely unbuilt),
  #303 (workflow docs classification blocked on the GitHub App workflows
  permission, 403 on `.github/workflows/**` — needs App permission or an
  owner push; prepared patch kept locally by Baz).

## Next tasks (in order)

1. Group 1 closure (owner groups order 2026-12-19): 0082 is already
   applied live (registry 88, PR #373) and must NOT be re-applied; the
   Advanced checks re-run after it showed 18 findings, closed in code
   only by migration 0083 (PR #375, main 16b3bc7; state PR #376).
   Remaining Group 1 blockers, documented here so no run repeats closed
   work: (a) live application of 0083 needs explicit owner approval
   naming 0083 (the recorded 2026-12-19 approval named 0082 only),
   then registry verification and a fresh Advanced checks re-run;
   (b) MFA enforcement stays OFF until every admin enrolls a verified
   TOTP factor (0 among 3 users at last check), then server
   enforcement + `VITE_BMK_ADMIN_MFA_ENFORCED`. VAT return workspace
   and Maker/Checker/Poster SoD are built; no separate VAT/SoD code
   gap is recorded. Group 2 core-accounting E2E closing journey evidence landed
   2026-12-19 (see Verified state; flags/RPCs from PR #374 not redone);
   remaining Group 2 honesty: dedicated CSV/XLSX/print exports for the
   budgets and tax/VAT workspaces (governed-posting, period-close,
   recurring, fixed-assets, lease schedule/requests and bank-statement
   exports done 2026-12-19), then Group 3 operations.
2. Payments before any commercial push: billing core + screens done in
   code 2026-12-18 (Nexus-5Batch-2/5); remaining is owner/legal-gated —
   confirmed legal entity, gateway account, approved pricing, managed
   persistence/webhook migration, then live collection verification.
   Legal pages /terms + /privacy and SEO naming/sitemap done in code;
   no operator/licence details until the owner supplies them.
3. Admin MFA go-live: enrollment UI, the real-path sign-in challenge and
   the platform/group/company admin signal done 2026-12-18 (verified
   factor always challenged; enforced admins of any tier without a factor
   blocked, flag default off) and server-side AAL2 (0081) live;
   remaining: every admin enrolled (0 verified TOTP factors among
   3 users at last check), then enable server enforcement and
   `VITE_BMK_ADMIN_MFA_ENFORCED` (not fully live yet). CSP enforcement
   after Report-Only review.
4. Close P0 RTM requirements one by one with acceptance evidence + tests;
   RTM stays 0/106 accepted until independent acceptance.
5. Remaining honestly: the 18-finding Security closure proof in the
   Advanced checks panel after 0083 applies live (0082 live, registry
   88; 0083 code only); persistence for the calculation
   suites (income tax, billing, payroll, consolidation, parallel
   ledgers) behind owner-approved managed migrations; live gateway,
   pricing and legal entity before any collection; admin MFA
   go-live (enrollment + server AAL2 + flag); Resend/Nexus contact
   delivery proof; #299/#303 workflow-permission items; missing
   live row 67 exact text; RTM acceptance 0/106 and Blueprint
   ratification (review_candidate, Codex vote) still pending. No
   capability above may be marketed as live before acceptance
   evidence.

## Blockers / owner decisions pending

- Legal entity/country for BMK Nexus: unconfirmed.
- Live DDL / publishing / auth / secrets: Bassem approval required, always.
- Missing security-migration file (former registry row 67): managed
  read-only reconciliation pending owner approval incl. explicit credit
  question; never re-run it, never renumber applied tags, 0068 reserved
  for the VAT fix. See
  `docs/security/missing-security-migration-reconciliation_AR_EN.md`.

## Do not redo / do not break

- Do not re-apply or edit migrations 0060/0061 or 0066/0067; do not re-run
  the missing morning security migration once recovered; do not reopen legacy write
  paths; do not weaken required checks (`verify`, `static-and-migrations`,
  `db-reproducibility`); do not work from a state older than this file.

## Owner update 2026-12-18 — financial engines

Prepaid Engine, Accrual Engine and Revenue Engine added to Blueprint/architecture spec `docs/blueprint/FINANCIAL_ENGINES_PREPAID_ACCRUAL_REVENUE_AR_EN.md`; design approved, implementation/acceptance pending. Logo/main theme applied separately in PR #324.
