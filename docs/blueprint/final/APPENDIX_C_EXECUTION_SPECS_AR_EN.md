# ملحق ج — مواصفات التنفيذ | Appendix C — Execution Specifications (AR/EN)

> **BMK Nexus — 2026-12-17.** يربط هذا الملحق كتالوج المخطط (الأقسام 1–41، 28 شاشة، 17 تقريراً في `../APPENDIX_A_SCREENS_REPORTS.md`) بطبقة عقود قابلة للبناء: قاموس بيانات، ERD، عقود RPC/API، استحقاقات، بذور محاسبية، قوالب COA، قواعد تحديد حسابات، سير عمل، أمن، ذكاء اصطناعي، قبول، وخارطة S0–S9.
> *This appendix links the blueprint catalogue (sections 1–41, 28 screens, 17 reports) to a buildable contract layer: data dictionary, ERD, RPC/API contracts, entitlements, accounting seeds, COA templates, account determination, workflow, security, AI, acceptance, and roadmap S0–S9.*

## 0. حالة الصدق وقواعد القراءة | Honest status & reading rules

| القاعدة / Rule | النص الملزم / Binding text |
|---|---|
| الحالة العامة / Overall state | `review_candidate` — مواصفة مستهدفة للمراجعة، ليست اعتماداً نهائياً. **لا إجماع مُدعى**؛ مراجعة Codex معلّقة، وADR محاسبية A1/A2/A7 غير محسومة (انظر §13). *No consensus claimed; Codex review pending; accounting ADRs A1/A2/A7 unresolved.* |
| القبول / Acceptance | RTM **0/106** مقبول رسمياً (61 جزئياً، 45 غائباً حسب `../BLUEPRINT.md`؛ وداخل 106 بندا BADP منفصلان عن مقام ERP فيكون مقام ERP ‏104 حسب `../FINAL_BLUEPRINT_AR_EN.md`). الدمج أو النشر لا يساوي قبولاً. *Merge or publish ≠ acceptance.* |
| التسويق / Marketing | لا تُسوَّق أي قدرة في هذا الملحق قبل دليل قبول حي (E2E + عزل مستأجر/شركة + مطابقة أستاذ). *Nothing herein may be marketed before live acceptance evidence.* |
| الترحيلات / Migrations | السجل الحي 67 صفاً؛ توقيتات 63–66 تطابق 0062–0065 في المستودع، وصف 67 إضافي بلا مقابل في سجل المستودع يحتاج مطابقة مصدر وبصمة. التسجيل لا يساوي قبولاً وظيفياً. *Live registry 67 rows; extra row 67 unreconciled; registration ≠ acceptance.* |
| تعرض حي / Live exposure | `bank_statement_lines` تعرض عبر شركات P0 حي غير مغلق؛ إقرار VAT يرجع أصفاراً. *Live P0 cross-company exposure; VAT return returns zeros.* |
| جرد RPC الحي / Live RPC inventory | فحص حي للقراءة فقط سجل 163 overload و162 اسماً فريداً في `public.bmk_*`؛ أعداد 144 و159 تاريخية/مصدرية لا حية. يلزم مطابقة كل توقيع بسجل العقود. *Live read-only count: 163 overloads, 162 distinct names.* |
| النسب / Percentages | لا نسب إنجاز في هذا الملحق؛ الحالات وصفية بدليل: غائب / جزئي غير مقبول / مستهدف / مقبول بدليل حي. *No completion percentages; evidence-based states only.* |
| اللغة / Language | عربي فصيح مهني + إنجليزي؛ RTL/LTR؛ تفقيط وهجري في المستندات العربية؛ أموال عشرية دقيقة (0/2/3 خانات حسب العملة) بلا حساب عائم. |

**مفاتيح الحالة | Status keys:** `ABSENT` غائب · `PARTIAL` جزئي غير مقبول · `TARGET` مستهدف في هذه المواصفة · `ACCEPTED` مقبول بدليل حي (لا بند في هذا الملحق بهذه الحالة اليوم إلا ما نصّ عليه صراحة).

**الربط بالكتالوج | Catalogue linkage:** كل مواصفة أدناه تحمل مرجع قسم المخطط (§1–§41) و/أو شاشة (SCR-01…28 بترتيب ملحق أ) و/أو تقرير (RPT-01…17) و/أو بند RTM حيث وُجد. أي عنصر بلا مرجع كتالوج لا يُبنى.

---

## 1. قاموس البيانات — الكيانات الجوهرية | Data Dictionary — Core Entities

### 1.1 اتفاقيات عامة | Global conventions

- كل جدول أعمال: `id uuid PK`، `tenant_id` إلزامي، `company_id` حيث ينطبق، `created_at/by`، `updated_at/by`، `row_version` (قفل متفائل)، `status` من قائمة مغلقة، و`source_document_id` لأي أثر مالي. الحذف الفيزيائي ممنوع للبيانات المالية؛ التعطيل/العكس فقط.
- النطاق يُفرض خادمياً (RLS + فحص RPC) لا في الواجهة. معرفات عبر مستأجر/شركة تُرفض ولا تُسرّب وجودها.
- الأموال: `numeric` دقيق + `currency_code` + سعر صرف ومصدره وتاريخه عند التحويل؛ المبالغ في API سلاسل عشرية.
- الأسماء ثنائية: `name_ar`، `name_en`؛ الأكواد فريدة داخل نطاقها المعلن فقط.
- كل كيان مالي يحمل `ledger_id` (بُعد دفتر/معيار محجوز من الآن؛ دلالات الترحيل متعدد المعايير موقوفة على ADR — §13).

### 1.2 المنظمة والهوية | Organization & identity (§3–§5، SCR-02/24)

| الكيان Entity | حقول جوهرية Key fields | قواعد Rules | حالة |
|---|---|---|---|
| `tenant` | code, name_ar/en, status, plan_ref (بلا تسعير محسوم) | جذر العزل؛ لا بيانات أعمال بلا tenant | PARTIAL |
| `group` | tenant_id, name_ar/en, presentation_currency, consolidation_method (موقوف ADR تجميع) | مجموعة أولاً في Setup Wizard | PARTIAL |
| `company` | group_id, country_code, functional_currency, fiscal_calendar_id, tax_registration_no, accounting_framework (قابل للضبط لا IFRS إلزامي عالمياً), status | دولة/عملة/ضريبة/تقويم لكل شركة | PARTIAL |
| `branch` / `business_unit` / `department` | company_id, parent_id, code, name_ar/en, manager_user_id | تقييد إسناد وتقارير بالنطاق | PARTIAL |
| `cost_center` / `profit_center` | company_id, code, parent_id, valid_from/to, responsible_user_id | بُعد قيد أصيل؛ إلزاميته بقاعدة حساب | TARGET |
| `warehouse` / `location` | company_id, branch_id, code, type | مواقع/دفعات/سيريال في WMS | PARTIAL |
| `user_account` / `membership` | auth_subject, tenant_id, group/company/branch scope, role_set, status, invited_by | عضوية ملغاة ترفض JWT؛ لا تصعيد ذاتي | PARTIAL |
| `role` / `permission_grant` | code, scope_type, permission_code, constraints (حد مبلغ/فرع) | RBAC+ABAC؛ منح وسحب مدققان | PARTIAL |
| `setup_draft` | tenant_id, step, payload (مكتوب الأنواع), owner_user_id, expires_at | حفظ/استئناف/إعادة تشغيل؛ مسودة خادمية رهن 0064 | PARTIAL |
| `entitlement` | scope (tenant/group/company), module_code, valid_from/to, source (trial/subscription/manual) | فرض على كل RPC (§4) | PARTIAL |
| `audit_log` | actor, scope, action, entity, before/after hash, ip/device, at | ثابت، لا تعديل، تصدير منقح | PARTIAL |

