import { decimalText } from "./decimalText";
import { decimalTextSum } from "./financialWorkspace";

/**
 * Export tables for the fixed-assets register, lease schedules/requests and
 * bank-reconciliation statement lines. Rows mirror exactly what each
 * workspace displays (the fixed-assets export follows the on-screen search
 * filter); known codes are localised, unknown codes pass through raw.
 * Money stays exact decimal text end to end — never through float.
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
const sumOrDash = (values: readonly (string | null)[]) => {
  const present = values.filter((v): v is string => v !== null && v !== "");
  return present.length ? decimalTextSum(present.map((v) => decimalText(v))) : "—";
};

export type FixedAssetReportRow = {
  code: string;
  display_code: string | null;
  name: string;
  category_id: string;
  acquisition_date: string;
  cost: string;
  accumulated_depreciation: string;
  nbv: string;
  status: string;
};

const ASSET_STATUSES: Record<string, readonly [string, string]> = {
  ACTIVE: ["Active", "نشط"],
  FULLY_DEPRECIATED: ["Fully depreciated", "مُهلك بالكامل"],
  DISPOSED: ["Disposed", "مستبعد"],
};

/** Displayed (search-filtered) fixed-assets register with displayed totals. */
export function fixedAssetsRegisterTable(
  assets: readonly FixedAssetReportRow[],
  categories: readonly { id: string; name: string }[],
  lang: Lang,
) {
  const categoryName = new Map(categories.map((c) => [c.id, c.name]));
  const headers =
    lang === "ar"
      ? [
          "الرمز",
          "الاسم",
          "الفئة",
          "تاريخ الاقتناء",
          "التكلفة",
          "الإهلاك المتراكم",
          "القيمة الدفترية",
          "الحالة",
        ]
      : [
          "Code",
          "Name",
          "Category",
          "Acquisition date",
          "Cost",
          "Accumulated depreciation",
          "Net book value",
          "Status",
        ];
  const rows = assets.map((a) => [
    a.display_code ?? a.code,
    a.name,
    categoryName.get(a.category_id) ?? "—",
    a.acquisition_date,
    decimalText(a.cost),
    decimalText(a.accumulated_depreciation),
    decimalText(a.nbv),
    localisedCode(lang, ASSET_STATUSES, a.status),
  ]);
  if (rows.length > 0) {
    rows.push([
      lang === "ar" ? "إجمالي الأصول المعروضة" : "Total of displayed assets",
      "",
      "",
      "",
      sumOrDash(assets.map((a) => a.cost)),
      sumOrDash(assets.map((a) => a.accumulated_depreciation)),
      sumOrDash(assets.map((a) => a.nbv)),
      "",
    ]);
  }
  return { headers, rows, numericColumns: [4, 5, 6] };
}

export type LeaseReportRow = {
  code: string;
  name: string;
  status: string;
  schedule_period_no: number | null;
  due_date: string | null;
  payment: string | null;
  interest: string | null;
  principal: string | null;
  amortization: string | null;
};

/** Next schedule line of every displayed lease, with displayed totals. */
export function leaseScheduleTable(leases: readonly LeaseReportRow[], lang: Lang) {
  const headers =
    lang === "ar"
      ? [
          "الرمز",
          "الاسم",
          "الحالة",
          "رقم فترة الجدول",
          "تاريخ الاستحقاق",
          "الدفعة",
          "الفائدة",
          "أصل المبلغ",
          "الإطفاء",
        ]
      : [
          "Code",
          "Name",
          "Status",
          "Schedule period",
          "Due date",
          "Payment",
          "Interest",
          "Principal",
          "Amortization",
        ];
  const amount = (v: string | null) => (v === null || v === "" ? "—" : decimalText(v));
  const rows = leases.map((l) => [
    l.code,
    l.name,
    localisedCode(lang, ASSET_STATUSES, l.status),
    l.schedule_period_no === null ? "—" : String(l.schedule_period_no),
    l.due_date ?? "—",
    amount(l.payment),
    amount(l.interest),
    amount(l.principal),
    amount(l.amortization),
  ]);
  if (rows.length > 0) {
    rows.push([
      lang === "ar" ? "إجمالي الفترات المعروضة" : "Total of displayed schedule lines",
      "",
      "",
      "",
      "",
      sumOrDash(leases.map((l) => l.payment)),
      sumOrDash(leases.map((l) => l.interest)),
      sumOrDash(leases.map((l) => l.principal)),
      sumOrDash(leases.map((l) => l.amortization)),
    ]);
  }
  return { headers, rows, numericColumns: [5, 6, 7, 8] };
}

