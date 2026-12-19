import { decimalText } from "./decimalText";
import { decimalTextSum } from "./financialWorkspace";
import type { PeriodCloseTaskCode } from "./periodClose";

/**
 * Export tables for the Group 2 core-accounting workspaces (governed
 * posting register, period-close readiness, recurring templates register).
 * Rows mirror exactly what each workspace displays; known codes are
 * localised and unknown codes pass through raw. Money stays exact decimal
 * text end to end — never through float. The governed-posting RPC payload
 * carries no maker/checker/poster identities, so the register cannot show
 * them; that is a payload gap, not hidden data.
 */

type Lang = "en" | "ar";

const pick = (lang: Lang, pair: readonly [string, string]) => pair[lang === "ar" ? 1 : 0];

function localisedCode(
  lang: Lang,
  known: Record<string, readonly [string, string]>,
  value: string,
) {
  const pair = known[value] ?? known[value.toLocaleUpperCase()];
  return pair ? pick(lang, pair) : value;
}

export type GovernedPostingReportRow = {
  kind: string;
  period_id: string;
  posting_date: string;
  description: string;
  /** Exact decimal text from the server; preserved verbatim. */
  total: string;
  status: string;
};

const GOVERNED_KINDS: Record<string, readonly [string, string]> = {
  depreciation: ["Depreciation", "إهلاك"],
  disposal: ["Asset disposal", "استبعاد أصل"],
  recurring: ["Recurring journal", "قيد متكرر"],
  treasury_receipt: ["Treasury receipt", "مقبوضات خزينة"],
  treasury_payment: ["Treasury payment", "مدفوعات خزينة"],
};

const GOVERNED_STATUSES: Record<string, readonly [string, string]> = {
  SUBMITTED: ["Submitted", "مُقدَّم للمراجعة"],
  APPROVED: ["Approved", "معتمد"],
  REJECTED: ["Rejected", "مرفوض"],
  POSTED: ["Posted", "مُرحَّل"],
  CANCELLED: ["Cancelled", "مُلغى"],
};

/**
 * Journal register of the displayed governed-posting requests, with a
 * closing total row summing the exact decimal totals of every displayed
 * request (all statuses, as labelled).
 */
export function governedPostingRegisterTable(
  requests: readonly GovernedPostingReportRow[],
  periods: readonly { id: string; code: string }[],
  lang: Lang,
) {
  const periodCode = new Map(periods.map((period) => [period.id, period.code]));
  const headers =
    lang === "ar"
      ? ["النوع", "الفترة المالية", "تاريخ الترحيل", "الوصف", "الإجمالي", "الحالة"]
      : ["Kind", "Fiscal period", "Posting date", "Description", "Total", "Status"];
  const rows = requests.map((request) => [
    localisedCode(lang, GOVERNED_KINDS, request.kind),
    periodCode.get(request.period_id) ?? "—",
    request.posting_date,
    request.description,
    decimalText(request.total),
    localisedCode(lang, GOVERNED_STATUSES, request.status),
  ]);
  if (rows.length > 0) {
    rows.push([
      lang === "ar" ? "إجمالي الطلبات المعروضة" : "Total of displayed requests",
      "",
      "",
      "",
      decimalTextSum(requests.map((request) => decimalText(request.total))),
      "",
    ]);
  }
  return { headers, rows, numericColumns: [4] };
}

export const PERIOD_CLOSE_TASK_LABELS: Record<PeriodCloseTaskCode, readonly [string, string]> = {
  BANK_RECONCILIATION: ["Bank reconciliation", "مطابقة البنك"],
  AR_AP_RECONCILIATION: ["Receivables / payables reconciliation", "مطابقة الذمم المدينة والدائنة"],
  INVENTORY_VALUATION: ["Inventory valuation", "تقييم المخزون"],
  FIXED_ASSETS_LEASES: ["Fixed assets and leases", "الأصول الثابتة وعقود الإيجار"],
  FX_REVALUATION: ["Foreign-currency revaluation", "إعادة تقييم العملات الأجنبية"],
  ACCRUALS_PREPAYMENTS: ["Accruals and prepayments", "المستحقات والمصروفات المقدمة"],
  TAX_RECONCILIATION: ["Tax reconciliation", "مطابقة الضرائب"],
  INTERCOMPANY_RECONCILIATION: ["Intercompany reconciliation", "مطابقة الحسابات بين الشركات"],
  LEDGER_AND_REPORT_REVIEW: ["Ledger and reports review", "مراجعة الأستاذ والتقارير"],
  POSTING_CUTOFF: ["Posting cutoff", "إيقاف الترحيل للفترة"],
};

export type PeriodCloseSnapshotReport = {
  starts_on: string;
  ends_on: string;
  is_open: boolean;
  year_closed: boolean;
  pending_journals: number;
  posted_journals: number;
  invalid_posted_journals: number;
  misdated_posted_journals: number;
  earlier_open_periods: number;
  pending_fx_runs: number;
  automated_checks_pass: boolean;
};

export type PeriodCloseCaseReport = {
  display_code: string;
  status: string;
  prepared_at: string;
  reviewed_at: string | null;
  tasks: readonly {
    code: string;
    evidence: string | null;
    attested_at: string | null;
  }[];
};

