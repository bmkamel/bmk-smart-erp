import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { recurringTemplatesTable } from "@/lib/bmk/coreAccountingReports";
import { reportCsv } from "@/lib/bmk/financialWorkspace";
import { reportDocumentHtml, reportWorkbookXlsx } from "@/lib/bmk/reportExport";
import {
  recurringTemplateArgs,
  type RecurringFrequency,
  type RecurringLineInput,
} from "@/lib/bmk/recurringJournal";
import { callRpc, type Scope } from "@/lib/bmk/rpc";
import { localizedName } from "@/lib/bmk/localizedName";
import { t, type Key, type Lang } from "@/lib/i18n";

const workspaceShape = z.object({
  recurring: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      frequency: z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]),
      next_run: z.string().nullable(),
      active: z.boolean(),
      lines: z.number().int().nonnegative(),
      runs: z.number().int().nonnegative(),
    }),
  ),
  accounts: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      name_ar: z.string().nullable().optional(),
      name_en: z.string().nullable().optional(),
    }),
  ),
});

const emptyLine = (): RecurringLineInput => ({ account_id: "", debit: "", credit: "" });
const validationMessages: Partial<Record<string, Key>> = {
  "Code and name are required": "recurringCodeAndNameRequired",
  "Invalid frequency": "recurringInvalidFrequency",
  "Invalid next-run date": "recurringInvalidNextRun",
  "Choose an available leaf account": "recurringChooseLeafAccount",
  "Each line needs either a debit or a credit": "recurringLineSideRequired",
  "At least two journal lines are required": "recurringMinimumLines",
  "Template debits and credits must balance": "recurringTemplateUnbalanced",
};

