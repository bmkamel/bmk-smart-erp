export type Lang = "en" | "ar";
const dict = {
  appearance: { en: "Appearance", ar: "المظهر" },
  brandFinance: { en: "Finance", ar: "المالية" },
  brandPeople: { en: "HR", ar: "الموارد البشرية" },
  brandCrm: { en: "CRM", ar: "علاقات العملاء" },
  brandValues: { en: "BUSINESS · MANAGEMENT · KNOWLEDGE", ar: "الأعمال · الإدارة · المعرفة" },
  brandSupply: { en: "Supply chain", ar: "سلسلة الإمداد" },
  brandEducation: { en: "Education", ar: "التعليم" },
  brandOperations: { en: "Operations", ar: "العمليات" },
  appName: { en: "BMK Nexus", ar: "BMK Nexus" },
  demo: { en: "Demo preview", ar: "معاينة تجريبية" },
  demoNote: {
    en: "Synthetic sessions and organizations. No real sign-in, no credentials collected, no server or database isolation in this preview.",
    ar: "جلسات ومؤسسات تجريبية فقط. لا يوجد تسجيل دخول حقيقي ولا تُجمع أي بيانات اعتماد، ولا عزل على مستوى الخادم أو قاعدة البيانات في هذه المعاينة.",
  },
  signInTitle: { en: "Sign in to your workspace", ar: "الدخول إلى مساحة العمل" },
  signInSub: { en: "Choose a demo persona to continue.", ar: "اختر شخصية تجريبية للمتابعة." },
  continueAs: { en: "Continue as", ar: "المتابعة باسم" },
  release: { en: "Release 1 · Platform Foundation", ar: "الإصدار 1 · أساس المنصة" },
  company: { en: "Company", ar: "الشركة" },
  branch: { en: "Branch", ar: "الفرع" },
  activeScope: { en: "Active scope", ar: "النطاق النشط" },
  tenant: { en: "Tenant", ar: "المستأجر" },
  group: { en: "Group", ar: "المجموعة" },
  signOut: { en: "Sign out", ar: "تسجيل الخروج" },
  expire: { en: "Simulate session expiry", ar: "محاكاة انتهاء الجلسة" },
  assigned: { en: "Your assigned access", ar: "الصلاحيات المعيّنة لك" },
  assignedSub: {
    en: "Only these companies and branches appear in the selectors. Changing company resets the branch.",
    ar: "تظهر هذه الشركات والفروع فقط في القوائم. تغيير الشركة يعيد ضبط الفرع.",
  },
  branches: { en: "branches", ar: "فروع" },
  noAccessTitle: { en: "No access assigned", ar: "لا توجد صلاحيات معيّنة" },
  noAccessBody: {
    en: "Your account has no company or branch assignments yet. Ask a Group or Company Admin to grant access.",
    ar: "لا يملك حسابك أي تعيين لشركة أو فرع حتى الآن. اطلب من مدير المجموعة أو الشركة منحك الصلاحية.",
  },
  expiredTitle: { en: "Your session has expired", ar: "انتهت صلاحية جلستك" },
  expiredBody: {
    en: "For your security, please sign in again.",
    ar: "حفاظًا على أمانك، يرجى تسجيل الدخول مرة أخرى.",
  },
  signInAgain: { en: "Sign in again", ar: "تسجيل الدخول مجددًا" },
  role_system_admin: { en: "System Admin", ar: "مدير النظام" },
  role_group_admin: { en: "Group Admin", ar: "مدير المجموعة" },
  role_company_admin: { en: "Company Admin", ar: "مدير الشركة" },
  nextModules: {
    en: "AP, AR, cash, assets and operations modules arrive in later releases.",
    ar: "ستتوفر وحدات الموردين والعملاء والنقدية والأصول والعمليات في الإصدارات القادمة.",
  },
  lang: { en: "العربية", ar: "English" },
  language: { en: "Language", ar: "اللغة" },
  english: { en: "English", ar: "English" },
  arabic: { en: "العربية", ar: "العربية" },
  interactiveDemo: {
    en: "Interactive demo · synthetic data",
    ar: "عرض تجريبي تفاعلي · بيانات افتراضية",
  },
  underDevelopment: { en: "Under development", ar: "Under development" },
  brandTagline: { en: "Cloud ERP", ar: "Cloud ERP" },
  brandIntro: {
    en: "Explore tenant, group, company, and branch access in the Release 1 foundation preview.",
    ar: "استكشف صلاحيات المستأجر والمجموعة والشركة والفرع في معاينة أساس الإصدار الأول.",
  },
  demoWorkspace: { en: "Demo workspace", ar: "مساحة العمل التجريبية" },
  accessTitle: { en: "Workspace access", ar: "الدخول إلى مساحة العمل" },
  accessSubtitle: {
    en: "Select a ready-made role to explore the working preview.",
    ar: "اختر دورًا تجريبيًا جاهزًا لاستكشاف المعاينة العملية.",
  },
  choosePersona: { en: "Choose a demo persona", ar: "اختر شخصية تجريبية" },
  continue: { en: "Continue", ar: "متابعة" },
  demoAccessNote: {
    en: "Demo access uses fictional organizations and a browser-only session. No email, password, or real account is required.",
    ar: "يستخدم الدخول التجريبي مؤسسات افتراضية وجلسة داخل المتصفح فقط. لا حاجة إلى بريد إلكتروني أو كلمة مرور أو حساب حقيقي.",
  },
  finCore: { en: "Financial Core · General Ledger", ar: "النواة المالية · دفتر الأستاذ العام" },
  finCoreSub: {
    en: "Double-entry journal, chart of accounts, trial balance and statements for the selected company (demo books, kept in this browser tab).",
    ar: "قيود مزدوجة ودليل حسابات وميزان مراجعة وقوائم مالية للشركة المختارة (دفاتر تجريبية محفوظة في هذا التبويب فقط).",
  },
  journal: { en: "Journal entries", ar: "قيود اليومية" },
  coa: { en: "Chart of accounts", ar: "دليل الحسابات" },
  trialBalance: { en: "Trial balance", ar: "ميزان المراجعة" },
  statementsTab: { en: "Statements", ar: "القوائم المالية" },
  memo: { en: "Description", ar: "البيان" },
  account: { en: "Account", ar: "الحساب" },
  debit: { en: "Debit", ar: "مدين" },
  credit: { en: "Credit", ar: "دائن" },
  addLine: { en: "Add line", ar: "إضافة سطر" },
  removeLine: { en: "Remove line", ar: "حذف السطر" },
  post: { en: "Post entry", ar: "ترحيل القيد" },
  total: { en: "Total", ar: "الإجمالي" },
  err_minLines: {
    en: "An entry needs at least two lines with amounts.",
    ar: "يحتاج القيد إلى سطرين على الأقل بمبالغ.",
  },
  err_badAccount: {
    en: "Choose an account for every line with an amount.",
    ar: "اختر حسابًا لكل سطر يحتوي على مبلغ.",
  },
  err_badAmount: {
    en: "Each line takes either a debit or a credit, not negative amounts.",
    ar: "كل سطر يكون مدينًا أو دائنًا فقط، وبدون مبالغ سالبة.",
  },
  err_unbalanced: {
    en: "Total debits must equal total credits.",
    ar: "يجب أن يتساوى إجمالي المدين مع إجمالي الدائن.",
  },
  type_asset: { en: "Asset", ar: "أصول" },
  type_liability: { en: "Liability", ar: "التزامات" },
  type_equity: { en: "Equity", ar: "حقوق ملكية" },
  type_revenue: { en: "Revenue", ar: "إيرادات" },
  type_expense: { en: "Expense", ar: "مصروفات" },
  incomeStatement: { en: "Statement of comprehensive income", ar: "قائمة الدخل الشامل" },
  financialPosition: { en: "Statement of financial position", ar: "قائمة المركز المالي" },
  revenue: { en: "Revenue", ar: "الإيرادات" },
  expenses: { en: "Expenses", ar: "المصروفات" },
  netIncome: { en: "Net income", ar: "صافي الدخل" },
  assets: { en: "Total assets", ar: "إجمالي الأصول" },
  liabilities: { en: "Total liabilities", ar: "إجمالي الالتزامات" },
  equity: { en: "Equity incl. current profit", ar: "حقوق الملكية شاملة ربح الفترة" },
  bsBalanced: { en: "Assets = Liabilities + Equity ✓", ar: "الأصول = الالتزامات + حقوق الملكية ✓" },
  bsNotBalanced: {
    en: "Statement of financial position does not balance.",
    ar: "قائمة المركز المالي غير متوازنة.",
  },
  openItemsTitle: { en: "Open items", ar: "البنود المفتوحة" },
  openItemsAccountFilter: { en: "Control account", ar: "حساب الرقابة" },
  openItemsAllAccounts: { en: "All control accounts", ar: "كل حسابات الرقابة" },
  openItemsOnlyOpen: { en: "Open items only", ar: "البنود المفتوحة فقط" },
  openItemsSearch: { en: "Search document number", ar: "البحث برقم المستند" },
  openItemsExport: { en: "Export CSV", ar: "تصدير CSV" },
  openItemsExportXlsx: { en: "Export Excel workbook", ar: "تصدير مصنف Excel" },
  openItemsEntryDate: { en: "Entry date", ar: "تاريخ القيد" },
  openItemsDocument: { en: "Document", ar: "المستند" },
  openItemsPartnerType: { en: "Partner type", ar: "نوع الطرف" },
  openItemsCurrency: { en: "Currency", ar: "العملة" },
  openItemsAmount: { en: "Signed amount", ar: "المبلغ الموقّع" },
  openItemsStatus: { en: "Status", ar: "الحالة" },
  openItemsOpen: { en: "Open", ar: "مفتوح" },
  openItemsCleared: { en: "Cleared", ar: "مسوّى" },
  openItemsTotal: { en: "Net by currency", ar: "الصافي حسب العملة" },
  openItemsLoading: { en: "Loading open items…", ar: "جارٍ تحميل البنود المفتوحة…" },
  openItemsLoadError: { en: "Could not load open items.", ar: "تعذّر تحميل البنود المفتوحة." },
  openItemsDenied: {
    en: "Ledger read permission is required for this company.",
    ar: "تلزم صلاحية قراءة دفتر الأستاذ لهذه الشركة.",
  },
  openItemsTryAgain: { en: "Try again", ar: "إعادة المحاولة" },
  openItemsNoRows: {
    en: "No items match these filters.",
    ar: "لا توجد بنود مطابقة لهذه المرشحات.",
  },
  openItemsCustomer: { en: "Customer", ar: "عميل" },
  openItemsSupplier: { en: "Supplier", ar: "مورد" },
  openItemsOther: { en: "Other", ar: "أخرى" },
  description: { en: "Description", ar: "الوصف" },
  code: { en: "Code", ar: "الرمز" },
  name: { en: "Name", ar: "الاسم" },
  retry: { en: "Retry", ar: "إعادة المحاولة" },
  requestFailed: { en: "Request failed.", ar: "تعذّر تنفيذ الطلب." },
  pleaseWait: { en: "Please wait…", ar: "يرجى الانتظار…" },
  recurringTitle: { en: "Recurring journal templates", ar: "قوالب القيود المتكررة" },
  recurringMigrationRequired: {
    en: "This workspace is disabled until deployment evidence confirms migration 0034 is applied.",
    ar: "مساحة العمل معطلة حتى تأكيد نشر الترحيل 0034.",
  },
  recurringLoading: {
    en: "Loading recurring journals…",
    ar: "جارٍ تحميل القيود المتكررة…",
  },
  recurringIntro: {
    en: "Create and review balanced templates for the selected company. Posting stays disabled because the existing server run RPC posts immediately without a separate approval stage.",
    ar: "أنشئ القوالب المتوازنة وراجعها للشركة المحددة. يظل الترحيل معطلاً لأن وظيفة الخادم الحالية ترحّل فوراً دون مرحلة اعتماد منفصلة.",
  },
  recurringExisting: { en: "Existing templates", ar: "القوالب الحالية" },
  recurringLineCount: { en: "lines", ar: "أسطر" },
  recurringRunCount: { en: "runs", ar: "مرات" },
  recurringActive: { en: "Active", ar: "نشط" },
  recurringInactive: { en: "Inactive", ar: "غير نشط" },
  recurringNextRun: { en: "Next run", ar: "التشغيل التالي" },
  recurringEmpty: { en: "No templates yet.", ar: "لا توجد قوالب بعد." },
  recurringCreate: { en: "Create a template", ar: "إنشاء قالب" },
  recurringFrequency: { en: "Frequency", ar: "التكرار" },
  recurringMonthly: { en: "Monthly", ar: "شهري" },
  recurringQuarterly: { en: "Quarterly", ar: "ربع سنوي" },
  recurringYearly: { en: "Yearly", ar: "سنوي" },
  recurringNextRunDate: { en: "Next run date", ar: "تاريخ التشغيل التالي" },
  journalLines: { en: "Journal lines", ar: "أسطر القيد" },
  leafAccount: { en: "Leaf account", ar: "حساب تفصيلي" },
  chooseAccount: { en: "Choose account…", ar: "اختر حساباً…" },
  recurringSave: { en: "Save template", ar: "حفظ القالب" },
  recurringTemplateSaved: {
    en: "Template saved. It will not post until a user runs it.",
    ar: "حُفظ القالب. لن يُرحّل حتى يشغّله مستخدم.",
  },
  recurringPostingDisabled: {
    en: "Template posting is unavailable until the server provides approval and maker-checker controls. Saving a template does not create a journal.",
    ar: "ترحيل القوالب غير متاح حتى يوفر الخادم اعتماداً وضوابط maker-checker. حفظ القالب لا ينشئ قيداً.",
  },
  leasePostingTitle: { en: "Lease posting approvals", ar: "اعتمادات ترحيل الإيجار" },
  leasePostingIntro: {
    en: "Submit lease periods for independent review and posting. Each stage is enforced by the server.",
    ar: "أرسل فترات الإيجار لمراجعة وترحيل مستقلين. يفرض الخادم الفصل بين كل مرحلة.",
  },
  leasePostingLoading: {
    en: "Loading lease posting workflow…",
    ar: "جارٍ تحميل دورة ترحيل الإيجار…",
  },
  leasePostingRequest: { en: "Submit posting request", ar: "إرسال طلب ترحيل" },
  leasePostingLease: { en: "Lease", ar: "عقد الإيجار" },
  leasePostingPeriod: { en: "Fiscal period", ar: "الفترة المالية" },
  leasePostingCashAccount: { en: "Cash account", ar: "حساب النقدية" },
  leasePostingSelect: { en: "Choose…", ar: "اختر…" },
  leasePostingSchedule: { en: "Next schedule period", ar: "فترة الجدول التالية" },
  leasePostingRequests: { en: "Requests", ar: "الطلبات" },
  leasePostingNoRequests: {
    en: "No lease posting requests yet.",
    ar: "لا توجد طلبات ترحيل إيجار بعد.",
  },
  leasePostingNoSchedule: {
    en: "No unposted schedule periods remain.",
    ar: "لا توجد فترات غير مرحلة في الجدول.",
  },
  leasePostingApprove: { en: "Approve", ar: "اعتماد" },
  leasePostingReject: { en: "Reject", ar: "رفض" },
  leasePostingCancel: { en: "Cancel request", ar: "إلغاء الطلب" },
  leasePostingPost: { en: "Post", ar: "ترحيل" },
  leasePostingReason: { en: "Reason for rejection or cancellation", ar: "سبب الرفض أو الإلغاء" },
  leasePostingStatusSubmitted: { en: "Awaiting checker", ar: "بانتظار المراجع" },
  leasePostingStatusApproved: { en: "Awaiting poster", ar: "بانتظار المرحّل" },
  leasePostingStatusPosted: { en: "Posted", ar: "مرحّل" },
  leasePostingStatusRejected: { en: "Rejected", ar: "مرفوض" },
  leasePostingStatusCancelled: { en: "Cancelled", ar: "ملغى" },
  leasePostingAmountPayment: { en: "Payment", ar: "الدفعة" },
  leasePostingAmountInterest: { en: "Interest", ar: "الفائدة" },
  leasePostingAmountPrincipal: { en: "Principal", ar: "أصل الدين" },
  leasePostingAmountAmortization: { en: "Amortization", ar: "الإهلاك" },
  leasePostingPeriodNumber: { en: "Schedule no.", ar: "رقم الجدول" },
  recurringCodeAndNameRequired: {
    en: "Code and name are required",
    ar: "الرمز والاسم مطلوبان.",
  },
  recurringInvalidFrequency: { en: "Invalid frequency", ar: "التكرار غير صالح." },
  recurringInvalidNextRun: { en: "Invalid next-run date", ar: "تاريخ التشغيل التالي غير صالح." },
  recurringChooseLeafAccount: {
    en: "Choose an available leaf account",
    ar: "اختر حساباً تفصيلياً متاحاً.",
  },
  recurringLineSideRequired: {
    en: "Each line needs either a debit or a credit",
    ar: "يجب أن يحتوي كل سطر على مدين أو دائن فقط.",
  },
  recurringMinimumLines: {
    en: "At least two journal lines are required",
    ar: "يلزم سطران على الأقل في القيد.",
  },
  recurringTemplateUnbalanced: {
    en: "Template debits and credits must balance",
    ar: "يجب أن يتوازن مدين القالب ودائنه.",
  },
  assetsWorkspaceTitle: { en: "Fixed assets", ar: "الأصول الثابتة" },
  assetsRegisterCaveat: {
    en: "Asset registration stores the subledger record. It does not post an acquisition journal or prove the register-to-GL balance.",
    ar: "يسجل نموذج الأصل بيانات الدفتر الفرعي فقط؛ ولا ينشئ قيد اقتناء ولا يثبت مطابقة سجل الأصول مع دفتر الأستاذ.",
  },
  assetsLifecycleGate: {
    en: "Depreciation and disposal posting remain unavailable here until server-side approval and cash-account controls are verified.",
    ar: "يبقى ترحيل الإهلاك والاستبعاد غير متاح هنا حتى التحقق من اعتماد الخادم وضوابط حساب النقدية.",
  },
  assetsLifeMonths: { en: "Useful life (months)", ar: "العمر الإنتاجي (بالأشهر)" },
  assetsRegisterTitle: { en: "Register an existing acquisition", ar: "تسجيل اقتناء قائم" },
  assetsCategory: { en: "Asset category", ar: "فئة الأصل" },
  assetsSelectCategory: { en: "Select a category", ar: "اختر فئة" },
  assetsCode: { en: "Asset code", ar: "رمز الأصل" },
  assetsName: { en: "Asset name", ar: "اسم الأصل" },
  assetsNameEn: { en: "Name (English)", ar: "الاسم (الإنجليزية)" },
  assetsNameAr: { en: "Name (Arabic)", ar: "الاسم (العربية)" },
  assetsAcquisitionDate: { en: "Acquisition date", ar: "تاريخ الاقتناء" },
  assetsCost: { en: "Acquisition cost", ar: "تكلفة الاقتناء" },
  assetsSalvageValue: { en: "Salvage value", ar: "القيمة التخريدية" },
  assetsRegisterAsset: { en: "Register asset", ar: "تسجيل الأصل" },
  assetsSaved: {
    en: "Asset registered. No acquisition journal was posted.",
    ar: "تم تسجيل الأصل دون إنشاء قيد اقتناء.",
  },
  assetsRegisterList: { en: "Asset register", ar: "سجل الأصول" },
  assetsSearch: { en: "Search assets", ar: "البحث في الأصول" },
  assetsAccumulated: { en: "Accumulated depreciation", ar: "مجمع الإهلاك" },
  assetsNbv: { en: "Net book value", ar: "صافي القيمة الدفترية" },
  assetsStatus: { en: "Status", ar: "الحالة" },
  assetsActive: { en: "Active", ar: "نشط" },
  assetsFullyDepreciated: { en: "Fully depreciated", ar: "مستهلك بالكامل" },
  assetsDisposed: { en: "Disposed", ar: "مستبعد" },
  assetsNoRecords: { en: "No assets match this search.", ar: "لا توجد أصول تطابق البحث." },
  assetsNoConfiguredCategory: {
    en: "No asset category has a valid company-scoped posting account map. Ask the company administrator to review category accounts before registering an asset.",
    ar: "لا توجد فئة أصول ذات ربط محاسبي صالح لحسابات الشركة. اطلب من مدير الشركة مراجعة حسابات الفئات قبل تسجيل أصل.",
  },
  assetsLoading: { en: "Loading fixed assets…", ar: "جارٍ تحميل الأصول الثابتة…" },
  assetsLoadError: {
    en: "Could not load fixed assets and company accounts.",
    ar: "تعذّر تحميل الأصول الثابتة وحسابات الشركة.",
  },
  assetsDenied: {
    en: "Ledger access is required for this company.",
    ar: "يلزم توفر صلاحية دفتر الأستاذ لهذه الشركة.",
  },
  assetsRetry: { en: "Try again", ar: "إعادة المحاولة" },
  assetsValidationError: {
    en: "Check the required fields and company-scoped selections.",
    ar: "تحقق من الحقول المطلوبة والاختيارات التابعة للشركة المحددة.",
  },
  assetsActionFailed: {
    en: "The server could not complete this asset action.",
    ar: "تعذّر على الخادم إكمال إجراء الأصل.",
  },
} as const;
export type Key = keyof typeof dict;
export const t = (k: Key, l: Lang) => dict[k][l];

