import { decimalText } from "./decimalText";
import { decimalTextSubtract, decimalTextSum } from "./financialWorkspace";

/**
 * Export tables for the budgets and tax/VAT workspaces (Group 2 closing
 * export gaps). Builders take the exact RPC payloads the generic workspace
 * displays — bmk_budget_workspace, bmk_budget_vs_actual,
 * bmk_tax_workspace and bmk_vat_return — and mirror the displayed rows.
 * Money stays exact decimal text end to end — never through float.
 * Payload totals that arrive as JSON numbers (total_budget/total_actual)
 * are not trusted for export: totals are re-summed exactly from the
 * displayed decimal-text lines and labelled as displayed-line totals.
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

type Rec = Record<string, unknown>;
const asRec = (v: unknown): Rec =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {};
const asRows = (v: unknown): Rec[] =>
  Array.isArray(v) ? v.filter((r): r is Rec => !!r && typeof r === "object") : [];
const text = (v: unknown): string =>
  typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : "—";
const money = (v: unknown): string => (typeof v === "string" && v !== "" ? decimalText(v) : "—");
const sumMoney = (rows: readonly Rec[], key: string): string => {
  const values = rows
    .map((r) => r[key])
    .filter((v): v is string => typeof v === "string" && v !== "");
  return values.length ? decimalTextSum(values.map((v) => decimalText(v))) : "—";
};

const BUDGET_STATUSES: Record<string, readonly [string, string]> = {
  DRAFT: ["Draft", "مسودة"],
  APPROVED: ["Approved", "معتمدة"],
  ARCHIVED: ["Archived", "مؤرشفة"],
};

/** Displayed budgets register (accounts/periods are reference pickers). */
export function budgetsRegisterTable(data: unknown, lang: Lang) {
  const budgets = asRows(asRec(data)["budgets"]);
  const headers =
    lang === "ar" ? ["الرمز", "الاسم", "الحالة", "الإصدار"] : ["Code", "Name", "Status", "Version"];
  const rows = budgets.map((b) => [
    text(b["code"]),
    text(b["name"]),
    localisedCode(lang, BUDGET_STATUSES, text(b["status"])),
    text(b["version"]),
  ]);
  return { headers, rows, numericColumns: [] as number[] };
}

const ACCOUNT_CATEGORIES: Record<string, readonly [string, string]> = {
  ASSET: ["Asset", "أصول"],
  LIABILITY: ["Liability", "التزامات"],
  EQUITY: ["Equity", "حقوق ملكية"],
  REVENUE: ["Revenue", "إيرادات"],
  EXPENSE: ["Expense", "مصروفات"],
};

/** Budget vs actual lines with exact displayed-line totals. */
export function budgetVsActualTable(data: unknown, lang: Lang) {
  const lines = asRows(asRec(data)["lines"]);
  const headers =
    lang === "ar"
      ? ["رمز الحساب", "اسم الحساب", "الفئة", "الموازنة", "الفعلي", "الانحراف", "نسبة الانحراف %"]
      : ["Account code", "Account name", "Category", "Budget", "Actual", "Variance", "Variance %"];
  const rows = lines.map((l) => [
    text(l["code"]),
    text(l["name"]),
    localisedCode(lang, ACCOUNT_CATEGORIES, text(l["category"])),
    money(l["budget"]),
    money(l["actual"]),
    money(l["variance"]),
    money(l["variance_pct"]),
  ]);
  if (rows.length > 0) {
    const budget = sumMoney(lines, "budget");
    const actual = sumMoney(lines, "actual");
    rows.push([
      pick(lang, ["Total of displayed lines", "إجمالي السطور المعروضة"]),
      "",
      "",
      budget,
      actual,
      budget === "—" || actual === "—" ? "—" : decimalTextSubtract(actual, budget),
      "—",
    ]);
  }
  return { headers, rows, numericColumns: [3, 4, 5, 6] };
}

const TAX_KINDS: Record<string, readonly [string, string]> = {
  OUTPUT: ["Output tax", "ضريبة مخرجات"],
  INPUT: ["Input tax", "ضريبة مدخلات"],
  WITHHOLDING: ["Withholding", "استقطاع"],
};

/** Displayed active tax codes register (accounts are a reference picker). */
export function taxCodesTable(data: unknown, lang: Lang) {
  const payload = asRec(data);
  const accounts = new Map(
    asRows(payload["accounts"]).map((a) => [
      text(a["id"]),
      `${text(a["code"])} — ${text(a["name"])}`,
    ]),
  );
  const codes = asRows(payload["codes"]);
  const headers =
    lang === "ar"
      ? ["الرمز", "الاسم", "النوع", "النسبة %", "الدولة", "حساب الضريبة"]
      : ["Code", "Name", "Kind", "Rate %", "Country", "Tax account"];
  const rows = codes.map((c) => [
    text(c["code"]),
    text(c["name"]),
    localisedCode(lang, TAX_KINDS, text(c["kind"])),
    money(c["rate"]),
    text(c["country"]),
    accounts.get(text(c["account_id"])) ?? "—",
  ]);
  return { headers, rows, numericColumns: [3] };
}

/**
 * VAT return by tax code, followed by the displayed summary amounts
 * (output/input/withholding/net payable and bases) exactly as returned.
 */
export function vatReturnTable(data: unknown, lang: Lang) {
  const payload = asRec(data);
  const byCode = asRows(payload["by_code"]);
  const headers =
    lang === "ar"
      ? ["الرمز", "الاسم", "النوع", "النسبة %", "الوعاء", "الضريبة"]
      : ["Code", "Name", "Kind", "Rate %", "Base", "Tax"];
  const rows = byCode.map((c) => [
    text(c["code"]),
    text(c["name"]),
    localisedCode(lang, TAX_KINDS, text(c["kind"])),
    money(c["rate"]),
    money(c["base"]),
    money(c["tax"]),
  ]);
  const summary: Array<[readonly [string, string], string, string]> = [
    [["Output tax", "ضريبة المخرجات"], money(payload["output_base"]), money(payload["output_tax"])],
    [["Input tax", "ضريبة المدخلات"], money(payload["input_base"]), money(payload["input_tax"])],
    [["Withholding", "الاستقطاع"], "—", money(payload["withholding"])],
    [["Net payable", "الصافي المستحق"], "—", money(payload["net_payable"])],
  ];
  for (const [labelPair, base, tax] of summary) {
    if (tax !== "—") rows.push([pick(lang, labelPair), "", "", "", base, tax]);
  }
  return { headers, rows, numericColumns: [3, 4, 5] };
}

/** Export table for a budgets/tax generic-workspace view, or null. */
export function budgetTaxViewTable(view: string, data: unknown, lang: Lang) {
  switch (view) {
    case "bmk_budget_workspace":
      return budgetsRegisterTable(data, lang);
    case "bmk_budget_vs_actual":
      return budgetVsActualTable(data, lang);
    case "bmk_tax_workspace":
      return taxCodesTable(data, lang);
    case "bmk_vat_return":
      return vatReturnTable(data, lang);
    default:
      return null;
  }
}
