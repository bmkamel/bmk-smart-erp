# BMK Nexus — Blueprint تفصيلي ووثيقة معمارية | Detailed Blueprint & Architecture
**النسخة:** 2026-12-17 بعد اعتماد المالك الاتجاه والقرارات الخمسة · **الحالة:** `review_candidate` — لا إجماع ولا اعتماد نهائي
**المرجع الملزم:** `MASTER_BLUEPRINT_AR_EN.md` وملاحقه؛ هذه الوثيقة تجمع المعمارية والقرارات المعتمدة ولا تنشئ مرجعاً منافساً.

## 1) الرؤية والنطاق | Vision & Scope
ERP مؤسسي عملاق جاهز لكل الصناعات على نواة مشتركة واحدة: مستوى قدرات SAP/Oracle بسعر منخفض، متجاوزاً Odoo/Zoho في الجمع العميق: مجموعات متعددة الشركات والدفاتر والمعايير، عربي أصيل بمستندات وتفقيط وهجري، حزم امتثال مصر/السعودية/الإمارات والخليج، تعليم مدمج بالمالية، ضوابط مؤسسية، ذكاء مالي محكوم، معالج إعداد مجموعة-أولاً قابل للاستئناف، بريد واجتماعات داخلية. النطاق: 31 عائلة وظيفية (30 + التعاون والاتصالات باعتماد المالك)، 24 محركاً مشتركاً، 14 حزمة صناعة، 3 حزم تعليم، حزم دول مستقلة، 24 مظهراً، 20 مرحلة رحلة، 15 دورة أعمال، 94 شاشة و64 تقريراً جرداً مرجعياً قابلاً للاستكمال لا حداً أقصى. القرارات الـ190 محفوظة.

## 2) المعمارية | Architecture
- **نمط:** Modular monolith؛ React/TanStack/Vite/Tailwind، قاعدة Lovable Cloud، مخطط `bmk` خلف RPCs ‏`public.bmk_*` ‏SECURITY DEFINER، رفض افتراضي وRLS بلا منح مباشر.
- **العزل:** Tenant → Group → Company → Branch في كل كيان وعقد؛ اختبارات شركتين سالبة إلزامية؛ ثغرة `bank_statement_lines` (#270) مفتوحة حياً حتى الإصلاح المدار المعتمد من المالك.
- **محرك الترحيل الموحد:** حدث محاسبي واحد ذري، قيود متوازنة، قيد مرحّل غير قابل للتعديل (عكس فقط)، فصل Maker/Checker/Poster، الذكاء يقترح ولا يرحّل.
- **الدفاتر:** متوازية كاملة للقانوني/الضريبي/الخارجي (اعتماد المالك)، تمثيل فروق للعروض الإدارية الموسومة فقط؛ عملة دفتر ≠ عملة وظيفية للكيان؛ CTA يعاد تدويره عند الاستبعاد (IAS 21)، Cash-Basis IPSAS معيار مستقل، المبدأ الرائد قابل للضبط لكل كيان. ADR-A1/A2/A7 مصححة وPROPOSED حتى تصويت المراجعين؛ لا تجميد مخطط قبل اعتمادها.
- **المحركات الـ24:** ترحيل، سير عمل واعتمادات، صلاحيات RBAC/ABAC، ترقيم، ضرائب وفوترة إلكترونية، عملات، توحيد واستبعادات، تقارير ومصمم تقارير، مصمم شاشات، تكاملات API، إشعارات، تدقيق، بحث، مستندات، جدولة، استيراد، اشتراكات واستحقاقات، ذكاء، وغيرها كما في الـMaster.
- **الذكاء:** محاسب ذكي ومدقق ذكي وتوصيات/CFO؛ اقتراح بدليل وثقة واعتماد بشري؛ حصة وتكلفة لكل اشتراك؛ تقييم قبول لكل سطح قبل أي ادعاء.
- **الأمن والتشغيل:** MFA/SSO مخطط، سجل تدقيق، تشفير، خطة نسخ احتياطي واستعادة (غير مجربة رسمياً بعد، GOV-005)، ترحيلات إضافية عبر المسار المدار فقط بموافقة المالك، فحوص مطلوبة خضراء على الرأس الدقيق.
- **التجاري:** تجربة 90 يوماً؛ ملفات إعداد Express/Professional/Enterprise ليست أسعاراً؛ لا أسعار مخترعة؛ لا قدرة تُسوّق قبل دليل قبول حي.

## 3) الحالة الصادقة | Honest State
RTM المقبول رسمياً 0/106؛ إقرار VAT يعيد أصفاراً؛ ترحيلات مسجلة حياً 67 صفاً مع صف إضافي يحتاج مطابقة؛ RPC حياً 163 overload / 162 اسماً؛ عقود Wave 1 (#298–#303) ومصفوفة القرارات الـ190 غير مكتملة؛ تصويت Codex على بصمة واحدة معلق لحصته حتى 2026-12-19. المهام المجدولة الخمس موقوفة بقرار المالك.

## 4) بوابة الاعتماد النهائي | Ratification Gate
إغلاق #270 حياً + اعتماد ADR + عقود حرجة + مراجعات صريحة من Baz وClaude وChatGPT وCodex على بصمة واحدة + اعتماد المالك النهائي، ثم PR منفصل يقلب الحالة إلى `ratified` دون إضعاف الحارس.

## English Summary
Giant all-industry ERP on one shared core: SAP/Oracle-level capability at low price, exceeding Odoo/Zoho through deep combination (multi-company/multi-ledger/multi-GAAP groups, native Arabic documents, Egypt/Saudi/UAE/Gulf compliance, education integrated with finance, governed finance AI, group-first resumable Setup Wizard, internal mail/meetings). Scope: 31 functional families (incl. owner-confirmed Collaboration), 24 shared engines, 14 industry packs, 3 education packs, independent country packs, 24 themes, 20 journey stages, 15 business cycles, 94 screens / 64 reports as reference inventory. Architecture: modular monolith, `bmk` schema behind `public.bmk_*` SECURITY DEFINER RPCs, default-deny RLS, tenant/group/company/branch isolation, unified atomic posting kernel, immutable posted journals, Maker/Checker/Poster separation, AI proposes never posts. Owner-approved: full parallel ledgers (statutory/tax/external), difference-representation only for labelled management views, leading principle configurable per entity. Honest state: `review_candidate`, RTM 0/106, live `bank_statement_lines` defect open pending managed fix, VAT return zeros, ADR-A1/A2/A7 proposed, Codex vote pending. No consensus or final ratification claimed.