### 1.3 البيانات الرئيسية والمحاسبة | Master data & accounting (§6–§15، SCR-09–14)

| الكيان Entity | حقول جوهرية Key fields | قواعد Rules | حالة |
|---|---|---|---|
| `business_partner` | tenant/group scope, code, name_ar/en, tax_no, country, roles[] (customer/supplier/employee/guardian), credit_limit, payment_terms_id, bank_details (مقنّعة) | BP موحد؛ منع تكرار بمطابقة ضريبي/اسم؛ نطاق مجموعة مقابل شركة ADR مفتوح | PARTIAL |
| `item` / `service` | code, name_ar/en, uom, category_id, valuation_method, tax_class_id, track_lot/serial | صنف واحد لكل الدورات | PARTIAL |
| `coa_template` / `account` | template_id+version, company_id, code, parent_id, level, name_ar/en, nature, type (control/bank/tax/leaf), currency, dimension_requirements, status | ≥5 مستويات؛ ترحيل للأوراق فقط؛ حساب مستخدم لا يُحذف | PARTIAL |
| `ledger` | company_id, framework (IFRS/local/tax/IPSAS…), is_primary | بُعد محجوز؛ ترحيل موازٍ موقوف ADR | TARGET |
| `fiscal_period` | company_id, calendar (ميلادي/هجري مزدوج ADR), start/end, status (open/closing/closed) | قفل يمنع ترحيلاً وسباق إقفال | PARTIAL |
| `journal_entry` / `journal_line` | company_id, ledger_id, period_id, date, currency, source_type/id, status (draft/submitted/approved/posted/reversed), maker/checker/poster, line: account_id, debit, credit, dimensions (branch/cost_center/project/partner), tax_code_id | متوازن بدقة عملة؛ مرحّل ثابت يُعكس فقط؛ Maker≠Checker≠Poster | PARTIAL |
| `open_item` (AR/AP) | partner_id, document_id, due_date, original/allocated/remaining, currency | تخصيص جزئي؛ أعمار تطابق رقابة | PARTIAL |
| `tax_code` / `tax_return` | country, rate_type, recoverable, account_refs / period, boxes (من نموذج رسمي), status | إقرار من فواتير مرحّلة مصنفة؛ اليوم أصفار — عطل معلن | PARTIAL (مكسور) |
| `bank_account` / `bank_statement_line` | company_id, account_id, currency / statement_id, date, amount, reference, match_status | **P0: عزل شركة على السطور غير مغلق حياً** | PARTIAL (تعرض) |
| `fixed_asset` / `lease_contract` | category, cost, in_service_date, depreciation_policy / IFRS16 terms, rate, schedule | إهلاك/متكررة محظورة واجهةً حتى Maker/Checker خادمي | PARTIAL |
| `budget` / `budget_line` | version, status (draft/approved/locked), dimensions, period amounts | انحراف مقابل إصدار مقفل فقط | PARTIAL |
| `recurring_journal` / `allocation_rule` | schedule, template lines, next_run / basis, source/target dimensions | توليد بلا تكرار (idempotent) واعتماد مستقل | PARTIAL |

### 1.4 الدورات التشغيلية | Operational cycles (§16–§27، SCR-15–22)

| الكيان Entity | حقول جوهرية Key fields | قواعد Rules | حالة |
|---|---|---|---|
| `sales_order` / `sales_invoice` / `receipt` | partner_id, lines (item/qty/price/discount/tax), credit_check, delivery_ref, journal_ref | عرض→طلب→تسليم→فاتورة→تحصيل؛ تتبع مستند حتى قيد | PARTIAL |
| `purchase_request` / `purchase_order` / `goods_receipt` / `supplier_invoice` / `payment` | requester, approver, rfq_ref, three_way_match (price/qty/tax tolerances), grni_ref | طالب≠معتمد؛ مطابقة ثلاثية أو حجز استثناء | PARTIAL |
| `inventory_movement` / `stock_balance` | item, warehouse/location/lot/serial, qty, unit_cost, movement_type, source_document | منع سالب غير مصرح؛ قيمة تطابق حساب مخزون | PARTIAL |
| `crm_opportunity` / `service_ticket` | partner_id, stage, expected_value, owner, activities | تحويل لعرض O2C بلا إعادة إدخال | ABSENT |
| `bom` / `production_order` | version, components, work_center, qty, cost layers, variance | MRP/MES/QMS مستهدف | ABSENT |
| `employee` / `payroll_run` | partner_ref, contract, attendance, earnings/deductions, net, wps_ref, journal_ref | رواتب سرية مقيدة؛ حزمة دولة رسمية قبل بناء | ABSENT |
| `project` / `wbs` / `timesheet` | customer, budget, milestones, retention, revenue_method | فوترة مراحل/نسبة إنجاز بعقد | ABSENT |
| `student` / `enrollment` / `fee_plan` | guardian_links, program/class, fee lines, discount/scholarship approval | رسوم على AR المشتركة؛ خصوصية قاصرين | PARTIAL |
| `pos_shift` / `pos_sale` | cashier, opening_float, tenders[], counted_cash, variance | حدود خصم/إلغاء بصلاحية وسبب | ABSENT |
| `document` / `attachment` | owner_entity, mime, size, hash, retention_class, scope | رفع/تنزيل مقيد النطاق؛ روابط بصلاحية الأصل | ABSENT |
| `workflow_instance` / `approval_step` | definition_id+version, subject_entity, step, assignee/delegate, decision, reason, sla_due | §8؛ صندوق موافقات SCR-28 | TARGET |

### 1.5 المنصة والذكاء والتواصل | Platform, AI & collaboration (§28–§41، SCR-25–28)

| الكيان Entity | حقول جوهرية Key fields | قواعد Rules | حالة |
|---|---|---|---|
| `report_definition` / `screen_definition` | version, owner scope, fields/filters/formulas, publish status | مصممان: تصميم لا تنفيذ مثبت | ABSENT |
| `ai_provider` / `ai_run` / `ai_suggestion` | provider, model, key_ref (مشفر، لا قيمة في سجلات), prompt_template+version, input_refs, output, confidence, human_decision, cost, latency | AI يقترح ولا يرحّل؛ كل اقتراح قابل تتبع ورفض بسبب | ABSENT |
| `internal_message` (COM-01/02) | sender, recipients/distribution_list, subject, body, confidentiality, linked_document, read_state | عزل شركة إلا دعوة عابرة صريحة؛ مرفق بصلاحية أصله | ABSENT |
| `calendar_event` (COM-03/04) | organizer, invitees, start/end+timezone, recurrence, room/link, agenda, linked_entity | قبول/اعتذار/وقت بديل؛ عطلات دولة | ABSENT |
| `meeting_minutes` / `follow_up_task` (COM-05) | event_id, attendees, decisions[], task owner/due/status, linked_document, approved_by | قرار←مهمة حتى إغلاق بدليل؛ AI يلخص ويقترح فقط | ABSENT |
| `notification` / `task` | recipient, source_event, channel, retry_state, preferences | إعادة محاولة وتدقيق | ABSENT |
| `integration_endpoint` / `webhook_delivery` | versioned contract, secret_ref, idempotency_key, attempts, last_error | إعادة محاولة بلا تكرار أثر | ABSENT |


---

## 2. مخطط العلاقات | ERD (Mermaid)

> مخطط مستهدف للكيانات الجوهرية؛ لا يدّعي مطابقة مخطط قاعدة البيانات الحي، الذي لم يُجرد حياً في هذه الجولة. *Target ERD; not a claim about the live schema, which was not inventoried live in this round.*

