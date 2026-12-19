import type { RpcName } from "./contract";

export type Area = {
  id: string;
  module: string; // bmk.modules code that must be enabled for the company
  section: "financials" | "commercial" | "education";
  en: string;
  ar: string;
  views: RpcName[];
  actions: RpcName[];
};

export const AREAS: Area[] = [
  {
    id: "chart",
    module: "gl",
    section: "financials",
    en: "Chart of accounts",
    ar: "دليل الحسابات",
    views: ["bmk_chart_workspace"],
    actions: ["bmk_save_account"],
  },
  {
    id: "reports",
    module: "gl",
    section: "financials",
    en: "Fiscal year and legacy report tools",
    ar: "السنة المالية وأدوات التقارير السابقة",
    // Legacy live trial-balance RPC currently sums unposted/out-of-period rows. Do not offer until corrected server version is verified.
    views: ["bmk_financial_statements", "bmk_cash_flow_statement", "bmk_balances_by_dimension"],
    actions: ["bmk_setup_fiscal_year", "bmk_close_fiscal_year"],
  },
  {
    id: "budgets",
    module: "gl",
    section: "financials",
    en: "Budgets",
    ar: "الموازنات",
    views: ["bmk_budget_workspace", "bmk_budget_vs_actual"],
    actions: ["bmk_save_budget"],
  },
  {
    id: "assets",
    module: "fixed_assets",
    section: "financials",
    en: "Fixed assets",
    ar: "الأصول الثابتة",
    views: ["bmk_assets_workspace"],
    actions: [
      "bmk_save_asset_category",
      "bmk_save_asset",
      "bmk_run_depreciation",
      "bmk_dispose_asset",
    ],
  },
  {
    id: "leases",
    module: "fixed_assets",
    section: "financials",
    en: "Leases",
    ar: "عقود الإيجار",
    views: ["bmk_leases_workspace", "bmk_lease_schedule"],
    actions: ["bmk_save_lease", "bmk_post_lease_period"],
  },
  {
    id: "tax",
    module: "tax",
    section: "financials",
    en: "Tax & VAT",
    ar: "الضرائب وضريبة القيمة المضافة",
    views: ["bmk_tax_workspace", "bmk_vat_return", "bmk_calc_tax"],
    actions: ["bmk_set_tax_code"],
  },
  {
    id: "income-tax",
    module: "tax",
    section: "financials",
    en: "Income tax (IAS 12)",
    ar: "ضريبة الدخل (IAS 12)",
    // Calculation/proposal screens; durable persistence (0077) is
    // code-only until applied through the owner-approved managed migration path; no RPC is
    // called from this area yet, so views/actions stay empty by design.
    views: ["bmk_calculation_runs_workspace", "bmk_get_calculation_run"],
    actions: ["bmk_save_calculation_run", "bmk_transition_calculation_run"],
  },
  {
    id: "billing",
    module: "gl",
    section: "financials",
    en: "Subscription billing",
    ar: "فوترة الاشتراكات",
    // Calculation/proposal screens only: no gateway is connected and no
    // price is published. Persistence/webhooks await a confirmed legal
    // entity, a gateway account and an owner-approved managed migration.
    views: ["bmk_calculation_runs_workspace", "bmk_get_calculation_run"],
    actions: ["bmk_save_calculation_run", "bmk_transition_calculation_run"],
  },
  {
    id: "payroll",
    module: "hr_payroll",
    section: "financials",
    en: "Human resources & payroll",
    ar: "الموارد البشرية والرواتب",
    // Calculation/proposal screens only until employee records, attendance
    // and persistence tables/RPCs are applied through the owner-approved
    // managed migration path; no RPC is called from this area yet, so
    // views/actions stay empty by design. The hr_payroll module code
    // already exists in the module seed / trial signup.
    views: ["bmk_calculation_runs_workspace", "bmk_get_calculation_run"],
    actions: ["bmk_save_calculation_run", "bmk_transition_calculation_run"],
  },
  {
    id: "consolidation",
    module: "gl",
    section: "financials",
    en: "Group consolidation & intercompany",
    ar: "توحيد المجموعة والمعاملات بين الشركات",
    // Calculation/proposal screens only until entity packs and
    // persistence tables/RPCs are applied through the owner-approved
    // managed migration path; cross-company access stays restricted to
    // users authorised in the group companies for intercompany, so
    // views/actions stay empty by design.
    views: ["bmk_calculation_runs_workspace", "bmk_get_calculation_run"],
    actions: ["bmk_save_calculation_run", "bmk_transition_calculation_run"],
  },
  {
    id: "parallel-ledgers",
    module: "gl",
    section: "financials",
    en: "Parallel ledgers & multi-GAAP",
    ar: "الدفاتر المتوازية وتعدد المبادئ المحاسبية",
    // Calculation/proposal screens only until ledger persistence
    // tables/RPCs are applied through the owner-approved managed
    // migration path; the governing principle is configurable per
    // entity/jurisdiction, so views/actions stay empty by design.
    views: ["bmk_calculation_runs_workspace", "bmk_get_calculation_run"],
    actions: ["bmk_save_calculation_run", "bmk_transition_calculation_run"],
  },
  {
    id: "recurring",
    module: "gl",
    section: "financials",
    en: "Recurring journals",
    ar: "القيود المتكررة",
    views: ["bmk_recurring_workspace"],
    actions: ["bmk_save_recurring", "bmk_run_recurring"],
  },
  {
    id: "financial-engines",
    module: "gl",
    section: "financials",
    en: "Financial engines (prepaid / accrual / revenue)",
    ar: "المحركات المالية (المقدمات والاستحقاقات والإيراد)",
    // Calculation/proposal screens; durable persistence (0077) is
    // code-only until applied through the owner-approved managed migration path; no RPC is
    // called from this area yet, so views/actions stay empty by design.
    views: ["bmk_calculation_runs_workspace", "bmk_get_calculation_run"],
    actions: ["bmk_save_calculation_run", "bmk_transition_calculation_run"],
  },
  {
    id: "end-of-service",
    module: "gl",
    section: "financials",
    en: "End-of-service benefit (UAE / Saudi Arabia)",
    ar: "مكافأة نهاية الخدمة (الإمارات / السعودية)",
    // Calculation/proposal screens; durable persistence (0077) is
    // code-only until applied through the owner-approved managed migration path; no RPC is
    // called from this area yet, so views/actions stay empty by design.
    views: ["bmk_calculation_runs_workspace", "bmk_get_calculation_run"],
    actions: ["bmk_save_calculation_run", "bmk_transition_calculation_run"],
  },
  {
    id: "allocations",
    module: "gl",
    section: "financials",
    en: "Cost allocations",
    ar: "توزيع التكاليف",
    views: ["bmk_allocation_workspace"],
    actions: ["bmk_save_allocation", "bmk_run_allocation"],
  },
  {
    id: "period-close",
    module: "gl",
    section: "financials",
    en: "Period-close readiness",
    ar: "جاهزية إقفال الفترة",
    views: ["bmk_period_close_workspace"],
    actions: [],
  },
  {
    id: "fx",
    module: "gl",
    section: "financials",
    en: "Foreign exchange",
    ar: "العملات الأجنبية",
    views: ["bmk_fx_workspace"],
    actions: ["bmk_save_exchange_rate"],
  },
  {
    id: "reference",
    module: "gl",
    section: "financials",
    en: "Reference data & numbering",
    ar: "البيانات المرجعية والترقيم",
    views: ["bmk_reference_lists", "bmk_numbering_workspace"],
    actions: ["bmk_set_numbering_scheme", "bmk_set_document_sequence"],
  },
  {
    id: "procurement",
    module: "procurement",
    section: "commercial",
    en: "Procurement",
    ar: "المشتريات",
    views: ["bmk_procurement_workspace"],
    actions: ["bmk_save_po", "bmk_approve_po", "bmk_receive_po", "bmk_invoice_po"],
  },
  {
    id: "sales",
    module: "sales",
    section: "commercial",
    en: "Sales orders",
    ar: "أوامر البيع",
    views: ["bmk_sales_workspace"],
    actions: ["bmk_save_so", "bmk_confirm_so", "bmk_deliver_so", "bmk_invoice_so"],
  },
  {
    id: "receivables",
    module: "ar",
    section: "commercial",
    en: "Receivables (AR)",
    ar: "الذمم المدينة",
    views: ["bmk_ar_workspace", "bmk_partners_workspace", "bmk_open_items_workspace"],
    actions: [
      "bmk_save_customer",
      "bmk_save_ar_invoice",
      "bmk_post_ar_invoice",
      "bmk_save_ar_receipt",
      "bmk_post_ar_receipt",
      "bmk_generate_ar_receipt_request",
      "bmk_clear_items",
    ],
  },
  {
    id: "payables",
    module: "ap",
    section: "commercial",
    en: "Payables (AP)",
    ar: "الذمم الدائنة",
    views: ["bmk_ap_workspace", "bmk_partners_workspace", "bmk_open_items_workspace"],
    actions: [
      "bmk_save_supplier",
      "bmk_save_ap_invoice",
      "bmk_post_ap_invoice",
      "bmk_save_ap_payment",
      "bmk_post_ap_payment",
      "bmk_generate_ap_payment_request",
      "bmk_clear_items",
    ],
  },
  {
    id: "inventory",
    module: "inventory",
    section: "commercial",
    en: "Inventory",
    ar: "المخزون",
    views: ["bmk_inventory_workspace"],
    actions: ["bmk_save_item", "bmk_create_stock_movement", "bmk_post_stock_movement"],
  },
  {
    id: "inventory-costing",
    module: "inventory",
    section: "commercial",
    en: "Inventory costing (IAS 2)",
    ar: "تكلفة المخزون (IAS 2)",
    // Calculation/proposal screens; durable persistence (0077) is
    // code-only until applied through the owner-approved managed migration path; no RPC is
    // called from this area yet, so views/actions stay empty by design.
    views: ["bmk_calculation_runs_workspace", "bmk_get_calculation_run"],
    actions: ["bmk_save_calculation_run", "bmk_transition_calculation_run"],
  },
  {
    id: "pricing",
    module: "sales",
    section: "commercial",
    en: "Price lists & discount approvals",
    ar: "قوائم الأسعار واعتماد الخصومات",
    // Calculation-only screen (OPS-008 core): nothing is saved and no
    // quote is converted to an order, and no RPC is called from this area
    // yet, so views/actions stay empty by design. Persistence and
    // quote-to-order conversion await an owner-approved managed migration;
    // the sales module gate is presentation only until then.
    views: [],
    actions: [],
  },
  {
    id: "returns",
    module: "inventory",
    section: "commercial",
    en: "Returns & credit/debit notes",
    ar: "المرتجعات وإشعارات الخصم والإضافة",
    // Calculation/journal-proposal screen only (OPS-003 core): nothing is
    // saved, posted or stock-moved, and no RPC is called from this area
    // yet, so views/actions stay empty by design. Persistence and the
    // governed posting path await an owner-approved managed migration;
    // the inventory module gate is presentation only until then.
    views: [],
    actions: [],
  },
  {
    id: "treasury",
    module: "treasury",
    section: "financials",
    en: "Treasury & cash",
    ar: "الخزينة والنقدية",
    views: ["bmk_treasury_workspace"],
    actions: ["bmk_save_cash_account"],
  },
  {
    id: "school",
    module: "education",
    section: "education",
    en: "Students & enrollment",
    ar: "الطلاب والتسجيل",
    views: ["bmk_education_workspace"],
    actions: [
      "bmk_save_academic_year",
      "bmk_save_term",
      "bmk_save_grade_level",
      "bmk_save_section",
      "bmk_save_student",
      "bmk_save_guardian",
      "bmk_link_guardian",
      "bmk_enroll_student",
      "bmk_promote_students",
    ],
  },
  {
    id: "fees",
    module: "education",
    section: "education",
    en: "Fees",
    ar: "الرسوم الدراسية",
    views: ["bmk_fees_workspace"],
    actions: ["bmk_save_fee_item", "bmk_bill_student_fee"],
  },
  {
    id: "assessments",
    module: "education",
    section: "education",
    en: "Assessments & results",
    ar: "التقييمات والنتائج",
    views: ["bmk_education_workspace", "bmk_assessment_results"],
    actions: [
      "bmk_save_subject",
      "bmk_save_assessment",
      "bmk_enter_result",
      "bmk_approve_assessment",
      "bmk_publish_assessment",
    ],
  },
  {
    id: "timetable",
    module: "education",
    section: "education",
    en: "Timetable & attendance",
    ar: "الجدول والحضور",
    views: ["bmk_timetable_workspace"],
    actions: [
      "bmk_save_teacher",
      "bmk_save_room",
      "bmk_save_timetable_slot",
      "bmk_record_attendance",
    ],
  },
];

export const SECTIONS = {
  financials: { en: "Financials", ar: "المالية" },
  commercial: { en: "Commercial", ar: "التجارة" },
  education: { en: "Education", ar: "التعليم" },
} as const;

/** Only areas whose module the backend reports as enabled are offered. */
export function visibleAreas(enabled: readonly string[] | null): Area[] {
  if (!enabled) return [];
  return AREAS.filter((a) => enabled.includes(a.module));
}

/** "bmk_save_asset_category" -> "Save asset category" */
export function rpcTitle(name: string): string {
  const s = name.replace(/^bmk_/, "").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
