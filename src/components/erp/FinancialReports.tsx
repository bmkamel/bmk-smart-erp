import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { callRpc, scopedArgs, RpcError, type Scope } from "@/lib/bmk/rpc";
import {
  statementSchema,
  cashFlowSchema,
  dimensionSchema,
  trialBalanceSchema,
  dimensions,
  validateRange,
  verifiedPeriod,
  reportCsv,
  decimalTextSum,
  decimalTextEqual,
  decimalTextSubtract,
} from "@/lib/bmk/financialWorkspace";
import { localizedName } from "@/lib/bmk/localizedName";
import { displayDecimal } from "@/lib/bmk/decimalText";
import { reportDocumentHtml, reportWorkbookXlsx } from "@/lib/bmk/reportExport";

type Kind = "statements" | "cash" | "dimensions" | "trial-balance";
const trialBalanceEnabled = import.meta.env["VITE_BMK_TRIAL_BALANCE_0052_APPLIED"] === "true";
type Table = {
  title: [string, string];
  columns: [string, string][];
  rows: string[][];
  numeric: number[];
};
export type Report = {
  tables: Table[];
  checks: { label: [string, string]; passed: boolean }[];
  from: string;
  to: string;
  kind: Kind;
};
const labels = {
  code: ["Account", "الحساب"],
  name: ["Name", "الاسم"],
  category: ["Category", "التصنيف"],
  amount: ["Amount", "المبلغ"],
  balance: ["Balance", "الرصيد"],
  section: ["Section", "القسم"],
  debit: ["Debit", "مدين"],
  credit: ["Credit", "دائن"],
} satisfies Record<string, [string, string]>;
const metric = (title: [string, string], rows: string[][]): Table => ({
  title,
  columns: [["Metric", "البند"], labels.amount],
  rows,
  numeric: [1],
});
const choices: [Kind, string, string][] = [
  ["statements", "Financial statements", "القوائم المالية"],
  ["cash", "Cash flow", "التدفقات النقدية"],
  ["dimensions", "Balances by dimension", "الأرصدة حسب البعد"],
  ["trial-balance", "Trial balance", "ميزان المراجعة"],
];
const dimLabels: Record<(typeof dimensions)[number], [string, string]> = {
  cost_center: ["Cost center", "مركز التكلفة"],
  profit_center: ["Profit center", "مركز الربح"],
  department: ["Department", "القسم"],
  segment: ["Segment", "القطاع"],
  functional_area: ["Functional area", "المجال الوظيفي"],
};