```mermaid
erDiagram
  TENANT ||--o{ GROUP : contains
  TENANT ||--o{ MEMBERSHIP : grants
  GROUP ||--o{ COMPANY : contains
  COMPANY ||--o{ BRANCH : contains
  COMPANY ||--o{ COST_CENTER : dimensions
  COMPANY ||--o{ WAREHOUSE : contains
  COMPANY ||--o{ ACCOUNT : "COA instance"
  COA_TEMPLATE ||--o{ ACCOUNT : seeds
  COMPANY ||--o{ LEDGER : "framework books"
  COMPANY ||--o{ FISCAL_PERIOD : calendar
  COMPANY ||--o{ BUSINESS_PARTNER : "scoped (ADR open)"
  BUSINESS_PARTNER ||--o{ OPEN_ITEM : "AR/AP"
  JOURNAL_ENTRY ||--|{ JOURNAL_LINE : lines
  ACCOUNT ||--o{ JOURNAL_LINE : posted_to
  LEDGER ||--o{ JOURNAL_ENTRY : book
  FISCAL_PERIOD ||--o{ JOURNAL_ENTRY : period
  JOURNAL_ENTRY ||--o| JOURNAL_ENTRY : reverses
  ACCOUNTING_EVENT ||--o{ JOURNAL_ENTRY : "fan-out per ledger"
  SALES_INVOICE ||--o| ACCOUNTING_EVENT : creates
  SUPPLIER_INVOICE ||--o| ACCOUNTING_EVENT : creates
  PAYROLL_RUN ||--o| ACCOUNTING_EVENT : creates
  FEE_PLAN ||--o{ OPEN_ITEM : "education fees on AR"
  ITEM ||--o{ INVENTORY_MOVEMENT : moves
  WAREHOUSE ||--o{ INVENTORY_MOVEMENT : at
  BANK_ACCOUNT ||--o{ BANK_STATEMENT_LINE : statement
  WORKFLOW_INSTANCE ||--|{ APPROVAL_STEP : steps
  DOCUMENT ||--o{ INTERNAL_MESSAGE : attached
  CALENDAR_EVENT ||--o| MEETING_MINUTES : minutes
  MEETING_MINUTES ||--o{ FOLLOW_UP_TASK : decisions
  AI_RUN ||--o{ AI_SUGGESTION : proposes
  AI_SUGGESTION }o--o| JOURNAL_ENTRY : "draft only, human approves"
  ENTITLEMENT }o--|| COMPANY : "module per company"
  MEMBERSHIP }o--o{ ROLE : roles
  AUDIT_LOG }o--|| TENANT : records
```

قواعد سلامة مرجعية | Referential rules: لا حذف متسلسل لأي أثر مالي؛ مفاتيح فريدة مركبة تبدأ بـ`tenant_id` ثم `company_id`؛ أي علاقة عابرة شركة (Intercompany) زوج مستندات مقترن باعتمادين، لا صف واحد مشترك صامت.

---

## 3. كتالوج عقود RPC/API | RPC/API Contract Catalogue (§36، RTM PLT-009/014)

### 3.1 التسمية والإصدار | Naming & versioning

- الصيغة: `bmk.<module>.<verb>_<noun>` بالإنجليزية الصغيرة، فعل صريح (`create_draft`, `submit`, `approve`, `post`, `reverse`, `list`, `get`, `export`). لا RPC باسم غامض (`save`, `process`) بلا كيان.
- كل عقد: `contract_version` (semver)، مخطط إدخال/إخراج مكتوب الأنواع، قائمة أخطاء مغلقة، صلاحية مطلوبة، نطاق، وأثر تدقيق. تغيير كاسر = إصدار رئيسي جديد مع فترة توافق معلنة؛ لا كسر صامت.
- القراءة منفصلة عن الكتابة؛ لا RPC قراءة يغيّر حالة. التصدير عقد مستقل بصلاحية وحدود حجم وتسجيل تدقيق.

### 3.2 المصادقة والتفويض | Auth

- هوية من جلسة موثقة (JWT)؛ الخادم يستنتج `tenant/company/branch` من العضوية لا من جسم الطلب. أي معرف نطاق في الجسم يُطابق العضوية أو يُرفض.
- كل RPC يفحص بالترتيب: جلسة صالحة ← عضوية نشطة ← استحقاق وحدة (§4) ← صلاحية دور ← قيد ABAC (فرع/حد مبلغ/ملكية) ← SoD. فشل أي خطوة رفض كامل بلا أثر جزئي.
- `anon` بلا أي كتابة أعمال؛ RPCs الترحيل القديمة المسحوبة في 0060/0061 تبقى مسحوبة؛ الستة المحظورة واجهةً (افتتاحي، إيجار، متكررة، توزيع، إهلاك، استبعاد أصل) لا تُفتح إلا بـMaker/Checker خادمي موثّق.
- MFA/SSO مستهدف قبل بيع مؤسسي (ADR مفتوح)؛ مفاتيح API خارجية بنطاق وصلاحية وانتهاء وتدوير، ولا تُسجل قيمها.

### 3.3 عدم التكرار والتزامن | Idempotency & concurrency

- كل كتابة مؤثرة مالياً أو خارجياً تحمل `idempotency_key` من العميل؛ إعادة نفس المفتاح بنفس الحمولة ترجع النتيجة الأصلية، وبحمولة مختلفة تُرفض `IDEMPOTENCY_CONFLICT`.
- ترحيل قيد/فاتورة/دفعة ذري: إما أثر كامل (أستاذ + بنود مفتوحة + تدقيق) أو لا شيء. `row_version` يمنع كتابة فوق تعديل متزامن (`VERSION_CONFLICT`).
- وظائف مجدولة (متكررة، إهلاك، إشعارات، مزامنة POS) مفاتيحها مشتقة من (كيان، فترة، إصدار تعريف) حتى لا يتضاعف الأثر عند إعادة التشغيل.

### 3.4 الأخطاء | Errors

| الرمز Code | المعنى Meaning | سلوك العميل Client behaviour |
|---|---|---|
| `UNAUTHENTICATED` / `MEMBERSHIP_INACTIVE` | جلسة/عضوية غير صالحة | إعادة دخول؛ لا إعادة محاولة تلقائية |
| `FORBIDDEN_SCOPE` | خارج نطاق مستأجر/شركة/فرع | لا كشف وجود الكيان |
| `ENTITLEMENT_REQUIRED` | وحدة غير مفعلة/منتهية للشركة | عرض مسار تفعيل؛ لا فتح صامت |
| `SOD_VIOLATION` | المنشئ يحاول اعتماد/ترحيل عمله | إحالة لمعتمد مستقل |
| `VALIDATION_FAILED` (+field codes) | حقول/قواعد عمل | تصحيح وإعادة إرسال |
| `UNBALANCED_ENTRY` / `PERIOD_CLOSED` / `CONTROL_ACCOUNT` | قيود محاسبية | لا تجاوز من الواجهة |
| `VERSION_CONFLICT` / `IDEMPOTENCY_CONFLICT` | تزامن/تكرار | إعادة قراءة ثم قرار بشري |
| `RATE_LIMITED` / `PROVIDER_UNAVAILABLE` | حدود/مزود خارجي (AI/دفع/فوترة) | تراجع بمهلة؛ حالة «معلّق» ظاهرة لا نجاح وهمي |

رسائل الخطأ ثنائية اللغة بمفتاح ترجمة، بلا تسريب SQL أو معرفات داخلية أو بيانات شركة أخرى.

### 3.5 كتالوج العائلات | Contract families (مستهدف؛ الوجود الحي لكل عقد يُثبت بالجرد §3.6)

> **اصطلاح التسمية الملزم:** الأسماء أدناه مجموعات منطقية بصيغة `public.bmk_<family>_<verb>`؛ الاسم القابل للاستدعاء فعلياً هو توقيع `public.bmk_*` المسجل في `src/lib/bmk/contract.ts` والجرد الحي، ولا توجد مسارات كتابة بديلة أو أسماء منقّطة قابلة للاستدعاء.