const AUTOMATED_CHECKS: readonly (readonly [keyof PeriodCloseSnapshotReport, string, string])[] = [
  ["pending_journals", "Pending journals", "قيود معلقة"],
  ["posted_journals", "Posted journals", "قيود مرحلة"],
  ["invalid_posted_journals", "Invalid posted journals", "قيود مرحلة غير صالحة"],
  ["misdated_posted_journals", "Misdated posted journals", "قيود بتاريخ غير مطابق"],
  ["earlier_open_periods", "Earlier open periods", "فترات سابقة مفتوحة"],
  ["pending_fx_runs", "Pending FX revaluations", "إعادة تقييم عملات معلقة"],
];

/**
 * Period-close readiness report as displayed: the automated-check counts
 * for the selected period, then each readiness case with its attested-task
 * count and every checklist task with its saved evidence.
 */
export function periodCloseReadinessTable(
  snapshot: PeriodCloseSnapshotReport | null,
  cases: readonly PeriodCloseCaseReport[],
  periodCode: string,
  lang: Lang,
) {
  const headers =
    lang === "ar"
      ? ["القسم", "البند", "النتيجة", "الدليل / التفصيل", "تاريخ التوثيق أو المراجعة"]
      : ["Section", "Item", "Result", "Evidence / detail", "Attested or reviewed at"];
  const rows: string[][] = [];
  if (snapshot) {
    const section = lang === "ar" ? "الفحوصات الآلية" : "Automated checks";
    rows.push([
      section,
      lang === "ar" ? "الفترة المالية" : "Fiscal period",
      periodCode || `${snapshot.starts_on} — ${snapshot.ends_on}`,
      `${snapshot.starts_on} — ${snapshot.ends_on}`,
      "",
    ]);
    rows.push([
      section,
      lang === "ar" ? "حالة الفترة" : "Period status",
      snapshot.is_open ? (lang === "ar" ? "مفتوحة" : "Open") : lang === "ar" ? "مغلقة" : "Closed",
      snapshot.year_closed ? (lang === "ar" ? "السنة المالية مغلقة" : "Fiscal year closed") : "",
      "",
    ]);
    for (const [key, en, ar] of AUTOMATED_CHECKS) {
      rows.push([section, lang === "ar" ? ar : en, String(snapshot[key]), "", ""]);
    }
    rows.push([
      section,
      lang === "ar" ? "نتيجة الفحوصات الآلية" : "Automated checks result",
      snapshot.automated_checks_pass
        ? lang === "ar"
          ? "الفحوصات ناجحة"
          : "Checks pass"
        : lang === "ar"
          ? "الفحوصات تمنع المراجعة"
          : "Checks block review",
      "",
      "",
    ]);
  }
  for (const closeCase of cases) {
    const attested = closeCase.tasks.filter((task) => task.attested_at).length;
    rows.push([
      lang === "ar" ? "حالة الجاهزية" : "Readiness case",
      closeCase.display_code,
      localisedCode(
        lang,
        {
          OPEN: ["Open", "مفتوحة"],
          REVIEWED: ["Reviewed", "تمت مراجعتها"],
        },
        closeCase.status,
      ),
      lang === "ar"
        ? `مهام موثقة: ${attested} من ${closeCase.tasks.length} · أُعدّت في ${closeCase.prepared_at}`
        : `Tasks attested: ${attested} of ${closeCase.tasks.length} · Prepared at ${closeCase.prepared_at}`,
      closeCase.reviewed_at ?? "",
    ]);
    for (const task of closeCase.tasks) {
      const pair = PERIOD_CLOSE_TASK_LABELS[task.code as PeriodCloseTaskCode];
      rows.push([
        closeCase.display_code,
        pair ? pick(lang, pair) : task.code,
        task.attested_at
          ? lang === "ar"
            ? "موثق"
            : "Attested"
          : lang === "ar"
            ? "مفقود"
            : "Missing",
        task.evidence ?? "",
        task.attested_at ?? "",
      ]);
    }
  }
  return { headers, rows, numericColumns: [] as number[] };
}

export type RecurringTemplateReportRow = {
  code: string;
  name: string;
  frequency: string;
  next_run: string | null;
  active: boolean;
  lines: number;
  runs: number;
};

const RECURRING_FREQUENCIES: Record<string, readonly [string, string]> = {
  MONTHLY: ["Monthly", "شهري"],
  QUARTERLY: ["Quarterly", "ربع سنوي"],
  YEARLY: ["Yearly", "سنوي"],
};

/**
 * Recurring templates register as displayed, with a closing total row
 * summing template lines and runs across the displayed templates.
 */
export function recurringTemplatesTable(
  templates: readonly RecurringTemplateReportRow[],
  lang: Lang,
) {
  const headers =
    lang === "ar"
      ? ["الرمز", "الاسم", "التكرار", "الأسطر", "مرات التشغيل", "الحالة", "التشغيل التالي"]
      : ["Code", "Name", "Frequency", "Lines", "Runs", "Status", "Next run"];
  const rows = templates.map((template) => [
    template.code,
    template.name,
    localisedCode(lang, RECURRING_FREQUENCIES, template.frequency),
    String(template.lines),
    String(template.runs),
    template.active ? (lang === "ar" ? "نشط" : "Active") : lang === "ar" ? "غير نشط" : "Inactive",
    template.next_run ?? "—",
  ]);
  if (rows.length > 0) {
    rows.push([
      "",
      lang === "ar" ? "إجمالي القوالب المعروضة" : "Total of displayed templates",
      "",
      String(templates.reduce((sum, template) => sum + template.lines, 0)),
      String(templates.reduce((sum, template) => sum + template.runs, 0)),
      "",
      "",
    ]);
  }
  return { headers, rows, numericColumns: [3, 4] };
}