// Exported for pure model verification; this module still exports the screen component.
// eslint-disable-next-line react-refresh/only-export-components
export function financialReportModel(
  kind: Kind,
  raw: unknown,
  from: string,
  to: string,
  arabic: boolean,
  dimension: string,
): Report {
  const l = (en: string, ar: string) => (arabic ? ar : en);
  if (kind === "statements") {
    const d = verifiedPeriod(statementSchema.parse(raw), from, to),
      i = d.income_statement,
      b = d.balance_sheet;
    if (b.as_of !== to) throw new Error("Unexpected balance sheet date");
    return {
      kind,
      from,
      to,
      checks: [
        {
          label: ["Balance sheet equation (server check)", "معادلة المركز المالي (فحص الخادم)"],
          passed: b.balanced,
        },
      ],
      tables: [
        metric(
          ["Income statement totals", "إجماليات قائمة الدخل"],
          [
            [l("Revenue", "الإيرادات"), i.revenue],
            [l("Expense", "المصروفات"), i.expense],
            [l("Net income", "صافي الدخل"), i.net_income],
          ],
        ),
        {
          title: ["Income statement detail", "تفاصيل قائمة الدخل"],
          columns: [labels.code, labels.name, labels.category, labels.amount],
          rows: i.lines.map((x) => [x.code, localizedName(x, arabic), x.category ?? "", x.amount]),
          numeric: [3],
        },
        metric(
          ["Balance sheet totals", "إجماليات المركز المالي"],
          [
            [l("Assets", "الأصول"), b.assets],
            [l("Liabilities", "الالتزامات"), b.liabilities],
            [l("Equity contributions", "حقوق الملكية المساهمة"), b.equity_contributed],
            [l("Retained earnings", "الأرباح المحتجزة"), b.retained_earnings],
            [l("Total equity", "إجمالي حقوق الملكية"), b.equity_total],
          ],
        ),
        {
          title: ["Balance sheet detail", "تفاصيل المركز المالي"],
          columns: [labels.code, labels.name, labels.category, labels.balance],
          rows: b.lines.map((x) => [x.code, localizedName(x, arabic), x.category ?? "", x.balance]),
          numeric: [3],
        },
      ],
    };
  }
  if (kind === "cash") {
    const d = verifiedPeriod(cashFlowSchema.parse(raw), from, to);
    return {
      kind,
      from,
      to,
      checks: [
        {
          label: [
            "Cash movement reconciliation (server check)",
            "مطابقة حركة النقدية (فحص الخادم)",
          ],
          passed: d.reconciles,
        },
      ],
      tables: [
        metric(
          ["Cash flow totals", "إجماليات التدفقات النقدية"],
          [
            [l("Opening cash", "النقدية أول الفترة"), d.opening_cash],
            [l("Operating", "التشغيلية"), d.operating],
            [l("Investing", "الاستثمارية"), d.investing],
            [l("Financing", "التمويلية"), d.financing],
            [l("Net change", "صافي التغير"), d.net_change],
            [l("Closing cash", "النقدية آخر الفترة"), d.closing_cash],
          ],
        ),
        {
          title: ["Cash flow detail", "تفاصيل التدفقات النقدية"],
          columns: [labels.section, labels.code, labels.name, labels.amount],
          rows: d.lines.map((x) => [x.section, x.code, localizedName(x, arabic), x.amount]),
          numeric: [3],
        },
      ],
    };
  }
  if (kind === "trial-balance") {
    const d = verifiedPeriod(trialBalanceSchema.parse(raw), from, to);
    const debit = decimalTextSum(d.lines.map((x) => x.debit)),
      credit = decimalTextSum(d.lines.map((x) => x.credit));
    const balanced = decimalTextEqual(d.total_debit, d.total_credit);
    if (
      !decimalTextEqual(debit, d.total_debit) ||
      !decimalTextEqual(credit, d.total_credit) ||
      balanced !== d.balanced ||
      d.lines.some((x) => !decimalTextEqual(decimalTextSubtract(x.debit, x.credit), x.balance))
    )
      throw new Error("Inconsistent trial balance");
    return {
      kind,
      from,
      to,
      checks: [
        {
          label: ["Trial balance debits equal credits", "تساوي إجمالي المدين والدائن"],
          passed: d.balanced,
        },
      ],
      tables: [
        metric(
          ["Trial balance totals", "إجماليات ميزان المراجعة"],
          [
            [l("Total debits", "إجمالي المدين"), d.total_debit],
            [l("Total credits", "إجمالي الدائن"), d.total_credit],
          ],
        ),
        {
          title: ["Trial balance detail", "تفاصيل ميزان المراجعة"],
          columns: [
            labels.code,
            labels.name,
            labels.category,
            labels.debit,
            labels.credit,
            ["Net debit (credit)", "صافي المدين (الدائن)"],
          ],
          rows: d.lines.map((x) => [
            x.code,
            localizedName(x, arabic),
            x.category ?? "",
            x.debit,
            x.credit,
            x.balance,
          ]),
          numeric: [3, 4, 5],
        },
      ],
    };
  }
  const d = verifiedPeriod(dimensionSchema.parse(raw), from, to);
  if (d.dimension !== dimension) throw new Error("Unexpected dimension");
  return {
    kind,
    from,
    to,
    checks: [],
    tables: [
      {
        title: dimLabels[d.dimension],
        columns: [
          ["Dimension identifier", "معرف البعد"],
          labels.debit,
          labels.credit,
          labels.balance,
        ],
        rows: d.rows.map((x) => [
          x.key ?? l("Unassigned", "غير مصنف"),
          x.debit,
          x.credit,
          x.balance,
        ]),
        numeric: [1, 2, 3],
      },
    ],
  };
}