| العائلة Family | عقود نموذجية Representative contracts | كتابة/ترحيل | مرجع |
|---|---|---|---|
| `public.bmk_org_*` | create_group, create_company, freeze_company, setup_draft_save/resume/complete | إعداد | §3–§4 SCR-02 |
| `public.bmk_iam_*` | invite_member, grant_role, revoke_role, list_memberships | حساسة | §5 SCR-24 |
| `public.bmk_master_*` | partner_upsert (بمنع تكرار), item_upsert, fx_rate_record | بيانات | §6 |
| `public.bmk_coa_*` | template_apply, account_create/deactivate, account_balance | إعداد محاسبي | §7 SCR-09 |
| `public.bmk_gl_*` | journal_create_draft, journal_submit, journal_approve, journal_post, journal_reverse, trial_balance, statements | **ترحيل حتمي** | §8–§9 SCR-03/10/11 |
| `public.bmk_close_*` | close_task_complete, period_close, year_close, period_reopen (استثنائي مدقق) | حساسة | §9 SCR-12 |
| `public.bmk_treasury_*` | bank_statement_import, bank_match, bank_reconciliation_approve, payment_create/approve | ترحيل | §11 SCR-13 |
| `public.bmk_tax_*` | tax_return_draft, tax_return_approve, einvoice_submit/retry | إرسال خارجي | §12 SCR-14 |
| `public.bmk_arap_*` | invoice_issue, credit_note, receipt_allocate, aging, credit_hold_release | ترحيل | §13/§16 |
| `public.bmk_assets_*` | asset_acquire, depreciation_run (محظور حتى SoD), lease_post, asset_dispose | ترحيل محظور حالياً | §14 |
| `public.bmk_sales_*` / `public.bmk_procurement_*` | quote/order/deliver/invoice · requisition/rfq/po/receive/match/pay | دورات | §16–§17 SCR-15/16 |
| `public.bmk_inventory_*` | movement_post, count_adjust_approve, valuation_report | ترحيل قيمة | §18 SCR-17 |
| `public.bmk_hcm_*` / `public.bmk_projects_*` / `public.bmk_education_*` | payroll_run_approve · timesheet_approve, milestone_invoice · enroll, fee_issue, results_publish | دورات | §21/§22/§25 |
| `public.bmk_workflow_*` | definition_publish, instance_start, step_decide, delegate, escalate | اعتماد | §27 SCR-28 |
| `public.bmk_designer_*` | report/screen definition save/publish/version | نشر بإصدار | §30–§31 SCR-05/06 |
| `public.bmk_ai_*` | suggestion_request, suggestion_accept/reject (بسبب), auditor_alert_disposition | اقتراح فقط | §32–§35 SCR-03/04 |
| `public.bmk_collab_*` | message_send, event_invite/respond, minutes_approve, task_update | تواصل | §41 SCR-25–27 |
| `public.bmk_platform_*` | entitlement_set, export_request, audit_export, webhook_manage | إدارة | §36–§38 |

### 3.6 التحقق من ادعاء 159 | Verifying the 159 claim

1. جرد حي: قائمة دوال/RPC من سجل قاعدة البيانات الإنتاجية بصلاحياتها (anon/authenticated/service) وتاريخ الجرد وبصمته.
2. مطابقة ثلاثية: مصدر `contract.ts` ↔ حي ↔ هذا الكتالوج؛ كل فرق (مفقود حياً، زائد حياً، صلاحية أوسع) بند إصلاح مسجل، لا تجميل أرقام.
3. اختبار سلبي لكل عقد كتابة: عبر مستأجر، عبر شركة، بلا استحقاق، SoD، JWT منتهٍ/عضوية ملغاة.
4. حتى اكتمال 1–3 يبقى الرقم «159 اسماً في جرد مصدر، غير موثّق حياً» في كل تقرير.

---

## 4. كتالوج الوحدات والاستحقاقات | Module & Entitlement Catalog (§38، PLT-006/007/008)

| الرمز Code | الوحدة Module | تعتمد على Depends on | نطاق الاستحقاق Scope | حالة |
|---|---|---|---|---|
| `CORE` | منظمة/هوية/بيانات رئيسية/COA/أستاذ/تقارير أساسية | — | شركة | PARTIAL |
| `FIN-ADV` | تجميع، Multi-GAAP، موازنات/EPM، أصول/إيجارات متقدمة | CORE | مجموعة/شركة | TARGET (Multi-GAAP موقوف ADR) |
| `TREASURY` | خزينة، تسوية بنكية، أدوات دفع | CORE | شركة | PARTIAL (تعرض P0) |
| `TAX-<country>` | VAT/فوترة إلكترونية/امتثال دولة | CORE | شركة (دولة) | PARTIAL (VAT أصفار) |
| `O2C` / `P2P` / `INV-WMS` | مبيعات/مشتريات/مخزون | CORE | شركة/فرع | PARTIAL |
| `CRM` / `MFG` / `HCM` / `PRJ` / `EAM-FSM` / `POS` | علاقات/تصنيع/موارد/مشاريع/صيانة/تجارة | CORE (+INV لبعضها) | شركة | ABSENT غالباً |
| `EDU-SCH` / `EDU-UNI` / `EDU-ACM` | تعليم مستقل الاستحقاق لكل حزمة | CORE+O2C(AR) | شركة | PARTIAL |
| `PACK-<industry>` | 14 حزمة صناعات (تجزئة…طاقة) | CORE + وحداتها | شركة | ABSENT كحزم مقبولة |
| `DESIGNER` | مصمم تقارير + مصمم شاشات | CORE | مجموعة/شركة | ABSENT |
| `AI` | محاسب/مدقق/CFO ذكي بحصة اشتراك | CORE + وحدة السطح | مجموعة/شركة + حصة | ABSENT |
| `COLLAB` | بريد داخلي/تقويم/محاضر/مهام (§41) | CORE | مجموعة/شركة | ABSENT |
| `PORTALS` | بوابات عميل/مورد/ولي/طالب/موظف | وحدة الأصل | شركة | ABSENT |

قواعد الاستحقاق | Entitlement rules: تفعيل/إيقاف لشركة دون أخرى؛ انتهاء يفرض على كل RPC لا على القائمة فقط؛ إيقاف وحدة لا يحذف بيانات مرحّلة ولا يمنع قراءة تاريخية مصرحة للتدقيق؛ تجربة واشتراك بحدود وانتهاء وتجديد بلا فتح صامت؛ **التسعير مفتوح بلا أرقام مخترعة** (§13) فلا حدود سعرية في العقود حتى قرار مالك.


---

## 5. البذور المحاسبية | Accounting Seeds (§4، §7)

بذرة = محتوى إعداد مرقّم الإصدار يُزرع عند إنشاء شركة/تفعيل حزمة، قابل مراجعة قبل الاعتماد، ولا يُعدّل صامتاً بعد استخدام.