export function RecurringJournalWorkspace({
  scope,
  token,
  arabic,
  enabled,
}: {
  scope: Scope;
  token: string;
  arabic: boolean;
  enabled: boolean;
}) {
  const lang: Lang = arabic ? "ar" : "en";
  const label = useCallback((key: Key) => t(key, lang), [lang]);
  const errorMessage = useCallback(
    (cause: unknown) => {
      if (!(cause instanceof Error)) return label("requestFailed");
      const key = validationMessages[cause.message];
      return key ? label(key) : cause.message;
    },
    [label],
  );
  const scopeKey = JSON.stringify([
    scope.tenant_id,
    scope.company_id,
    scope.branch_id,
    token,
    enabled,
  ]);
  const [workspace, setWorkspace] = useState<z.infer<typeof workspaceShape> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [frequency, setFrequency] = useState<RecurringFrequency>("MONTHLY");
  const [nextRun, setNextRun] = useState(() => new Date().toISOString().slice(0, 10));
  const [lines, setLines] = useState<RecurringLineInput[]>([emptyLine(), emptyLine()]);

  useEffect(() => {
    setWorkspace(null);
    setError(null);
    setMessage(null);
    if (!enabled) return;

    const controller = new AbortController();
    callRpc<unknown>(
      "bmk_recurring_workspace",
      { t: scope.tenant_id, c: scope.company_id },
      token,
      controller.signal,
    )
      .then((rawWorkspace) => {
        if (controller.signal.aborted) return;
        const nextWorkspace = workspaceShape.parse(rawWorkspace);
        setWorkspace(nextWorkspace);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(cause));
      });
    return () => controller.abort();
    // Scope identity is represented by scopeKey; the route remounts on a scope change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, reload, enabled, errorMessage]);

  const accountIds = useMemo(
    () => new Set((workspace?.accounts ?? []).map((account) => account.id)),
    [workspace],
  );

  async function saveTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || !workspace || busy) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const args = recurringTemplateArgs({
        code,
        name,
        description,
        frequency,
        nextRun,
        lines,
        accountIds,
      });
      await callRpc(
        "bmk_save_recurring",
        {
          t: scope.tenant_id,
          c: scope.company_id,
          p_id: null,
          ...args,
        },
        token,
      );
      setCode("");
      setName("");
      setDescription("");
      setLines([emptyLine(), emptyLine()]);
      setMessage(label("recurringTemplateSaved"));
      setReload((value) => value + 1);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  if (!enabled)
    return (
      <section
        className="grid gap-3 rounded-xl border bg-card p-4"
        aria-labelledby="recurring-title"
      >
        <h2 id="recurring-title" className="text-xl font-semibold">
          {label("recurringTitle")}
        </h2>
        <p role="note" className="text-sm text-muted-foreground">
          {label("recurringMigrationRequired")}
        </p>
      </section>
    );

  if (error && !workspace)
    return (
      <div role="alert" className="grid gap-3 rounded-xl border p-4 text-sm text-destructive">
        <p>{error}</p>
        <Button
          type="button"
          variant="outline"
          className="w-fit"
          onClick={() => setReload((value) => value + 1)}
        >
          {label("retry")}
        </Button>
      </div>
    );

  if (!workspace)
    return (
      <p aria-busy="true" className="text-sm text-muted-foreground">
        {label("recurringLoading")}
      </p>
    );

  const recurringTemplates = workspace.recurring;
  function templatesTable() {
    if (recurringTemplates.length === 0) return null;
    return recurringTemplatesTable(recurringTemplates, lang);
  }

  function downloadTemplatesCsv() {
    const table = templatesTable();
    if (!table) return;
    const csv = reportCsv(table.headers, table.rows, table.numericColumns);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `recurring-templates-${scope.company_id}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function downloadTemplatesWorkbook() {
    const table = templatesTable();
    if (!table) return;
    const bytes = reportWorkbookXlsx(
      label("recurringTitle"),
      table.headers,
      table.rows,
      table.numericColumns,
      arabic ? "rtl" : "ltr",
    );
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `recurring-templates-${scope.company_id}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function printTemplates() {
    const table = templatesTable();
    if (!table) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.onload = () => printWindow.print();
    printWindow.document.open();
    printWindow.document.write(
      reportDocumentHtml(
        label("recurringTitle"),
        table.headers,
        table.rows,
        arabic ? "rtl" : "ltr",
      ),
    );
    printWindow.document.close();
  }

  return (
    <section className="grid gap-4" aria-labelledby="recurring-title">
      <header className="grid gap-1">
        <h2 id="recurring-title" className="text-xl font-semibold">
          {label("recurringTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{label("recurringIntro")}</p>
      </header>

      <div className="grid gap-2 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{label("recurringExisting")}</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={workspace.recurring.length === 0}
              onClick={downloadTemplatesCsv}
            >
              <Download className="me-2 size-4" aria-hidden="true" />
              {label("recurringExportCsv")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={workspace.recurring.length === 0}
              onClick={downloadTemplatesWorkbook}
            >
              <Download className="me-2 size-4" aria-hidden="true" />
              {label("recurringExportXlsx")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={workspace.recurring.length === 0}
              onClick={printTemplates}
            >
              {label("recurringPrint")}
            </Button>
          </div>
        </div>
        {workspace.recurring.length ? (
          <ul className="grid gap-2">
            {workspace.recurring.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
              >
                <span className="min-w-0">
                  <strong>{item.code}</strong> — {item.name}
                </span>
                <span className="text-muted-foreground">
                  {item.frequency} · {item.lines} {label("recurringLineCount")} · {item.runs}{" "}
                  {label("recurringRunCount")}
                </span>
                <span className={item.active ? "text-foreground" : "text-muted-foreground"}>
                  {item.active ? label("recurringActive") : label("recurringInactive")}
                </span>
                <span className="text-muted-foreground">
                  {label("recurringNextRun")}: {item.next_run ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{label("recurringEmpty")}</p>
        )}
      </div>

      <form onSubmit={saveTemplate} className="grid gap-3 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">{label("recurringCreate")}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            {label("code")}
            <Input
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
              maxLength={80}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("name")}
            <Input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={160}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("description")}
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("recurringFrequency")}
            <select
              className="rounded-md border bg-background p-2"
              value={frequency}
              onChange={(event) => setFrequency(event.target.value as RecurringFrequency)}
            >
              <option value="MONTHLY">{label("recurringMonthly")}</option>
              <option value="QUARTERLY">{label("recurringQuarterly")}</option>
              <option value="YEARLY">{label("recurringYearly")}</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {label("recurringNextRunDate")}
            <Input
              type="date"
              required
              value={nextRun}
              onChange={(event) => setNextRun(event.target.value)}
            />
          </label>
        </div>

        <fieldset disabled={busy} className="grid gap-2">
          <legend className="text-sm font-medium">{label("journalLines")}</legend>
          {lines.map((line, index) => (
            <div
              key={index}
              className="grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]"
            >
              <label className="grid gap-1 text-sm">
                {label("leafAccount")}
                <select
                  required={Boolean(line.debit || line.credit)}
                  className="min-w-0 rounded-md border bg-background p-2"
                  value={line.account_id}
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item, row) =>
                        row === index ? { ...item, account_id: event.target.value } : item,
                      ),
                    )
                  }
                >
                  <option value="">{label("chooseAccount")}</option>
                  {workspace.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.code} — {localizedName(account, arabic)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                {label("debit")}
                <Input
                  inputMode="decimal"
                  value={line.debit}
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item, row) =>
                        row === index ? { ...item, debit: event.target.value } : item,
                      ),
                    )
                  }
                />
              </label>
              <label className="grid gap-1 text-sm">
                {label("credit")}
                <Input
                  inputMode="decimal"
                  value={line.credit}
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item, row) =>
                        row === index ? { ...item, credit: event.target.value } : item,
                      ),
                    )
                  }
                />
              </label>
              {lines.length > 2 && (
                <Button
                  type="button"
                  variant="outline"
                  className="self-end"
                  aria-label={label("removeLine")}
                  onClick={() => setLines((current) => current.filter((_, row) => row !== index))}
                >
                  {label("removeLine")}
                </Button>
              )}
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            onClick={() => setLines((current) => [...current, emptyLine()])}
          >
            {label("addLine")}
          </Button>
        </fieldset>
        <Button type="submit" disabled={busy || workspace.accounts.length === 0} className="w-fit">
          {busy ? label("pleaseWait") : label("recurringSave")}
        </Button>
      </form>

      <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground" role="note">
        {label("recurringPostingDisabled")}
      </div>

      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