export const implementationCenterCopy = {
  "unknown": {
    "en": "Not verified",
    "ar": "غير متحقق منه"
  },
  "checking": {
    "en": "Checking server evidence…",
    "ar": "جارٍ التحقق من بيانات الخادم…"
  },
  "postingRules": {
    "en": "Posting rules",
    "ar": "قواعد الترحيل"
  },
  "usersRoles": {
    "en": "Users and roles",
    "ar": "المستخدمون والأدوار"
  },
  "dataMigration": {
    "en": "Data migration",
    "ar": "ترحيل البيانات"
  },
  "uat": {
    "en": "Acceptance testing",
    "ar": "اختبارات القبول"
  },
  "goLive": {
    "en": "Go-live",
    "ar": "التشغيل الفعلي"
  },
  "title": {
    "en": "Implementation Center",
    "ar": "مركز التنفيذ"
  },
  "intro": {
    "en": "Read-only evidence for this company. It does not establish readiness to go live.",
    "ar": "أدلة للقراءة فقط تخص هذه الشركة، ولا تثبت جاهزيتها للتشغيل الفعلي."
  },
  "subscriptionTitle": {
    "en": "Organization and subscription",
    "ar": "الشركة والاشتراك"
  },
  "subscriptionBody": {
    "en": "Company and branch are selected. Server confirmed an active subscription for this company.",
    "ar": "تم اختيار الشركة والفرع، وأكّد الخادم وجود اشتراك نشط لهذه الشركة."
  },
  "taxCurrency": {
    "en": "Currency and tax settings",
    "ar": "إعدادات العملة والضريبة"
  },
  "baseCurrency": {
    "en": "Base currency",
    "ar": "العملة الأساسية"
  },
  "country": {
    "en": "Country",
    "ar": "الدولة"
  },
  "taxRegime": {
    "en": "Tax regime",
    "ar": "النظام الضريبي"
  },
  "openConfiguration": {
    "en": "Open configuration",
    "ar": "فتح مركز التهيئة"
  },
  "chart": {
    "en": "Chart of accounts",
    "ar": "دليل الحسابات"
  },
  "hideChart": {
    "en": "Hide chart preview",
    "ar": "إخفاء معاينة الدليل"
  },
  "previewChart": {
    "en": "Preview company chart",
    "ar": "معاينة دليل الشركة"
  },
  "chartRead": {
    "en": "Accounts returned by the server for this company; this is not confirmation of group chart adoption.",
    "ar": "حسابات أعادها الخادم لهذه الشركة؛ لا يثبت ذلك اعتماد دليل المجموعة."
  },
  "chartEmpty": {
    "en": "No accounts returned. Setup is not verified.",
    "ar": "لم يرجع الخادم حسابات. الإعداد غير متحقق منه."
  },
  "chartSample": {
    "en": "Showing the first five accounts.",
    "ar": "تظهر أول خمسة حسابات."
  },
  "remaining": {
    "en": "Other readiness evidence",
    "ar": "باقي أدلة الجاهزية"
  }
} as const;