| البذرة Seed | المحتوى Content | مصدر/اعتماد Source | حالة |
|---|---|---|---|
| تقويم مالي + فترات | بداية سنة، فترات، عطلات دولة | حزمة دولة | PARTIAL |
| عملات وأسعار صرف افتتاحية | عملة وظيفية/عرض، خانات عشرية، مصدر سعر رسمي لكل دولة (ADR مصدر FX) | مصدر موثق لا اختراع | TARGET |
| قالب COA (§6) | شجرة + حسابات رقابة + أبعاد مطلوبة | قالب صناعة/دولة معتمد | PARTIAL |
| ربط حسابات افتراضي (§7) | قواعد تحديد لكل دورة | مراجعة محاسب | TARGET |
| رموز ضريبة | معدلات/قابلية خصم/حسابات بحزمة دولة | نموذج رسمي دولة؛ لا معدل من ذاكرة | TARGET |
| شروط دفع وترقيم مستندات | تسلسلات لكل نوع/فرع/سنة، شروط ائتمان | إعداد شركة | PARTIAL |
| مراكز تكلفة/ربح نموذجية | هيكل قسم/فرع افتراضي قابل تعديل | حزمة صناعة | TARGET |
| قوالب قيود متكررة/استحقاق | إيجار، إهلاك، رواتب (مسودة اعتماد) | محاسب | TARGET |
| أدوار وصلاحيات افتراضية (§10) | GA/CA/CFO/ACC/CHK/AUD/OPS/EMP/EXT بقيود SoD | سياسة أمن | PARTIAL |
| سير اعتمادات افتراضي (§8) | حدود مبلغية بداية قابلة ضبط | مالك/CFO | TARGET |
| تقارير وقوائم نموذجية | ربط بنود قوائم بـCOA، KPI بتعريف ومصدر | إطار محاسبي شركة | PARTIAL |
| بيانات تجريبية اختيارية | شركاء/أصناف/قيود تدريب معزولة وموسومة | لا تخلط بإنتاج | TARGET |

قواعد زرع | Seeding rules: ذري وقابل إعادة تشغيل بلا تكرار (مفتاح بذرة+إصدار+شركة)؛ معاينة فرق قبل تطبيق على شركة قائمة؛ ترقية بذرة لا تمس حساباً مستخدماً ولا قيداً مرحّلاً؛ سجل زرع في التدقيق بفاعل وإصدار.

## 6. قوالب دليل الحسابات | COA Templates (§7، SCR-09)

- **التسلسل:** قالب مرجعي موحد (UECOA — تثبيته وإصداراته ADR مفتوح) ← قالب دولة (متطلبات قانونية/ضريبية) ← قالب صناعة (14 حزمة) ← تخصيص شركة. كل طبقة تضيف/تقيّد ولا تكسر ترقيم مرجع التجميع.
- **البنية:** ≥5 مستويات، ترحيل للأوراق فقط، طبيعة (مدين/دائن) ونوع (أصول/خصوم/حقوق/إيراد/مصروف/رقابة/بنك/ضريبة/مخزون)، اسم AR/EN، عملة مقيدة اختيارياً، أبعاد إلزامية (مركز تكلفة/مشروع/شريك) بقاعدة حساب.
- **حسابات رقابة محمية:** AR، AP، مخزون، GRNI، ضريبة مدخلات/مخرجات، رواتب مستحقة، أصول/مجمع إهلاك — لا قيد يدوي مباشر عليها إلا باستثناء معتمد موثق؛ حركتها من دوراتها ومطابقتها ببنود مفتوحة/سجلات فرعية.
- **الترقيم:** حر مقابل مقيد بنطاقات نوع قرار قالب (ADR مفتوح)؛ يُثبّت لكل قالب قبل زرعه ولا يتغير بعد ترحيل.
- **التجميع:** كل حساب شركة يربط بخريطة تجميع مجموعة وإطار؛ حساب بلا ربط يمنع إصدار تقرير مجمع لا يُخفى بصفر.
- **الحالة الصادقة:** محتوى قوالب كامل (أكواد/أسماء لكل صناعة ودولة) **غير موجود في ملفات المخطط الحالية**؛ هذه المواصفة تحدد البنية وقواعد القبول، والمحتوى يُبنى ويُراجع محاسبياً حزمةً حزمة قبل أي ادعاء «جاهز بلا تفصيل».

## 7. قواعد تحديد الحسابات | Account Determination Rules

قاعدة = (دورة/مستند، نوع حركة، فئة صنف/شريك/أصل، دولة/نظام ضريبة، فرع/مخزن) ← حساب مدين/دائن + أبعاد إلزامية + رمز ضريبة. أولوية: تخصيص شركة صريح ← قالب صناعة ← قالب دولة ← مرجعي؛ تعارض بنفس الأولوية يوقف الترحيل بخطأ واضح لا اختيار صامت.

| الدورة Cycle | حركة Movement | تحديد نموذجي Determination (أدوار حسابات لا أكواد مخترعة) |
|---|---|---|
| O2C | فاتورة بيع | مدين رقابة AR (شريك) / دائن إيراد (فئة صنف) + ضريبة مخرجات |
| O2C | تسليم | مدين تكلفة مبيعات / دائن مخزون (مخزن) |
| O2C | تحصيل/إشعار دائن | مدين بنك/نقد / دائن AR · عكس إيراد/ضريبة بأصل مستند |
| P2P | استلام GRN | مدين مخزون/مصروف (مركز تكلفة) / دائن GRNI |
| P2P | فاتورة مورد | مدين GRNI + ضريبة مدخلات قابلة خصم / دائن رقابة AP |
| P2P | دفع | مدين AP / دائن بنك؛ فروق مطابقة بحساب فروق معتمد |
| مخزون | تسوية جرد/اضمحلال | مدين خسارة/مخصص / دائن مخزون باعتماد مستقل |
| أصول/إيجارات | إهلاك/IFRS16 | مدين مصروف إهلاك/فائدة وحق استخدام / دائن مجمع/التزام إيجار |
| رواتب | تشغيل معتمد | مدين تكلفة رواتب (قسم) / دائن صافي مستحق + تأمينات/ضريبة + نهاية خدمة |
| تعليم | رسوم/خصم/منحة | مدين AR طالب/ولي / دائن إيراد رسوم؛ خصم/منحة حساب مقابل باعتماد |
| خزينة | تسوية بنكية | فروق بحساب تسوية معلّق مؤقت بعمر وتصعيد، لا مصروف صامت |
| FX | إعادة تقييم | ربح/خسارة محققة وغير محققة منفصلة بعكس عند الاستحقاق |
| إقفال | إقفال سنة | إيراد/مصروف ← أرباح محتجزة مرة واحدة بلا مضاعفة |

اختبار كل قاعدة: مستند نموذجي برقم محسوب يدوياً يطابق القيد الناتج، واختبار غياب قاعدة يرفض الترحيل، وتغيير قاعدة لا يعيد كتابة قيود مرحّلة.

---

## 8. كتالوج سير العمل والاعتمادات | Workflow & Approval Catalog (§27، SCR-28)

| السير Workflow | خطوات Steps | SoD وحدود | مهلة/تصعيد SLA | حالة |
|---|---|---|---|---|
| قيد يومية | مسودة←إرسال←مراجعة←اعتماد←ترحيل←(عكس) | Maker≠Checker≠Poster؛ حدود مبلغ CFO | تصعيد لمعتمد بديل موثق | PARTIAL |
| إنشاء/تفعيل شركة | إنشاء←مراجعة←تفعيل | منشئ لا يعتمد وحده بمجموعة متعددة؛ منفرد ADR | — | PARTIAL |
| طلب شراء/PO/دفع | طلب←اعتماد موازنة←RFQ←PO←استلام←مطابقة←اعتماد دفع | طالب≠معتمد≠دافع؛ عتبات RFQ ADR | تصعيد متأخر | PARTIAL |
| بيع/ائتمان/خصم | عرض←فحص ائتمان←طلب←تسليم←فوترة | خصم/ائتمان فوق حد بمعتمد مستقل | حجز حتى قرار | PARTIAL |
| إقفال فترة/سنة | مهام أدلة←مراجعة←قفل←(فتح استثنائي) | منفذ≠مراجع≠قافل | قائمة مهام بمالك ودليل | PARTIAL |
| إقرار ضريبي/فوترة إلكترونية | مسودة←مراجعة←اعتماد/إرسال←معالجة رفض | معدّ≠مرسل | مواعيد دولة | PARTIAL (مكسور) |
| رواتب/إجازة/عهدة | طلب←مدير←HR/مالية←صرف | رواتب سرية؛ صرف مستقل | دورة رواتب | ABSENT |
| نتائج تعليم/ترقية | إدخال←اعتدال←اعتماد←نشر | ناشر≠مدخل؛ خصوصية قاصرين | فصل دراسي | ABSENT |
| نشر شاشة/تقرير مصمم | مسودة←معاينة←اعتماد←نشر بإصدار | مصمم≠ناشر للمالية | — | ABSENT |
| اقتراح AI | اقتراح←قبول/رفض بسبب←مسودة بشرية←سير أصلي | AI لا يعتمد ولا يرحّل أبداً | انتهاء اقتراح قديم | ABSENT |
| محضر اجتماع | مسودة←اعتماد رئيس←مهام بمالك/موعد←إغلاق بدليل | مالك مهمة لا يغلق وحده إن اشترط منظم | تصعيد متأخر (RPT-17) | ABSENT |
| تفويض اعتماد | تفويض مؤقت بنطاق ومدة←انتهاء تلقائي | لا تفويض للذات/للطالب؛ مدقق | انتهاء صريح | TARGET |

