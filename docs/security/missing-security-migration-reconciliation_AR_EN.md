# ملف ترحيل الأمان الغائب — توثيق وخطة استعادة آمنة
# Missing security migration file — reconciliation record and safe recovery plan

- **Date / التاريخ:** 2026-12-17 (Asia/Dubai, evening checkpoint)
- **Status / الحالة:** OPEN — documented only. No live read, no DDL, no
  re-run, no commit/push, and no Lovable credits were used for this record.
  مفتوح — توثيق فقط. لم تُجرَ قراءة حية ولا DDL ولا إعادة تشغيل ولا
  commit/push ولم يُستخدم رصيد Lovable في هذا التوثيق.
- **Scope / النطاق:** One live migration-registry row with no file in this
  repository. Nothing else in this document authorizes a schema change.
  صف واحد في سجل الترحيلات الحي بلا ملف في هذا المستودع. لا شيء في هذه
  الوثيقة يأذن بتغيير مخطط.

## 1. Evidence / الأدلة

Live counts below are the counts reported to this task on 2026-12-17 after
0066/0067; they were not re-queried here. Repository counts were read
directly from `drizzle/migrations/` and `drizzle/migrations/meta/_journal.json`.
الأعداد الحية أدناه هي المُبلَّغة لهذه المهمة في 2026-12-17 بعد 0066/0067،
ولم تُعاد قراءتها هنا. أعداد المستودع قُرئت مباشرة من الملفات والـjournal.

