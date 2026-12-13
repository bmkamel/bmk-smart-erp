import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  planChartCsvImport,
  CHART_CSV_TEMPLATE,
  type PlannedChartImportRow,
} from "@/lib/bmk/chartImport";
import { callRpc, RpcError } from "@/lib/bmk/rpc";
import { reportWorkbookXlsx } from "@/lib/bmk/reportExport";
import { z } from "zod";

const accountShape = z.object({
  id: z.uuid(),
  parent_id: z.uuid().nullable(),
  code: z.string(),
  name: z.string(),
  active: z.boolean(),
  depth: z.number().int().positive(),
  category: z.string().nullable(),
  normal_side: z.string().nullable(),
  has_children: z.boolean(),
  postable: z.boolean(),
});
const chartShape = z.object({ accounts: z.array(accountShape) });
type Account = z.infer<typeof accountShape>;
const categories = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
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

export function ChartOfAccountsWorkspace({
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
  } | null>(null);
  const scopeKey = JSON.stringify([tenantId, companyId, token]);
  const accounts = accountState?.scopeKey === scopeKey ? accountState.accounts : null;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    code: "",
    name: "",
    parentId: "",
    category: "ASSET",
    active: true,
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [plan, setPlan] = useState<PlannedChartImportRow[] | null>(null);
  const [importing, setImporting] = useState(0);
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
      if (signal?.aborted) return;
      const parsed = chartShape.safeParse(raw);
      if (!parsed.success) throw new Error("The chart response is incomplete.");
      setAccountState({ scopeKey, accounts: parsed.data.accounts });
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
    void load(controller.signal);
    return () => controller.abort();
    // Load only for this authenticated company scope.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, companyId, token]);

  async function addAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accounts || busy) return;
    const code = draft.code.trim();
    const name = draft.name.trim();
    const parent = accounts.find((account) => account.id === draft.parentId);
    if (
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(code) ||
      !name ||
      name.length > 160 ||
      accounts.some((account) => account.code.toLowerCase() === code.toLowerCase()) ||
      (parent && parent.category !== draft.category)
    ) {
      setMessage(
        label(
          "Check the code, name, duplicate status and parent category.",
          "تحقق من الرمز والاسم وعدم التكرار وتوافق تصنيف الحساب الأب.",
        ),
      );
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await callRpc(
        "bmk_save_account",
        {
          t: tenantId,
          c: companyId,
          p_id: null,
          p_code: code,
          p_name: name,
          p_parent_id: parent?.id ?? null,
          p_category: draft.category,
          p_active: draft.active,
        },
        token,
      );
      setDraft({ ...draft, code: "", name: "" });
      setMessage(
        label(
          "Account saved. The server controls parent posting status.",
          "حُفظ الحساب. يتحكم الخادم في منع الترحيل على الحساب الأب.",
        ),
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof RpcError && error.denied
          ? label(
              "You need ledger access to change this chart.",
              "تلزم صلاحية دفتر الأستاذ لتعديل الدليل.",
            )
          : label(
              "The server rejected the account. Existing postings may prevent changing this hierarchy.",
              "رفض الخادم الحساب. قد تمنع الحركات الحالية تغيير هذا التسلسل.",
            ),
      );
    } finally {
      setBusy(false);
    }
  }

  async function inspectFile(file: File | undefined) {
    setPlan(null);
    setMessage(null);
    if (!file || !accounts) return;
    try {
      setPlan(
        planChartCsvImport(
          await file.text(),
          accounts.map(({ code, category }) => ({ code, category })),
        ),
      );
    } catch (error) {
      setMessage(importError(error, label));
    }
  }

  async function importAccounts() {
    if (!plan || !accounts || busy) return;
    setBusy(true);
    setMessage(null);
    setImporting(0);
    const ids = new Map(accounts.map((account) => [account.code.toLowerCase(), account.id]));
    const categoryByCode = new Map(
      accounts.map((account) => [account.code.toLowerCase(), account.category]),
    );
    let completed = 0;
    try {
      for (let index = 0; index < plan.length; index += 1) {
        const row = plan[index]!;
        const parentCode = row.parentCode.toLowerCase();
        const parentId = parentCode ? ids.get(parentCode) : null;
        const parentCategory = parentCode ? categoryByCode.get(parentCode) : row.category;
        if (row.parentCode && !parentId) throw new Error(`csv_parent:${row.line}`);
        if (parentCategory !== row.category) throw new Error(`csv_parent_category:${row.line}`);
        const id = await callRpc<string>(
          "bmk_save_account",
          {
            t: tenantId,
            c: companyId,
            p_id: null,
            p_code: row.code,
            p_name: row.name,
            p_parent_id: parentId,
            p_category: row.category,
            p_active: row.active,
          },
          token,
        );
        ids.set(row.code.toLowerCase(), id);
        categoryByCode.set(row.code.toLowerCase(), row.category);
        completed += 1;
        setImporting(completed);
      }
      setMessage(label(`Imported ${plan.length} accounts.`, `تم استيراد ${plan.length} حسابًا.`));
    } catch (error) {
      setMessage(
        label(
          `Import stopped after ${completed} accounts. Earlier rows may already be saved; review the chart before retrying. ${importError(error, label)}`,
          `توقف الاستيراد بعد ${completed} حساب. ربما حُفظت الصفوف السابقة؛ راجع الدليل قبل إعادة المحاولة. ${importError(error, label)}`,
        ),
      );
    } finally {
      setPlan(null);
      await load();
      setBusy(false);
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
          account.name,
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
        account.name,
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
          "Add any hierarchy depth. Saving a child account makes its parent non-postable on the server. The server rejects adding children to parents that already have postings. This chart is company-specific; a shared group chart and control-account restrictions need server support.",
          "أضف مستويات متداخلة حسب الحاجة. يحوّل حفظ الحساب الابن الحساب الأب إلى غير قابل للترحيل على الخادم، ويرفض الخادم إضافة أبناء إلى حساب عليه حركات. هذا الدليل خاص بالشركة؛ يتطلب توحيد دليل المجموعة وقيود حسابات الرقابة دعمًا على الخادم.",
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
          <form
            onSubmit={(event) => void addAccount(event)}
            className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <label className="grid gap-1 text-sm">
              {label("Account code", "رمز الحساب")}
              <Input
                required
                maxLength={32}
                value={draft.code}
                onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                dir="ltr"
              />
            </label>
            <label className="grid gap-1 text-sm">
              {label("Account name", "اسم الحساب")}
              <Input
                required
                maxLength={160}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              {label("Parent account", "الحساب الأب")}
              <select
                className="rounded-md border bg-card p-2"
                value={draft.parentId}
                onChange={(event) => {
                  const parent = accounts.find((account) => account.id === event.target.value);
                  setDraft({
                    ...draft,
                    parentId: event.target.value,
                    category: parent?.category ?? draft.category,
                  });
                }}
              >
                <option value="">{label("Top-level account", "حساب رئيسي")}</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {" ".repeat(Math.max(0, account.depth - 1) * 2)}
                    {account.code} — {account.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              {label("Account category", "تصنيف الحساب")}
              <select
                className="rounded-md border bg-card p-2"
                value={draft.category}
                onChange={(event) => setDraft({ ...draft, category: event.target.value })}
              >
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(event) => setDraft({ ...draft, active: event.target.checked })}
              />
              {label("Active", "نشط")}
            </label>
            <Button disabled={busy} className="sm:col-span-2 lg:col-span-4 lg:w-fit">
              {busy ? label("Saving…", "جارٍ الحفظ…") : label("Add account", "إضافة الحساب")}
            </Button>
          </form>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="grid gap-1 text-sm">
              {label(
                "Import a filled CSV template (up to 100 accounts)",
                "استيراد قالب CSV بعد تعبئته (حتى ١٠٠ حساب)",
              )}
              <Input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => void inspectFile(event.currentTarget.files?.[0])}
              />
            </label>
            {plan && (
              <Button type="button" disabled={busy} onClick={() => void importAccounts()}>
                {label(`Import ${plan.length} accounts`, `استيراد ${plan.length} حسابًا`)}
              </Button>
            )}
          </div>
          {plan && (
            <div className="max-h-48 overflow-auto rounded border p-2 text-xs">
              <p>
                {label(
                  "Preview · parent accounts are imported before children",
                  "معاينة · تُستورد الحسابات الأب قبل الأبناء",
                )}
              </p>
              {plan.map((row) => (
                <p key={row.line} dir="ltr">
                  {row.code} · {row.parentCode || "—"} · {row.category} · {row.name}
                </p>
              ))}
            </div>
          )}
          {busy && importing > 0 && (
            <p role="status">
              {label(
                `Saving accounts ${importing} of ${plan?.length ?? 0}…`,
                `حفظ الحساب ${importing} من ${plan?.length ?? 0}…`,
              )}
            </p>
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
                        — {account.name}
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