export type LeaseRequestReportRow = {
  lease_code: string;
  period_code: string;
  schedule_period_no: number;
  status: string;
  requested_at: string;
  approved_at: string | null;
  posted_at: string | null;
};

const REQUEST_STATUSES: Record<string, readonly [string, string]> = {
  SUBMITTED: ["Submitted", "مُقدَّم للمراجعة"],
  APPROVED: ["Approved", "معتمد"],
  REJECTED: ["Rejected", "مرفوض"],
  POSTED: ["Posted", "مُرحَّل"],
  CANCELLED: ["Cancelled", "مُلغى"],
};

/** Displayed lease-posting approval requests register. */
export function leaseRequestsTable(requests: readonly LeaseRequestReportRow[], lang: Lang) {
  const headers =
    lang === "ar"
      ? [
          "عقد الإيجار",
          "الفترة المالية",
          "رقم فترة الجدول",
          "الحالة",
          "تاريخ الطلب",
          "تاريخ الاعتماد",
          "تاريخ الترحيل",
        ]
      : [
          "Lease",
          "Fiscal period",
          "Schedule period",
          "Status",
          "Requested at",
          "Approved at",
          "Posted at",
        ];
  const rows = requests.map((r) => [
    r.lease_code,
    r.period_code,
    String(r.schedule_period_no),
    localisedCode(lang, REQUEST_STATUSES, r.status),
    r.requested_at,
    r.approved_at ?? "—",
    r.posted_at ?? "—",
  ]);
  return { headers, rows, numericColumns: [] as number[] };
}

export type BankStatementReportRow = {
  cash_account_id: string;
  txn_date: string;
  description: string;
  reference: string;
  amount: string;
  matched_journal_id: string | null;
  matched_line_no: number | null;
};

/**
 * Displayed bank statement lines with matched/unmatched exact-decimal
 * totals. Amounts are summed as displayed across accounts and currencies,
 * as labelled — the workspace payload carries no per-line currency.
 */
export function bankStatementTable(
  lines: readonly BankStatementReportRow[],
  cashAccounts: readonly { id: string; code: string; name: string }[],
  lang: Lang,
) {
  const account = new Map(cashAccounts.map((a) => [a.id, `${a.code} — ${a.name}`]));
  const headers =
    lang === "ar"
      ? [
          "الحساب النقدي",
          "التاريخ",
          "الوصف",
          "المرجع",
          "المبلغ",
          "حالة المطابقة",
          "سطر القيد المطابق",
        ]
      : [
          "Cash account",
          "Date",
          "Description",
          "Reference",
          "Amount",
          "Match status",
          "Matched journal line",
        ];
  const rows = lines.map((l) => [
    account.get(l.cash_account_id) ?? "—",
    l.txn_date,
    l.description || "—",
    l.reference || "—",
    decimalText(l.amount),
    l.matched_journal_id
      ? pick(lang, ["Matched", "مطابق"])
      : pick(lang, ["Unmatched", "غير مطابق"]),
    l.matched_line_no === null ? "—" : String(l.matched_line_no),
  ]);
  if (rows.length > 0) {
    const total = (subset: readonly BankStatementReportRow[]) =>
      sumOrDash(subset.map((l) => l.amount));
    const summary: Array<[readonly [string, string], string]> = [
      [["Total of displayed lines", "إجمالي السطور المعروضة"], total(lines)],
      [["Matched total", "إجمالي المطابق"], total(lines.filter((l) => l.matched_journal_id))],
      [
        ["Unmatched total", "إجمالي غير المطابق"],
        total(lines.filter((l) => !l.matched_journal_id)),
      ],
    ];
    for (const [labelPair, value] of summary) {
      rows.push([pick(lang, labelPair), "", "", "", value, "", ""]);
    }
  }
  return { headers, rows, numericColumns: [4] };
}