function ReportTable({
  table,
  report,
  company,
  arabic,
}: {
  table: Table;
  report: Report;
  company: string;
  arabic: boolean;
}) {
  const l = (en: string, ar: string) => (arabic ? ar : en),
    idx = arabic ? 1 : 0;
  const [query, setQuery] = useState(""),
    [page, setPage] = useState(0);
  const filtered = table.rows.filter(
    (row) =>
      !query.trim() ||
      row.some((v) => v.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 50)),
    p = Math.min(page, pages - 1);
  const title = `${table.title[idx]} — ${report.from} — ${report.to}`;
  function exportRows() {
    const headers = [
      l("Company", "الشركة"),
      l("From", "من"),
      l("To", "إلى"),
      l("Report section", "قسم التقرير"),
      l("Status", "الحالة"),
      ...table.columns.map((c) => c[idx]),
    ];
    const rows = filtered.map((row) => [
      company,
      report.from,
      report.to,
      table.title[idx],
      l("Provisional", "أولي"),
      ...row,
    ]);
    return { headers, rows };
  }
  function downloadCsv() {
    const { headers, rows } = exportRows();
    const csv = reportCsv(
      headers,
      rows,
      table.numeric.map((n) => n + 5),
    );
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "nexus-" + report.kind + "-" + report.from + "-" + report.to + ".csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function downloadWord() {
    const { headers, rows } = exportRows();
    const html = reportDocumentHtml(title, headers, rows, arabic ? "rtl" : "ltr");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", html], { type: "application/msword;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `nexus-${report.kind}-${report.from}-${report.to}.doc`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function downloadWorkbook() {
    const { headers, rows } = exportRows();
    const bytes = reportWorkbookXlsx(
      title,
      headers,
      rows,
      table.numeric.map((n) => n + 5),
      arabic ? "rtl" : "ltr",
    );
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `nexus-${report.kind}-${report.from}-${report.to}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function printPdf() {
    const { headers, rows } = exportRows();
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.onload = () => printWindow.print();
    printWindow.document.open();
    printWindow.document.write(reportDocumentHtml(title, headers, rows, arabic ? "rtl" : "ltr"));
    printWindow.document.close();
  }
  return (
    <section className="grid gap-3 rounded-lg border bg-card p-3">
      <h3 className="font-semibold">{table.title[idx]}</h3>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          className="min-w-40 flex-1"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder={l("Search rows", "بحث في السطور")}
          aria-label={l("Search report rows", "البحث في سطور التقرير")}
        />
        <Button type="button" variant="outline" disabled={!filtered.length} onClick={downloadCsv}>
          {l("Excel-compatible CSV", "CSV متوافق مع Excel")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!filtered.length}
          onClick={downloadWorkbook}
        >
          {l("Excel workbook (.xlsx)", "مصنف Excel (.xlsx)")}
        </Button>
        <Button type="button" variant="outline" disabled={!filtered.length} onClick={downloadWord}>
          {l("Export Word document", "تصدير مستند Word")}
        </Button>
        <Button type="button" variant="outline" disabled={!filtered.length} onClick={printPdf}>
          {l("Print / save as PDF", "طباعة / حفظ PDF")}
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              {table.columns.map((c, i) => (
                <th key={i} scope="col" className="px-3 py-2 text-start">
                  {c[idx]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(p * 50, p * 50 + 50).map((row, i) => (
              <tr key={i} className="border-t">
                {row.map((v, j) => (
                  <td key={j} className="px-3 py-2 align-top">
                    {table.numeric.includes(j) ? (
                      <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
                        {displayDecimal(v, 0)}
                      </bdi>
                    ) : (
                      <bdi>{v}</bdi>
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td colSpan={table.columns.length} className="p-3 text-muted-foreground">
                  {l("No records returned for this section.", "لم ترجع سجلات لهذا القسم.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>
          {filtered.length} / {table.rows.length} {l("rows", "سطر")}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={p === 0}
          onClick={() => setPage(p - 1)}
        >
          {l("Previous", "السابق")}
        </Button>
        <span>
          {p + 1} / {pages}
        </span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={p + 1 >= pages}
          onClick={() => setPage(p + 1)}
        >
          {l("Next", "التالي")}
        </Button>
      </div>
    </section>
  );
}

export function FinancialReports({
  scope,
  token,
  arabic,
}: {
  scope: Scope & { company_name: string };
  token: string;
  arabic: boolean;
}) {
  const l = (en: string, ar: string) => (arabic ? ar : en),
    idx = arabic ? 1 : 0;
  const [kind, setKind] = useState<Kind>("statements"),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [dim, setDim] = useState<(typeof dimensions)[number]>("cost_center");
  const [state, setState] = useState<{
    key: string;
    report?: Report;
    error?: string;
    loading: boolean;
  } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const key = JSON.stringify([
    scope.tenant_id,
    scope.company_id,
    scope.branch_id,
    token,
    kind,
    from,
    to,
    dim,
    arabic,
  ]);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [key],
  );
  const current = state?.key === key ? state : null;
  const availableChoices = trialBalanceEnabled
    ? choices
    : choices.filter(([id]) => id !== "trial-balance");
  async function run(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setState({ key, loading: true });
    if (kind === "trial-balance" && !trialBalanceEnabled) {
      setState({ key, loading: false, error: "invalid" });
      return;
    }
    try {
      const dates = validateRange(from, to),
        rpc =
          kind === "statements"
            ? "bmk_financial_statements"
            : kind === "cash"
              ? "bmk_cash_flow_statement"
              : kind === "trial-balance"
                ? "bmk_trial_balance_report"
                : "bmk_balances_by_dimension";
      const raw = await callRpc(
        rpc,
        scopedArgs(rpc, scope, { ...dates, p_dim: dim }),
        token,
        ctrl.signal,
      );
      const report = financialReportModel(kind, raw, from, to, arabic, dim);
      if (!ctrl.signal.aborted) setState({ key, loading: false, report });
    } catch (err) {
      if (!ctrl.signal.aborted)
        setState({
          key,
          loading: false,
          error: err instanceof RpcError && err.denied ? "denied" : "invalid",
        });
    }
  }
  return (
    <section className="grid gap-4">
      <header className="rounded-lg border bg-card p-4">
        <h2 className="text-xl font-semibold">{l("Financial reports", "التقارير المالية")}</h2>
        <p className="text-sm text-muted-foreground">
          {scope.company_name} ·{" "}
          {l("Company-wide, not branch-specific", "على مستوى الشركة وليس الفرع")}
        </p>
      </header>
      <div role="note" className="rounded-lg border p-3 text-sm">
        {l(
          trialBalanceEnabled
            ? "Provisional operational reports. Trial balance uses the posted-only, in-range report RPC and verifies its totals. Ledger, closing, FX and statutory classification still require verification. Do not use these reports for statutory filing."
            : "Provisional operational reports. Trial balance stays unavailable until deployment confirms the posted-only migration is applied. Ledger, closing, FX and statutory classification still require verification. Do not use these reports for statutory filing.",
          trialBalanceEnabled
            ? "تقارير تشغيلية أولية. يستخدم ميزان المراجعة دالة تقارير تقصر النتائج على القيود المرحلة ضمن الفترة وتتحقق الواجهة من الإجماليات. لا تزال الدفاتر والإقفال والعملات والتصنيفات النظامية بحاجة إلى التحقق؛ لا تستخدم هذه التقارير للإيداعات النظامية."
            : "تقارير تشغيلية أولية. يظل ميزان المراجعة غير متاح إلى أن يؤكد إعداد النشر تطبيق الترحيل الذي يقصر النتائج على القيود المرحلة ضمن الفترة. لا تزال الدفاتر والإقفال والعملات والتصنيفات النظامية بحاجة إلى التحقق؛ لا تستخدم هذه التقارير للإيداعات النظامية.",
        )}
      </div>
      <form
        onSubmit={(e) => void run(e)}
        className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2"
      >
        <label className="grid gap-1 text-sm">
          {l("Report", "التقرير")}
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind)}
            className="rounded-md border bg-background p-2"
          >
            {availableChoices.map(([id, en, ar]) => (
              <option key={id} value={id}>
                {l(en, ar)}
              </option>
            ))}
          </select>
        </label>
        {kind === "dimensions" && (
          <label className="grid gap-1 text-sm">
            {l("Dimension", "البعد")}
            <select
              value={dim}
              onChange={(e) => setDim(e.target.value as typeof dim)}
              className="rounded-md border bg-background p-2"
            >
              {dimensions.map((d) => (
                <option key={d} value={d}>
                  {dimLabels[d][idx]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm">
          {l("From", "من")}
          <Input
            type="date"
            required
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            dir="ltr"
          />
        </label>
        <label className="grid gap-1 text-sm">
          {l("To", "إلى")}
          <Input
            type="date"
            required
            value={to}
            onChange={(e) => setTo(e.target.value)}
            dir="ltr"
            min={from || undefined}
          />
        </label>
        <Button disabled={current?.loading || !from || !to} className="w-fit">
          {current?.loading ? l("Loading…", "جارٍ التحميل…") : l("Run report", "تشغيل التقرير")}
        </Button>
      </form>
      {current?.error && (
        <p role="alert" className="rounded-md border p-3 text-sm">
          {current.error === "denied"
            ? l("Report permission denied.", "لا تتوفر صلاحية التقرير.")
            : l(
                "Invalid period or report response. No results displayed.",
                "الفترة أو استجابة التقرير غير صالحة. لم تُعرض نتائج.",
              )}
        </p>
      )}
      {current?.report && (
        <>
          <div className="rounded-md border p-3 text-sm">
            <bdi dir="ltr">
              {current.report.from} — {current.report.to}
            </bdi>
            {current.report.checks.map((c) => (
              <p key={c.label[0]} role={c.passed ? "status" : "alert"}>
                {c.label[idx]}:{" "}
                {c.passed
                  ? l("Passed", "ناجح")
                  : l("Failed — review required", "فشل — يلزم المراجعة")}
              </p>
            ))}
          </div>
          {current.report.tables.map((table, i) => (
            <ReportTable
              key={key + i}
              table={table}
              report={current.report!}
              company={scope.company_name}
              arabic={arabic}
            />
          ))}
        </>
      )}
    </section>
  );
}
