# بذور المحاسبة / Accounting Seeds — COA, Determination, Numbering, Workflow — Wave 1 (#300)

Status: `review_candidate` · **PROPOSED template — no live seed apply, no DDL** · RTM 0/106. Account codes below are a proposed template, not live rows; live seeding stays via `bmk_seed_accounts` / UECOA candidate path after owner approval. A1/A2/A7-dependent rules marked PROPOSED/gated.

## 1) COA template (proposed, ≥5 levels, leaf-only posting)

| Code | EN | عربي | Type | Postable |
|---|---|---|---|---|
| 100000 | Assets | الأصول | Asset | no |
| 110000 | Current assets | أصول متداولة | Asset | no |
| 111000 | Cash & banks | النقدية والبنوك | Asset | no |
| 111100 | Cash on hand | النقدية بالصندوق | Asset | yes |
| 111200 | Bank — operating | البنك — تشغيلي | Asset | yes |
| 112100 | Trade receivables | الذمم المدينة التجارية | Asset | yes (control: customers) |
| 113100 | Inventory | المخزون | Asset | yes (control: items) |
| 114100 | VAT input recoverable | ضريبة مدخلات قابلة للاسترداد | Asset | yes |
| 200000 | Liabilities | الخصوم | Liability | no |
| 211100 | Trade payables | الذمم الدائنة التجارية | Liability | yes (control: suppliers) |
| 212100 | GR/IR clearing | وسيط استلام/فاتورة | Liability | yes |
| 213100 | VAT output payable | ضريبة مخرجات مستحقة | Liability | yes |
| 300000 | Equity | حقوق الملكية | Equity | no |
| 311100 | Share capital | رأس المال | Equity | yes |
| 312100 | Retained earnings | الأرباح المحتجزة | Equity | yes |
| 400000 | Revenue | الإيرادات | Income | no |
| 411100 | Sales revenue | إيرادات المبيعات | Income | yes |
| 500000 | Expenses | المصروفات | Expense | no |
| 511100 | Cost of goods sold | تكلفة البضاعة المباعة | Expense | yes |
| 512100 | Operating expenses | مصروفات تشغيلية | Expense | yes |

Rules: parent accounts never postable (FIN-001); control accounts require subledger dimension (customer/supplier/item) on every line; code unique per (tenant,company); industry overlays (retail/manufacturing/construction/real-estate/education/nonprofit/energy) and IPSAS public-sector COA are **not** in this batch — open remainder.

## 2) Account determination — deterministic precedence

```
resolve(event, tenant, company, branch, partner/item/tax context):
  1. explicit account on the source document line (validated: same company, postable, active)
  2. partner/item/tax-code determination (customers.receivable_account_id, suppliers.payable_account_id, tax_codes)
  3. company determination table for the event type
  4. template default role above (e.g. GR/IR=212100)
  else FAIL CLOSED — never guess an account, never post to a suspense/loan account by default
```

| Event | Debit | Credit |
|---|---|---|
| Sales invoice (net 1,000 + VAT 150) | 112100 AR 1,150 | 411100 Revenue 1,000; 213100 VAT output 150 |
| Purchase invoice (net 2,000 + VAT 300) | 113100/512100 2,000; 114100 VAT input 300 | 211100 AP 2,300 |
| Goods receipt | 113100 Inventory | 212100 GR/IR |
| Customer receipt | 111200 Bank | 112100 AR |

Balanced examples (arithmetic): sales Dr 1,150 = Cr 1,000+150 ✓; purchase Dr 2,000+300=2,300 = Cr 2,300 ✓. VAT must land on VAT accounts (114100/213100), never a loans/suspense account.

## 3) Numbering series (proposed; existing tables `numbering_schemes`, `document_types`, `document_sequences`)

- Series keyed by (tenant, company, branch?, document_type, fiscal_year); format `{TYPE}-{YYYY}-{seq:06}` e.g. `JE-2026-000001`, `INV-2026-000001`.
- Allocation is atomic at posting/issuance (no gaps from rolled-back drafts: draft numbers are provisional and marked as such); sequence never reused after reversal — reversal gets its own number referencing the original.
- Deterministic test: concurrent allocation ×20 ⇒ 20 distinct numbers, no duplicates, no reuse after cancel.

## 4) Approval workflow & SoD (Maker/Checker/Poster)

```
DRAFT --submit(maker)--> SUBMITTED --approve(checker != maker)--> APPROVED --post(poster != maker, != checker)--> POSTED --reverse--> REVERSAL (new journal)
SUBMITTED --reject(checker, reason required)--> DRAFT/REJECTED
POSTED is immutable: no edit/delete/truncate; correction only by approved reversal (FIN-004).
```

Specified tests: maker=checker denied; checker=poster denied; post before approve denied; edit posted header/line denied; reversal of unposted denied; every transition writes `audit_events` with actor+request_id. Existing evidence: `scripts/ci/bmk_journal_lifecycle.test.sql`, `posted_journal_guards.test.sql`, `lease_posting_sod_candidate.test.sql` (candidates ≠ acceptance).

Refs #300 #283.

## Executable form (2026-12-18)

`src/lib/bmk/accountingSeeds.ts` + `accountingSeeds.test.ts` make this
contract executable: COA template with structural validation, deterministic
determination precedence (fail-closed), balanced journal builders in integer
minor units, numbering allocator semantics, and Maker/Checker/Poster SoD
transitions. Still PROPOSED/no live seed apply; server remains authority.