محرك عام: تعريف مرقّم الإصدار، صندوق موافقات موحد (SCR-28)، إرجاع للتصحيح بسبب، رفض بسبب، سجل قرارات ثابت، إشعارات بإعادة محاولة، وبديل معتمد عند غياب بلا كسر SoD.

## 9. مصفوفة الأمن والصلاحيات | Security & Permission Matrix (§5، §28، §37)

الأدوار من ملحق أ: GA مدير مجموعة · CA مدير شركة · CFO مالي · ACC محاسب منشئ · CHK مراجع/معتمد · AUD مدقق · OPS تشغيل متخصص · EMP موظف · EXT خارجي · PO مالك منصة (لا وصول بيانات أعمال افتراضياً).

| الإجراء Action | GA | CA | CFO | ACC | CHK | AUD | OPS | EMP | EXT |
|---|---|---|---|---|---|---|---|---|---|
| إنشاء مجموعة/شركة وتفعيلها | إنشاء | شركته* | اعتماد أثر | — | اعتماد | قراءة | — | — | — |
| منح أدوار/استحقاقات | مجموعة | شركته | قراءة | — | — | قراءة سجل | — | — | — |
| إنشاء قيد/مستند | — | — | إنشاء | إنشاء | إنشاء† | — | وحدته | طلبه | — |
| اعتماد/ترحيل قيد | حد أعلى | — | اعتماد/ترحيل | — | اعتماد/ترحيل | — | — | — | — |
| إقفال فترة/فتح استثنائي | فتح استثنائي | — | قفل | تنفيذ مهام | مراجعة | قراءة | — | — | — |
| دفع/تحويل بنكي | حد أعلى | — | اعتماد | إنشاء | اعتماد | قراءة | — | — | — |
| رواتب (عرض/اعتماد) | مجمع فقط | — | اعتماد | — | اعتماد | مقيد | HR إعداد | كشفه | — |
| تقارير مالية/تجميع | مجمع | شركته | إصدار/اعتماد | قراءة نطاق | قراءة | قراءة مكلفة | وحدته | — | بياناته |
| تصدير/بحث شامل | نطاقه مدقق | شركته | نطاقه | نطاقه | نطاقه | مكلف | وحدته | بياناته | بياناته |
| بريد/تقويم/محاضر | شركات مصرحة | شركته | نطاقه | صندوقه | صندوقه | مقيد قانوني | صندوقه | صندوقه | — |
| إدارة AI/مفاتيح مزود | إعداد | شركته | اعتماد حدود | استخدام | مراجعة تنبيه | قراءة سجل | استخدام وحدته | — | — |
| سجل تدقيق | قراءة مجموعة | شركته | قراءة | — | — | قراءة/تصدير منقح | — | — | — |

\* CA لا ينشئ شركة خارج مجموعته ولا يصعّد ذاته. † CHK ينشئ لكن لا يعتمد عمله. كل خلية مقيدة بنطاق عضوية وفرع وحد مبلغ؛ «—» رفض خادمي مختبر سلبياً لا إخفاء زر.

ضوابط ملزمة: RLS على كل جدول أعمال بما فيه `bank_statement_lines` (إغلاق P0 قبل أي توسع خزينة)؛ تشفير نقل وتخزين ومفاتيح؛ نسخ احتياطي واستعادة ممثلة مختبرة بـRPO/RTO معلنين (غيابهما اليوم فجوة GOV-005)؛ إدارة أسرار بلا قيم في كود/سجلات؛ اختبار اختراق ومراجعة منح مباشرة قبل بيع مؤسسي؛ احتفاظ وخصوصية بحزمة دولة، وبيانات قاصرين بمراجعة بشرية لقرارات عالية الأثر.


---

## 10. حالات استخدام الذكاء الاصطناعي وتقييمها | AI Use Cases & Evaluation (§32–§35)

**حالة صادقة: AI غائب اليوم (AI-001/002/003 غائبة في RTM). كل ما يلي مستهدف، ولا يُسوَّق قبل تقييم قبول لكل سطح.**

| الحالة Use case | مدخل/مخرج | حد بشري Human gate | تقييم Evaluation قبل قبول |
|---|---|---|---|
| محاسب ذكي: توجيه قيد من وصف/مستند | OCR/نص←مسودة قيد بمرجع معيار وثقة وتنبيه | قبول/تعديل/رفض بسبب؛ ترحيل بسير أصلي | مجموعة حالات محاسبية محسومة يدوياً (عربي/إنجليزي، ضريبة، عملات)؛ دقة حسابات/مبالغ/أبعاد منفصلة؛ رفض عند غموض لا تخمين |
| مدقق ذكي: تنبيهات رقابة | قيود/مطابقات/SoD←تنبيه مصنف بدليل وإجراء مقترح | إغلاق بمراجع مستقل عن منشئ الحدث | حالات شذوذ مزروعة معروفة + حالات سليمة؛ معدل إنذار كاذب وفاتت كشف مقاسان على عينة معلنة |
| CFO/توصيات ذكية | تقارير مطابقة أستاذ←شرح انحراف وتوقع بافتراضات | لا إجراء مالي ذاتي؛ مصدر كل رقم ظاهر | إعادة حساب مستقلة للأرقام؛ توقع يقارن بفعلي لاحق؛ لا رقم بلا مصدر وتاريخ |
| استخراج مستندات | فاتورة/كشف←حقول مقترحة بمطابقة أصل | مراجعة حقل حقل قبل حفظ | دقة حقل بمستندات عربية/إنجليزية حقيقية الشكل؛ ثقة منخفضة توقف لا تمرر |
| مساعد إعداد/شاشات/تقارير | وصف←مسودة إعداد/تعريف مصمم | معاينة واعتماد ونشر بإصدار بشري | تعريف مولد يمر تحقق مخطط وصلاحيات؛ لا نشر ذاتي |
| تلخيص محاضر/بريد | اجتماع/رسائل مصرحة←قرارات ومهام مقترحة | اعتماد منظم قبل توزيع/مهام | مطابقة قرارات بأصل؛ لا اختراع مالك/موعد؛ عزل شركة في الاسترجاع |
| بحث/سؤال مالي | سؤال←إجابة بمراجع مستندات مصرحة | قراءة فقط بنطاق سائل | أسئلة عبر شركة يجب رفضها؛ اقتباس مصدر لكل ادعاء؛ هلوسة مقاسة |

حوكمة | Governance: سجل مزودين ومفاتيح مشفرة وتوجيه/تجاوز فشل وموازنات وحصة لكل اشتراك (بلا تسعير محسوم)؛ أدوات مقيدة بصلاحية المستخدم لا أوسع؛ تنقيح بيانات حساسة قبل مزود خارجي بسياسة دولة/عميل؛ سجل كل تشغيل (نموذج، قالب موجه بإصدار، مدخلات مرجعية، مخرج، قرار بشري، تكلفة)؛ إيقاف سطح AI عند تجاوز عتبة خطأ معلنة في خطة تقييمه؛ عبارة التسويق «Powered by AI» فقط، لا نسبة لمزود بلا اتفاق مكتوب.