| # | Fact / الحقيقة | Evidence / الدليل |
|---|---|---|
| 1 | Repository journal: **68 entries, idx 0–67**, last tag `0067_apply_pending_bank_statement_lines_isolation`. سجل المستودع: 68 مدخلاً idx0–67. | `drizzle/migrations/meta/_journal.json` |
| 2 | 68 `.sql` files in `drizzle/migrations/`, matching the 68 journal tags by name. 68 ملف SQL تطابق وسوم الـjournal بالاسم. | Directory listing; `scripts/ci/check_migrations.py` enforces this correspondence in CI (not run for this docs task). |
| 3 | **Prefix 0056 is absent**: idx 56 = `0055_bmk_entitlement_scope`, idx 57 = `0057_tighten_rpc_permissions`. الرقم 0056 غائب. | Journal idx 56–57 |
| 4 | **Prefix 0030 is duplicated**: idx 30 = `0030_static_balances_by_dimension`, idx 31 = `0030_bmk_fixed_assets`. الرقم 0030 مكرر. | Journal idx 30–31 |
| 5 | Live registry before 0066/0067: **67 rows**, tail id 67, `created_at` 1797500891717, while the journal then had 66 entries (idx 0–65, through 0065). السجل الحي قبل 0066/0067: 67 صفاً مقابل 66 مدخلاً. | `docs/security/bank-statement-lines-270-apply-packet.md` pre-apply snapshot 2026-12-17T18:29:50Z; `PROJECT_STATE.md` migration boundary (report on #283) |
| 6 | Live registry after 0066/0067: **69 rows**; issue **#270 is closed live** (`bank_statement_lines` isolation applied through the managed path). السجل الحي بعد 0066/0067: 69 صفاً، و#270 مغلق حياً. | Reported to this task 2026-12-17; 0066/0067 files + journal idx 66–67 in repo |
| 7 | The extra row is reported as a **morning security migration applied live on 2026-12-17 with no file in the repository**, sitting before 0066 in registry order (the former tail row 67). الصف الزائد مُبلَّغ عنه كترحيل أمان صباحي حي بلا ملف، قبل 0066 في ترتيب السجل. | Reported to this task; in-repo docs record it only as "unexplained row 67 pending managed reconciliation" (`PROJECT_STATE.md`, `docs/AI_STATE.md`) — no name, hash, or content is recorded in the repo |
| 8 | VAT fix prepared as **0068** in the same change; code only until managed application. إصلاح VAT مُعد برقم 0068 في التغيير نفسه؛ كود فقط حتى التطبيق المدار. | Reported to this task; directory listing through 0067 |

### Arithmetic / الحساب

- Journal 68 vs live registry 69 → **exactly one unexplained live row**.
  الـjournal ‏68 مقابل السجل الحي 69 ← صف حي واحد غير مفسَّر بالضبط.
- Before 0066/0067 the gap was already 67 − 66 = 1; adding 0066+0067 to
  both sides (+2/+2) preserved it. **The extra row therefore predates the
  #270 closure and was not created by it.**
  قبل 0066/0067 كانت الفجوة 67−66=1 أصلاً؛ وإضافة 0066+0067 للطرفين أبقتها.
  إذن الصف الزائد سابق لإغلاق #270 ولم ينشأ عنه.
- Anomalies 3 and 4 cancel arithmetically (−1 for missing 0056, +1 for
  duplicated 0030), which is why the highest prefix (0067) plus one equals
  the entry count (68). **They do not explain the live +1**, and neither
  anomaly may be "fixed" by renumbering: applied migration tags/hashes are
  history. الشذوذان يلغي أحدهما الآخر حسابياً ولا يفسّران الصف الحي الزائد،
  ولا يجوز إصلاحهما بإعادة الترقيم؛ وسوم/بصمات الترحيلات المطبقة تاريخ.

## 2. Candidate search / بحث المرشحات

Searched: `docs/` (incl. `docs/security/`, `AI_STATE.md`, `AI_LESSONS.md`,
`AI_DECISION_LOG.md`, `AI_COORDINATION.md`), `PROJECT_STATE.md`, and
`scripts/ci/candidates/`. Result by candidate:

### Already incorporated in a journal migration — cannot by themselves explain a separate extra row
### مضمّنة أصلاً في ترحيل مسجل — لا تفسّر وحدها صفاً إضافياً منفصلاً

| Candidate | Where it already lives / أين توجد أصلاً |
|---|---|
| `lease_posting_sod.sql` | Verbatim body inside `0060_p0_finance_security_hardening.sql` (lease maker/checker/poster section, incl. `bmk.lease_posting_requests` + RLS + revokes). جسمها داخل 0060. |
| `trial_signup_policy.sql` | `bmk_signup_group` section of 0060. |
| `legacy_provisioning_scope.sql` | `bmk_provision_company` revoke section of 0060. |
| `opening_balance_sod.sql` | `bmk_enter_opening_balances` revoke section of 0060. |
| `legacy_autopost_sod.sql` | Legacy automatic-posting revokes section of 0060. |
| `public_journal_direct_write_sod.sql` | Direct journal-table writes section of 0060. |
| `legacy_bank_statement_lines_acl.sql` | Identical to `0066_bank_statement_lines_isolation.sql` (the #270 closure). مطابقة لـ0066. |
| `setup_drafts.sql` | Thin `\ir` include of `0064_bmk_setup_drafts.sql`. |

Note: 0061 and 0067 are companion no-op migrations (`SELECT 1;`) that carry
0060 and 0066 respectively through the managed path; they are journal
entries and registry rows, already counted on both sides.
ملاحظة: 0061 و0067 ترحيلان مرافقان بلا أثر (`SELECT 1;`) يحملان 0060 و0066
عبر المسار المدار؛ محسوبان في الطرفين أصلاً.

### Security-relevant candidates NOT found in any journal migration
### مرشحات أمنية غير موجودة في أي ترحيل مسجل

| Candidate | Content / المحتوى | Why it is only a possibility / لماذا هو احتمال فقط |
|---|---|---|
| `legacy_account_table_acl.sql` | Revoke all on `public.accounts` from PUBLIC/anon/authenticated; grant SELECT to authenticated. | Small ACL-only security change, absent from 0060–0067. No doc records applying it live. تغيير ACL صغير غائب عن 0060–0067، ولا وثيقة تسجل تطبيقه حياً. |
| `legacy_audit_trigger_search_path.sql` | `public.write_audit()` SECURITY DEFINER with `search_path=''`, fully-qualified `public.audit_log`. | Security hardening absent from 0060–0067. No doc records applying it live. تحصين أمني غائب، بلا سجل تطبيق حي. |
| `entitlement_scope.sql` | Remaining-RPC scope guards; its header states `bmk_my_entitlements` scope is enforced by 0055 and this candidate covers the rest. | Partially superseded by 0055; the remainder is not in the journal. مغطى جزئياً بـ0055 وبقيته غير مسجلة. |
| `allocation_config_guard.sql`, `fixed_asset_category_control_guard.sql`, `opening_balance_workflow.sql`, `commercial_invoice_amount_match.sql` | Authorization/workflow guards for allocation, asset-category, opening-balance lifecycle, invoice amounts. | Guard-type changes, but none is described anywhere as applied live that morning. حراسات تفويض/سير عمل، لا وصف لتطبيقها حياً ذلك الصباح. |
| UECOA candidates (`uecoa_*.sql`, 18 files) | Chart-of-accounts lifecycle/allocator/template guards. | No evidence linking any of them to a morning security migration; not excluded either. لا دليل يربطها، ولا استبعاد قاطع. |

Every candidate header says review/disposable-only ("do not apply to a
managed/live database" or equivalent). A candidate file existing in CI is
therefore **not** evidence it was applied live; conversely, if one was
applied through the managed path that morning, the applied SQL may differ
from the candidate file (edited header, composite of several candidates, or
SQL that never existed in this repo).
كل مرشح مكتوب عليه للمراجعة/CI فقط. وجوده ليس دليل تطبيق حي؛ وإن طُبق عبر
المسار المدار فقد يختلف النص المطبق عن ملف المرشح (ترويسة معدلة، تركيب من
عدة مرشحات، أو SQL لم يوجد في المستودع أصلاً).

## 3. What can and cannot be asserted without a managed read
## ما يمكن وما لا يمكن الجزم به دون قراءة مدارة

**Can be asserted / يمكن الجزم به**

1. Exactly one live registry row has no repository counterpart, and it
   predates 0066/0067 (arithmetic in §1). صف حي واحد بلا مقابل، سابق لـ0066/0067.
2. The 0056 gap and 0030 duplication are naming anomalies only; they do
   not account for the extra row. غياب 0056 وتكرار 0030 شذوذا تسمية فقط.
3. `lease_posting_sod` and the other §2 first-table candidates are already
   recorded under 0060 (or 0066/0064); re-applying any of them would be a
   duplicate, not a recovery. مرشحات الجدول الأول مسجلة أصلاً؛ إعادة تطبيقها
   تكرار لا استعادة.
4. Until reconciled, a fresh database replayed from this journal may
   diverge from live by exactly this row's effects — replay parity is
   **not** currently provable. حتى التسوية، إعادة بناء قاعدة جديدة من
   الـjournal قد تختلف عن الحي بأثر هذا الصف؛ التطابق غير قابل للإثبات حالياً.

**Cannot be asserted / لا يمكن الجزم به**

1. The extra row's name, hash, exact SQL, author, or precise apply time —
   none is recorded in the repo. اسم الصف أو بصمته أو نصه أو كاتبه أو وقته الدقيق.
2. That it is `legacy_account_table_acl`, `legacy_audit_trigger_search_path`,
   any other single candidate, a composite, or SQL absent from the repo.
   All remain open. أنه مرشح بعينه أو تركيب أو SQL خارج المستودع؛ الكل مفتوح.
3. That its live effects are still present, were superseded by 0066/0067,
   or are benign. Registration proves a row exists, not current object
   state. أن آثاره ما تزال قائمة أو نُسخت أو حميدة؛ التسجيل يثبت وجود صف لا
   حالة الكائنات الحالية.
4. That 0062–0065 functions are accepted live merely because their
   timestamps matched registry rows (registration ≠ acceptance, as already
   recorded in `PROJECT_STATE.md`). قبول 0062–0065 حياً بمجرد تطابق الطوابع.

## 4. Safe recovery plan / خطة الاستعادة الآمنة

Principles: read-only first; recreate the file **identical** to what was
applied; **never re-run** it on live; no manual SQL/DDL; no renumbering;
0068 stays reserved for the VAT fix. Owner approval is required before any
step that could consume Lovable credits, and the credit question must be
asked explicitly before the managed read, not after.
المبادئ: قراءة فقط أولاً؛ إعادة إنشاء الملف مطابقاً لما طُبق؛ لا إعادة
تشغيل على الحي أبداً؛ لا SQL يدوي؛ لا إعادة ترقيم؛ 0068 محجوز لإصلاح VAT.
موافقة المالك قبل أي خطوة قد تستهلك رصيداً، وسؤال الرصيد صراحة قبل القراءة.

1. **Freeze and back up / تجميد ونسخ احتياطي.** Record owner approval for
   this reconciliation and whether any credit-consuming step is authorized.
   Confirm a restorable managed snapshot/backup identifier and time before
   touching anything. Stop if either is unavailable.
2. **Managed read-only registry dump / قراءة مدارة للسجل فقط.** Through the
   Lovable managed path, read-only: the registry table's columns, then all
   69 rows ordered by id (`id`, hash, `created_at`, and name/statements
   columns if the managed schema stores them). Export verbatim; redact
   nothing except secrets if any appear. This is the fingerprint evidence.
   قراءة أعمدة جدول السجل ثم الصفوف الـ69 مرتبة، مع البصمة والطابع وأي
   اسم/نص محفوظ. هذه أدلة البصمة.
3. **Hash matching offline / مطابقة البصمة خارج الحي.** In CI/disposable
   environment only, compute the registry's hash function (confirm the
   algorithm from rows whose files are known, e.g. 0066/0067) over: every
   journal migration file, every `scripts/ci/candidates/*.sql` file, and
   plausible variants (candidate with header stripped, candidate under a
   managed-migration header, composites of the §2 second-table security
   candidates). A match identifies content; no match means the applied SQL
   is not byte-identical to anything in the repo.
4. **Content recovery if no hash match / استعادة المحتوى عند غياب المطابقة.**
   If the managed read exposes stored statements, that text is the source
   of truth. If it exposes only a hash, recover effects read-only from the
   live catalog (function bodies via `pg_get_functiondef`, grants, RLS
   policies, triggers for the candidate objects in §2) and mark the
   reconstruction as *effect-equivalent, not byte-identical* — never claim
   identity the hash does not prove.
5. **Recreate the file, do not re-run / إعادة إنشاء الملف دون إعادة تشغيل.**
   Commit the recovered SQL as a repository record with a header stating:
   applied live 2026-12-17 (morning, before 0066), registry id/hash/
   `created_at` from step 2, recovered on <date>, **do not re-apply**.
   Placement (journal entry vs `docs/security/recovered/`) is decided only
   after step 6 proves migrator behaviour; default until then is
   `docs/security/recovered/` plus a pointer here, so no tool can pick it
   up as a pending migration by accident.
6. **Prove no-rerun in disposable PostgreSQL / إثبات عدم إعادة التشغيل.**
   In a throwaway database: replay the journal, insert the recovered row
   into a registry copy at its live position, and prove the migrator treats
   it as already applied (hash + timestamp match) while a fresh replay
   including it in order reproduces the live objects from step 4. Only if
   both hold may a journal entry be added (idx renumbering of journal
   metadata only, tags unchanged, reviewed as its own PR). If either fails,
   keep the file out of the journal and record the parity gap explicitly.
7. **Verify and close / تحقق وإغلاق.** Read-only live verification that
   registry count/order are unchanged by the recovery (still 69 + only
   legitimately added rows such as 0068), update this document,
   `PROJECT_STATE.md`, and `docs/AI_STATE.md` with the recovered identity,
   and close the reconciliation only on that evidence.
8. **Stop conditions / شروط التوقف.** Stop and escalate to the owner if:
   the registry dump contradicts §1 arithmetic; the hash matches a file
   already in the journal (duplicate application); stored content contains
   destructive statements; or any step would require manual DDL, a credit
   spend not explicitly approved, or renumbering an applied tag.

### Definition of done / تعريف الإنجاز

- Registry dump archived with the row's id/hash/`created_at` identified.
- Recovered file byte-identical to applied SQL, or explicitly labelled
  effect-equivalent with the hash gap stated.
- Disposable-PostgreSQL proof: no re-run on a live-shaped registry, fresh
  replay parity for the row's objects.
- State docs updated; no live DDL, no re-run, no renumbering occurred.

## 5. Live read-only evidence — 2026-12-17 night / أدلة حية للقراءة فقط

Read-only `query_database` against the Lovable Cloud database (SELECT only;
no DDL, no re-run, no `send_message`, no credits) plus GitHub reads at
`main` `6be1af5ed4d2980f0bff98550b77f92621ff3cbd`:

- Registry `drizzle.__drizzle_migrations`: **69 rows**. Rows 65–69:
  id 65 `3cdba312…` created_at 1797424879000 (= journal 0064),
  id 66 `41c840c1…` 1797430000000 (= 0065),
  **id 67 `21b2d4b56a3e4b0f2c3c9842d7e169fae3d61a6454503853b2204eba3dd2c176`
  created_at 1797500891717 (2026-12-17 09:48:11.717 UTC) — no repo file**,
  id 68 `0b3c5dba…` 1797532195872 (= 0066),
  id 69 `37e97fca…` 1797534141819 (= 0067).
  Registry hash = SHA-256 of the migration file bytes (verified exactly for
  0064–0067); 0068 (`394d5f8a…`) is **not** in the live registry yet.
- The only live function whose body contains a `require_module(…,'tax')`
  gate is `public.bmk_vat_return(uuid,uuid,date,date)`:
  `PERFORM bmk.require_module(t,c,'tax');` immediately after the
  `ledger.read` access check. Its live body is otherwise the 0033 body.
  No repository migration (0033, 0040/0041, 0057–0060 checked; exact-string
  code search over the repo) contains `require_module(t,c,'tax')`.
  Therefore row 67's proven live effect includes adding the tax-module
  entitlement gate to `bmk_vat_return`; whether it changed anything else is
  still unproven (simple reconstructions of that single change do not
  reproduce the row-67 SHA-256, so the applied file had other content —
  header and/or further statements).
- Candidate exclusions from the live catalog: `legacy_account_table_acl`
  is **not** applied (`anon`/`authenticated` still hold full privileges on
  `public.accounts`); `legacy_audit_trigger_search_path` is **not** applied
  (`public.write_audit` still has `search_path=public`).
- **0068 regression risk:** `0068_bmk_vat_tagging_and_return.sql` redefines
  `bmk_vat_return` **without** the `require_module(t,c,'tax')` gate.
  Applying 0068 as-is would silently drop row 67's proven gate. 0068 must
  be amended (it is not applied live yet) to retain the gate before any
  managed application.
- Live-only `bmk.uecoa_*` functions/tables exist with no drizzle migration
  in the repo (candidates only). Their origin/timing versus row 67 is
  unproven and remains part of the open reconciliation.

Status remains **OPEN**: exact applied SQL of row 67 is not recovered;
replay parity is still not provable. Do not re-run row 67; do not apply
0068 until the tax gate is retained in it.
