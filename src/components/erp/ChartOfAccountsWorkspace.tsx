import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { reportWorkbookXlsx } from "@/lib/bmk/reportExport";
import { UecoaManagement, type ManagementRequest } from "./UecoaManagement";
import { UecoaPreview } from "./UecoaPreview";
import {
  planChartCsvImport,
  CHART_CSV_TEMPLATE,
  type PlannedChartImportRow,
} from "@/lib/bmk/chartImport";
import { callRpc, RpcError } from "@/lib/bmk/rpc";
import { z } from "zod";
import { localizedName } from "@/lib/bmk/localizedName";

const accountShape = z.object({
  id: z.uuid(),
  parent_id: z.uuid().nullable(),
  code: z.string(),
  name: z.string(),
  name_ar: z.string().nullable().optional(),
  name_en: z.string().nullable().optional(),
  active: z.boolean(),
  depth: z.number().int().positive(),
  category: z.string().nullable(),
  normal_side: z.string().nullable(),
  has_children: z.boolean(),
  postable: z.boolean(),
});
const chartShape = z.object({
  accounts: z.array(accountShape),
  management_enabled: z.boolean().optional(),
});
type Account = z.infer<typeof accountShape>;

function csvCell(value: string) {
  const safe = /^\s*[=+@\t\r-]/.test(value) ? "'" + value : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function download(name: string, contents: string) {
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", contents], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function importError(error: unknown, label: (en: string, ar: string) => string) {
  const value = error instanceof Error ? error.message : "";
  const row = value.split(":")[1];
  const line = row ? ` (${label("row", "السطر")} ${row})` : "";
  const messages: Record<string, [string, string]> = {
    csv_empty: ["The CSV has no account rows.", "ملف CSV لا يحتوي على صفوف حسابات."],
    csv_headers: [
      "Required columns: code, name, parent_code, category, active.",
      "الأعمدة المطلوبة: code, name, parent_code, category, active.",
    ],
    csv_limit: [
      "Import is limited to 100 accounts per batch.",
      "الاستيراد محدود بـ ١٠٠ حساب في الدفعة.",
    ],
    csv_quote: ["The CSV contains an unclosed quote.", "يوجد اقتباس غير مغلق في ملف CSV."],
    csv_active: [
      "Active must be true, false, 1, 0, yes or no.",
      "يجب أن تكون قيمة Active هي true أو false أو 1 أو 0 أو yes أو no.",
    ],
  };
  const kind = value.split(":")[0]!;
  if (messages[kind]) return label(...messages[kind]!) + line;
  const key =
    kind === "csv_code"
      ? "code"
      : kind === "csv_name"
        ? "name"
        : kind === "csv_duplicate"
          ? "duplicate"
          : kind === "csv_category"
            ? "category"
            : kind === "csv_parent"
              ? "parent"
              : kind === "csv_parent_category"
                ? "parentCategory"
                : kind === "csv_cycle"
                  ? "cycle"
                  : "invalid";
  const text: Record<string, [string, string]> = {
    code: ["Account code is invalid.", "رمز الحساب غير صالح."],
    name: [
      "Account name is required and must be at most 160 characters.",
      "اسم الحساب مطلوب وبحد أقصى ١٦٠ حرفًا.",
    ],
    duplicate: [
      "An account code is duplicated or already exists in this company.",
      "رمز الحساب مكرر أو موجود مسبقًا في هذه الشركة.",
    ],
    category: [
      "Account category must be ASSET, LIABILITY, EQUITY, REVENUE or EXPENSE.",
      "تصنيف الحساب يجب أن يكون ASSET أو LIABILITY أو EQUITY أو REVENUE أو EXPENSE.",
    ],
    parent: [
      "A parent code is missing from this company and the import file.",
      "رمز الحساب الأب غير موجود في الشركة أو ملف الاستيراد.",
    ],
    parentCategory: [
      "Child and parent accounts must use the same category.",
      "يجب أن يتطابق تصنيف الحساب الابن مع الحساب الأب.",
    ],
    cycle: [
      "The imported hierarchy contains a parent cycle.",
      "يحتوي التسلسل المستورد على دورة في الحسابات الأب/الابن.",
    ],
    invalid: ["The CSV contains invalid account data.", "يحتوي ملف CSV على بيانات حساب غير صالحة."],
  };
  return label(...text[key]!) + line;
}

export function ChartOfAccountsWorkspace(props: {
  tenantId: string;
  companyId: string;
  token: string;
  arabic: boolean;
}) {
  return (
    <ScopedChartWorkspace
      key={JSON.stringify([props.tenantId, props.companyId, props.token])}
      {...props}
    />
  );
}

function ScopedChartWorkspace({
  tenantId,
  companyId,
  token,
  arabic,
}: {
  tenantId: string;
  companyId: string;
  token: string;
  arabic: boolean;
}) {
  const [accountState, setAccountState] = useState<{
    scopeKey: string;
    accounts: Account[];
    managementEnabled: boolean;
  } | null>(null);
  const scopeKey = JSON.stringify([tenantId, companyId, token]);
  const accounts = accountState?.scopeKey === scopeKey ? accountState.accounts : null;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlannedChartImportRow[] | null>(null);
  const label = (en: string, ar: string) => (arabic ? ar : en);

  async function load(signal?: AbortSignal) {
    setLoadError(null);
    try {
      const raw = await callRpc<unknown>(
        "bmk_chart_workspace",
        { t: tenantId, c: companyId },
        token,
        signal,
      );
      const parsed = chartShape.safeParse(raw);
      if (!parsed.success) throw new Error("The chart response is incomplete.");
      if (!signal?.aborted)
        setAccountState({
          scopeKey,
          accounts: parsed.data.accounts,
          managementEnabled: parsed.data.management_enabled === true,
        });
    } catch (error) {
      if (signal?.aborted) return;
      setAccountState(null);
      const denied = error instanceof RpcError && error.denied;
      setLoadError(
        denied
          ? label(
              "Ledger-read permission is required for this company.",
              "تلزم صلاحية قراءة دفتر الأستاذ لهذه الشركة.",
            )
          : label("Could not load the account chart.", "تعذر تحميل دليل الحسابات."),
      );
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setAccountState(null);
    setPlan(null);
    void load(controller.signal);
    return () => controller.abort();
    // Load only for this authenticated company scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, companyId, token]);

  const managementEnabled = accountState?.scopeKey === scopeKey && accountState.managementEnabled;
  async function executeManagement(request: ManagementRequest) {
    if (!managementEnabled || !["create", "rename"].includes(request.operation))
      throw new Error("Management operation unavailable");
    const result = await callRpc<unknown>(
      "bmk_uecoa_manage",
      { t: tenantId, c: companyId, operation: request.operation, payload: request.payload },
      token,
    );
    await load();
    return result;
  }

  async function inspectFile(file: File | undefined) {
    setPlan(null);
    setMessage(null);
    if (!file || !accounts) return;
    try {
      setPlan(
        planChartCsvImport(
          await file.text(),
          accounts.map(({ code, category, depth }) => ({ code, category, depth })),
        ),
      );
    } catch (error) {
      setMessage(importError(error, label));
    }
  }

  function exportChart() {
    if (!accounts) return;
    const rows = ["code,name,parent_code,category,active,depth,postable"];
    const byId = new Map(accounts.map((account) => [account.id, account]));
    for (const account of accounts) {
      const parent = account.parent_id ? byId.get(account.parent_id) : undefined;
      rows.push(
        [
          account.code,
          localizedName(account, arabic),
          parent?.code ?? "",
          account.category ?? "",
          String(account.active),
          String(account.depth),
          String(account.postable),
        ]
          .map(csvCell)
          .join(","),
      );
    }
    download(`chart-of-accounts-${companyId}.csv`, rows.join("\r\n") + "\r\n");
  }

  function exportChartWorkbook() {
    if (!accounts) return;
    const headers = ["code", "name", "parent_code", "category", "active", "depth", "postable"];
    const byId = new Map(accounts.map((account) => [account.id, account]));
    const rows = accounts.map((account) => {
      const parent = account.parent_id ? byId.get(account.parent_id) : undefined;
      return [
        account.code,
        localizedName(account, arabic),
        parent?.code ?? "",
        account.category ?? "",
        String(account.active),
        String(account.depth),
        String(account.postable),
      ];
    });
    const bytes = reportWorkbookXlsx(
      label("Chart of accounts", "دليل الحسابات"),
      headers,
      rows,
      [5],
      arabic ? "rtl" : "ltr",
    );
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `chart-of-accounts-${companyId}.xlsx`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      className="grid gap-4 rounded-xl border bg-card p-4"
      aria-labelledby={`chart-${companyId}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 id={`chart-${companyId}`} className="font-semibold">
            {label("Company chart of accounts", "دليل حسابات الشركة")}
          </h4>
          <p className="text-xs text-muted-foreground">
            {label("Company scope", "نطاق الشركة")}:{" "}
            <bdi dir="ltr" className="font-mono">
              {companyId}
            </bdi>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => download("chart-of-accounts-template.csv", CHART_CSV_TEMPLATE)}
          >
            {label("Download Excel-compatible template", "تنزيل قالب متوافق مع Excel")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={exportChart}
            disabled={!accounts}
          >
            {label("Export chart CSV", "تصدير الدليل CSV")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={exportChartWorkbook}
            disabled={!accounts}
          >
            {label("Export chart workbook", "تصدير دليل الحسابات Excel")}
          </Button>
        </div>
      </header>
      <p className="text-sm text-muted-foreground">
        {label(
          managementEnabled
            ? "Account creation and renaming are available to authorized users; imports remain preview-only."
            : "Company chart and reference previews are read-only until the new management API is approved.",
          managementEnabled
            ? "إنشاء الحسابات وتعديل أسمائها متاحان للمخولين؛ الاستيراد للمعاينة فقط."
            : "دليل الشركة والمعاينات المرجعية للقراءة فقط حتى اعتماد واجهة الإدارة الجديدة.",
        )}
      </p>
      {loadError ? (
        <div role="alert" className="grid gap-2">
          <p>{loadError}</p>
          <Button type="button" variant="outline" className="w-fit" onClick={() => void load()}>
            {label("Retry", "إعادة المحاولة")}
          </Button>
        </div>
      ) : !accounts ? (
        <p role="status" aria-busy="true">
          {label("Loading account chart…", "جارٍ تحميل دليل الحسابات…")}
        </p>
      ) : (
        <>
          <p className="rounded border p-3 text-sm" role="status">
            {label(
              "Account creation requires the approved server-side numbering engine. Manual code entry is disabled.",
              "يتطلب إنشاء الحساب اعتماد محرك الترقيم على الخادم. إدخال الكود يدوياً متوقف.",
            )}
          </p>
          <UecoaManagement
            key={`${tenantId}:${companyId}`}
            accounts={accounts.map((account) => ({
              ...account,
              name: localizedName(account, arabic),
            }))}
            arabic={arabic}
            {...(managementEnabled ? { execute: executeManagement } : {})}
            leafCreationOnly
            limitedOperations
          />
          <UecoaPreview
            key={`${tenantId}:${companyId}`}
            arabic={arabic}
            existingCodes={accounts.map((a) => a.code)}
            busy={false}
          />
          <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="grid gap-1 text-sm">
              {label(
                "Preview a CSV template (up to 100 accounts)",
                "معاينة قالب CSV (حتى ١٠٠ حساب)",
              )}
              <Input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => void inspectFile(event.currentTarget.files?.[0])}
              />
            </label>
          </div>
          {plan && (
            <div className="max-h-48 overflow-auto rounded border p-2 text-xs">
              <p>
                {label(
                  "Read-only preview · no accounts are saved",
                  "معاينة للقراءة فقط · لا يتم حفظ الحسابات",
                )}
              </p>
              {plan.map((row) => (
                <p key={row.line} dir="ltr">
                  {row.code} · {row.parentCode || "—"} · {row.category} · {row.name}
                </p>
              ))}
            </div>
          )}
          {message && (
            <p role="status" className="break-words rounded border p-2 text-sm">
              {message}
            </p>
          )}
          <div className="overflow-x-auto rounded border">
            <table className="min-w-[42rem] w-full text-sm">
              <thead>
                <tr>
                  <th className="p-2 text-start">{label("Account", "الحساب")}</th>
                  <th className="p-2 text-start">{label("Category", "التصنيف")}</th>
                  <th className="p-2 text-start">{label("Normal side", "الطبيعة")}</th>
                  <th className="p-2 text-start">{label("Posting", "الترحيل")}</th>
                  <th className="p-2 text-start">{label("Status", "الحالة")}</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.id} className="border-t">
                    <td className="p-2">
                      <div
                        style={{
                          paddingInlineStart: `${Math.max(0, account.depth - 1) * 1.25}rem`,
                        }}
                      >
                        <bdi dir="ltr" className="font-mono">
                          {account.code}
                        </bdi>{" "}
                        — {localizedName(account, arabic)}
                      </div>
                    </td>
                    <td className="p-2">{account.category ?? "—"}</td>
                    <td className="p-2">{account.normal_side ?? "—"}</td>
                    <td className="p-2">
                      {account.has_children
                        ? label("Header · blocked", "رئيسي · محظور")
                        : account.postable
                          ? label("Postable leaf", "فرعي قابل للترحيل")
                          : label("Not postable", "غير قابل للترحيل")}
                    </td>
                    <td className="p-2">
                      {account.active ? label("Active", "نشط") : label("Inactive", "غير نشط")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