## 11. معايير القبول وRTM | Acceptance Criteria & RTM (§40)

**الوضع: 0/106 مقبولاً.** لا بند ينتقل إلى مقبول بكتابة كود أو دمج أو نشر. بوابة قبول أي بند:

1. **سيناريو E2E حي** بمستأجرين وشركتين على الأقل (وبفرعين حيث ينطبق) من واجهة مستخدم حقيقية لا نموذج RPC خام، ببيانات ممثلة وأرقام محسوبة يدوياً مسبقاً.
2. **عزل سلبي:** قراءة/كتابة/بحث/تصدير عبر مستأجر وشركة وفرع تُرفض كلها، بما فيها معرفات مباشرة وروابط مرفقات.
3. **SoD سلبي:** منشئ لا يعتمد/يرحّل/يدفع عمله؛ تفويض لا يكسر الفصل؛ لا اعتماد ذاتي؛ المنفرد يحتاج معتمِداً خارجياً مستقلاً فعلياً أو يعمل بوضع مقيد بلا ترحيل.
4. **مطابقة أستاذ:** ميزان مدين=دائن، رقابة AR/AP/مخزون/خزينة تطابق سجلاتها، قوائم تتوازن وتدفق نقدي يطابق حركة نقدية، إقرار ضريبي يطابق فواتير مرحّلة.
5. **عدم تكرار وتزامن:** إعادة إرسال/تشغيل لا تضاعف أثراً؛ سباق ترحيل/إقفال لا يهرب من قفل؛ مرحّل لا يعدل ويُعكس فقط.
6. **تجربة منتج:** عربي RTL/إنجليزي LTR، موبايل ولوحة مفاتيح، أخطاء مفهومة، بلا JSON/UUID خام للمستخدم النهائي.
7. **دليل محفوظ:** نسخة مثبتة (SHA)، خطوات إعادة إنتاج، نتائج اختبارات آلية حاجبة، لقطات/سجلات منقحة، مراجع مستقل وقّع على نفس النسخة، تحديث RTM بالبند وحده.
8. **لا ادعاء امتثال** دولة/معيار بلا مراجعة متخصص مؤهل وبيئة/قبول رسمي حيث يلزم (ZATCA/ETA/IPSAS/XBRL).

توزيع RTM الحالي للعمل لا للقبول: حوكمة GOV، منصة PLT، مالية FIN، تشغيل OPS، تعليم EDU، مؤسسي ENT، ذكاء AI، توسع SCALE، صناعات IND، وبندا BADP منفصلان عن ERP. أولوية إغلاق فجوات حية قبل توسع: تعرض بنكي P0 ← VAT أصفار ← Maker/Checker للمسارات الستة المحظورة ← ميزان/إقفال مقبولان.

## 12. خارطة التنفيذ S0–S9 | Implementation Roadmap S0–S9

> مراحل تسلسلية ببوابات خروج بدليل؛ لا تواريخ ملتزمة هنا لأنها قرار مالك وموارد. خريطة S0–S9 في مستودع المشروع (`CAPABILITY_MAP.json`، 2026-12-11، مقبول صفر) متأخرة عن main وتحتاج إعادة مزامنة مع هذه المراحل قبل اعتبار التطابق. المهام الساعية موقوفة بقرار مالك حتى اعتماد Blueprint؛ لا استئناف إلا بقرار صريح.

| مرحلة Stage | النطاق Scope | بوابة خروج Exit gate (دليل) |
|---|---|---|
| S0 حسم وحوكمة | اعتماد Blueprint وADR A1/A2/A7 (§13)، جرد RPC حي §3.6، إغلاق تعرض بنكي P0 بلا أي تنازل للإطلاق أو التشغيل المتأثر | نسخة مثبتة موقعة مراجعين+مالك؛ جرد مطابق؛ اختبار عزل بنكي ناجح |
| S1 نواة منصة | منظمة/هوية/استحقاقات/بيانات رئيسية/Setup Wizard خادمي، نسخ/استعادة، UAT معزولة | عزل مستأجرين/شركتين؛ استعادة ممثلة موثقة |
| S2 نواة محاسبية | COA وقوالب وبذور وتحديد حسابات، محرك ترحيل، ميزان/قوائم/إقفال، VAT حقيقي | مطابقة أستاذ وإقرار؛ بنود FIN جوهرية مقبولة في RTM |
| S3 ذمم وخزينة وأصول | AR/AP وائتمان، تسوية بنكية، أصول/إيجارات/متكررة بـSoD خادمي | رقابات مطابقة؛ مسارات ستة مفتوحة باعتماد مستقل |
| S4 دورات تشغيلية | O2C/P2P/مخزون-WMS بتتبع مستند حتى قيد، CRM/CPQ | دورات E2E بأرقام يدوية؛ لا يتيم/مكرر |
| S5 مجموعة وامتثال | تجميع/Intercompany، حزم دول أولى بعمق (ترتيب بقرار مالك)، فوترة إلكترونية بقبول رسمي | ميزان مجمع مطابق؛ لا ادعاء امتثال بلا دليل جهة |
| S6 تعليم وHCM ومشاريع | EDU-SCH/UNI/ACM، رواتب دولة أولى، PPM/PSA | رسوم/رواتب تطابق أستاذ؛ خصوصية قاصرين/موظفين مختبرة |
| S7 حزم صناعات | حزمة واحدة بعمق كل مرة (لا 14 دفعة واحدة): تصنيع/إنشاءات/عقارات/تجزئة… بترتيب سوق | حزمة مقبولة E2E قبل بدء ادعاء تالية |
| S8 منصة متقدمة وAI | مصمما شاشات/تقارير، BI، تواصل §41، بوابات، AI محكوم بتقييم §10 | كل سطح AI/مصمم مقبول بتقييمه؛ عزل بوابات سلبي |
| S9 تجاري وتوسع | تسعير واشتراكات ومدفوعات وقانوني، أداء/توسع مقاس، دول/حزم إضافية | بيع فقط لما قُبل؛ RPO/RTO وأداء بدليل قياس |

قاعدة انتقال: مرحلة لا تُعلن منجزة ببنود جزئية؛ إما بوابتها بدليل أو تبقى مفتوحة بفجوات مسماة. عمل متوازٍ مسموح في التصميم والموك أب، لا في ادعاء القبول.


---

## 13. صفحة قرارات المالك | Owner Decision Page

> تُملأ وتُوقَّع بنداً بنداً؛ «موافقة عامة» لا تحسم بنداً. أي تأجيل يُسجل بأثره المعلن أدناه. *Decide item by item; a blanket approval settles nothing. Deferral carries the stated consequence.*

### 13.1 ADR محاسبية A1/A2/A7 | Accounting ADRs A1/A2/A7

**المراجع الحاكمة:** [ADR-A1 — الدفاتر المتوازية وتعدد المعايير](../../architecture/adr/ADR-A1-parallel-ledgers-multi-gaap.md)؛ [ADR-A2 — المحاسبة الموازنية والصناديق IPSAS](../../architecture/adr/ADR-A2-public-sector-budgetary-fund-accounting.md)؛ [ADR-A7 — العملات وإعادة التقييم وCTA](../../architecture/adr/ADR-A7-fx-revaluation-translation-cta.md). الثلاثة **PROPOSED** حتى تصويت المراجعين الأربعة على رأس واحد واعتماد المالك؛ لا تجميد لمخطط القيود أو المبالغ قبل ذلك.

| # | القرار المطلوب بالضبط Exact decision | خيارات Options | أثر التأجيل Deferral effect |
|---|---|---|---|
| D-A1 | اعتماد ADR-A1: مبدأ رائد **قابل للضبط لكل كيان وولاية** (IFRS مرشح افتراضي لا إلزام عالمي)، ودفاتر متوازية كاملة لأي دفتر قانوني/ضريبي/خارجي، وتمثيل الفروق للعروض الإدارية الداخلية الموسومة غير القانونية فقط | اعتماد المقترح / تعديله بنداً بنداً / تأجيل صريح لما قبل تجميد المخطط | لا تجميد مخطط قيود ولا تسويق Multi-GAAP |
| D-A2 | اعتماد ADR-A2: أساس نقدي IPSAS معيار إبلاغ مستقل، ومطابقة IPSAS 24، وحجوزات موازنة آمنة للتزامن بلا ازدواج التزام ومصروف | اعتماد المقترح / تعديله / تأجيل لما قبل حزمة القطاع العام | لا بناء محاسبة موازنية ولا ادعاء IPSAS |
| D-A7 | اعتماد ADR-A7: فصل عملة المعاملة والعملة الوظيفية للكيان وعملة الدفتر وعملة العرض، وإعادة تقييم كل دفتر مطبق، وتدوير CTA عند الاستبعاد وفق IAS 21 §48–48C | اعتماد المقترح / تعديله / تأجيل لما قبل تجميد أعمدة المبالغ | لا تجميد أعمدة مبالغ ولا ترحيل متعدد عملات موسع |
| D-A5 | وضع منفرد وSoD: اعتماد ذاتي موثق بتحذير أم معتمِد خارجي إلزامي؟ | ذاتي موثق / خارجي | منفرد لا يرحّل قيده — مانع إطلاق تجاري |

### 13.2 التسعير والتجاري | Pricing & commercial (مفتوح — بلا أرقام مقترحة هنا)

| # | القرار Exact decision |
|---|---|
| D-P1 | نموذج تسعير: لكل شركة/مستخدم/وحدة/حزمة؟ وعملة/عملات البيع؟ |
| D-P2 | أرقام الخطط وحدودها (شركات/مستخدمون/وحدات/حصة AI) — تُدخل بقرار مالك فقط، لا تُستنتج |
| D-P3 | مدة تجربة وشروط انتهاء/تجديد/استرداد |
| D-P4 | كيان قانوني ودولة تأسيس وضرائب بيع (غير مؤكد حتى اليوم) وشروط/خصوصية/استرداد للنشر |
| D-P5 | مزود مدفوعات وتوقيته؛ قبل حسمه لا ادعاء اشتراك مدفوع |

أثر التأجيل: الاستحقاقات تُبنى بلا حدود سعرية، ولا صفحة أسعار ولا بيع.

### 13.3 ترحيلات 0062–0065 | Migrations 0062–0065 apply approval

| # | القرار Exact decision |
|---|---|
| D-M1 | الموافقة الصريحة على تطبيق 0062 و0063 و0064 و0065 حياً عبر مسار Lovable المدار، مع علم أنها قد تستهلك رصيد Lovable (قاعدة «لا رصيد» قائمة حتى هذا القرار) — موافقة لكل ترحيل أو للمجموعة بترتيب محدد |
| D-M2 | اشتراطات قبل التطبيق: نسخة احتياطية موثقة، مطابقة سجل الترحيلات الحي ذي 67 صفاً والصف الإضافي 67 قبل أي تطبيق، خطة تراجع، نافذة تطبيق، وتحقق حي بعد كل ترحيل (مسودة إعداد خادمية، رفض/عكس) |
| D-M3 | إن رُفض/أُجل: قبول القيود المعلنة (مسودة إعداد محلية، عكس/رفض غير مقبولين حياً) وتسجيلها للمستخدم بلا تجميل |

### 13.4 إصلاح `bank_statement_lines` | Bank statement lines fix approval

| # | القرار Exact decision |
|---|---|
| D-B1 | الموافقة الفورية على إغلاق تعرض عبر شركات P0 حياً (RLS/منح) عبر المسار المدار، بما فيه أي استهلاك رصيد لازم لهذا الإصلاح وحده إن وُجد |
| D-B2 | قبول معيار إغلاق: اختبار سلبي عبر شركتين ومستأجرين على قراءة/كتابة/تصدير سطور كشف، بدليل حي محفوظ |
| D-B3 | إن تأجل رغم التوصية: توقيع مالك بتحمل مخاطرة تعرض حي معلن وتاريخ مراجعة؛ التوصية المهنية المسجلة: لا تأجيل |

### 13.5 عائلة 31 — التعاون | Family 31 — Collaboration confirmation

الهيكل الحالي 30 عائلة وظيفية؛ البريد الداخلي والاجتماعات (§41، شاشات 25–28، COM-01…05) غائبة اليوم وبلا عائلة مرقمة.

| # | القرار Exact decision |
|---|---|
| D-C1 | تأكيد إضافة **عائلة 31: التعاون Collaboration** (بريد داخلي، تقويم/اجتماعات، محاضر، مهام متابعة، صندوق موافقات مرتبط) إلى الهيكل الرسمي، أو إبقاؤها قسماً §41 بلا عائلة |
| D-C2 | نطاقها: داخل مجموعة بلا عزل شركة أم عزل شركة مع دعوة عابرة صريحة؟ (المواصفة §1.5/§9 تفترض الثاني) |
| D-C3 | استحقاقها: وحدة `COLLAB` مستقلة أم ضمن CORE؟ ومرحلتها في S0–S9 (المواصفة تضعها S8) |
| D-C4 | حدود احتفاظ وبحث قانوني وخصوصية رسائل/محاضر |

### 13.6 الاعتماد النهائي | Ratification

| # | القرار Exact decision |
|---|---|
| D-R1 | تثبيت نسخة Blueprint النهائية بمرجع GitHub محدد (SHA) تشمل هذا الملحق وملحقي أ/ب |
| D-R2 | مراجعات صريحة على نفس النسخة المثبتة: Baz ثم ChatGPT وClaude، وCodex عند عودة حصته (نموذج GPT-6 Luna Medium يتحقق قبل بدئه)؛ أي اعتراض يبقى مسجلاً لا يُحذف |
| D-R3 | اعتماد مالك صريح بعد D-R2 وحسم/تأجيل موثق لبنود 13.1–13.5؛ قبله الحالة `review_candidate` ولا إجماع يُدعى |
| D-R4 | قرار استئناف المهام الساعية الموقوفة: استئناف بنطاق وصلاحيات مكتوبة أم استمرار إيقاف؛ لا استئناف ضمني باعتماد المخطط وحده |
| D-R5 | إذن تسويق: لا قدرة تُسوَّق إلا ببند RTM مقبول بدليل حي (§11)؛ اعتماد المخطط لا يفتح التسويق |

**توقيع المالك | Owner sign-off:** الاسم __________ · التاريخ __________ · البنود المعتمدة __________ · البنود المؤجلة بأثرها __________ · مرجع النسخة المثبتة (SHA) __________

---

## 14. روابط المصادر | Source links

- كتالوج شاشات/تقارير ومخططات: `../APPENDIX_A_SCREENS_REPORTS.md` · قرارات ومراجعات: `../APPENDIX_B_DECISIONS_REVIEWS.md`
- هيكل 1–41 ودفعات: `../MASTER_BLUEPRINT_AR_EN.md` · دمج نهائي وRTM مفصل: `../FINAL_BLUEPRINT_AR_EN.md` · حالة صادقة مختصرة: `../BLUEPRINT.md`
- جرد مصدر 159 RPC وحد إثباته: `../../page-module-inventory.md` · موك أب 8 شاشات: `../mockups.html`
- أي تعارض بين هذا الملحق ومصدره يُحسم بتعديل موثق في النسخة المثبتة، لا بقراءة صامتة.
