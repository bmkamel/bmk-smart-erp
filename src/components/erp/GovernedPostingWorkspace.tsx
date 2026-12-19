import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { governedPostingRegisterTable } from "@/lib/bmk/coreAccountingReports";
import { reportCsv } from "@/lib/bmk/financialWorkspace";
import { reportDocumentHtml, reportWorkbookXlsx } from "@/lib/bmk/reportExport";
import { callRpc, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import { t, type Key, type Lang } from "@/lib/i18n";
import {
  governedPostingArgs,
  validateGovernedLines,
  type GovernedPostingKind,
} from "@/lib/bmk/governedPosting";

const schema = z.object({
  posting_policy: z
    .enum(["direct", "maker_checker_poster"])
    .optional()
    .default("maker_checker_poster"),
  permissions: z.object({ request: z.boolean(), check: z.boolean(), post: z.boolean() }),
  periods: z.array(
    z.object({ id: z.uuid(), code: z.string(), starts_on: z.string(), ends_on: z.string() }),
  ),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  recurring_templates: z
    .array(
      z.object({
        id: z.uuid(),
        code: z.string(),
        name: z.string(),
        frequency: z.string(),
        next_run: z.string().nullable(),
      }),
    )
    .optional()
    .default([]),
  requests: z.array(
    z.object({
      id: z.uuid(),
      kind: z.string(),
      period_id: z.uuid(),
      posting_date: z.string(),
      description: z.string(),
      lines: z.array(z.object({ account_id: z.uuid(), debit: z.number(), credit: z.number() })),
      status: z.enum(["SUBMITTED", "APPROVED", "REJECTED", "POSTED", "CANCELLED"]),
      requested_at: z.string(),
      journal_id: z.uuid().nullable(),
      rejection_reason: z.string().nullable(),
      total: z.string(),
      can_approve: z.boolean(),
      can_reject: z.boolean(),
      can_cancel: z.boolean(),
      can_post: z.boolean(),
    }),
  ),
});
type Data = z.infer<typeof schema>;
const generationMigrationVerified =
  import.meta.env["VITE_BMK_GOVERNED_GENERATION_0075_APPLIED"] === "true";
type Props = { scope: Scope; token: string; arabic: boolean; defaultKind?: GovernedPostingKind };
const KINDS: { value: GovernedPostingKind; label: Key }[] = [
  { value: "depreciation", label: "governedKindDepreciation" },
  { value: "disposal", label: "governedKindDisposal" },
  { value: "recurring", label: "governedKindRecurring" },
  { value: "treasury_receipt", label: "governedKindTreasuryReceipt" },
  { value: "treasury_payment", label: "governedKindTreasuryPayment" },
];

export function GovernedPostingWorkspace({
  scope,
  token,
  arabic,
  defaultKind = "recurring",
}: Props) {
  const lang: Lang = arabic ? "ar" : "en";
  const label = useCallback((key: Key) => t(key, lang), [lang]);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [kind, setKind] = useState<GovernedPostingKind>(defaultKind);
  const [periodId, setPeriodId] = useState("");
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState([
    { account_id: "", debit: "", credit: "" },
    { account_id: "", debit: "", credit: "" },
  ]);
  const [templateId, setTemplateId] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const { tenant_id, company_id, branch_id } = scope;

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(null);
    void callRpc<unknown>(
      "bmk_governed_posting_workspace",
      scopedArgs("bmk_governed_posting_workspace", { tenant_id, company_id, branch_id }),
      token,
      controller.signal,
    )
      .then((raw) => {
        if (!controller.signal.aborted) setData(schema.parse(raw));
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : label("requestFailed"));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant_id, company_id, branch_id, token, revision]);

  const parsedLines = lines.map((l) => ({
    account_id: l.account_id,
    debit: Number(l.debit || 0),
    credit: Number(l.credit || 0),
  }));
  const lineError = validateGovernedLines(parsedLines);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.permissions.request || !periodId || !date || lineError || busy) return;
    setBusy("submit");
    setNotice(null);
    try {
      await callRpc(
        "bmk_request_governed_posting",
        governedPostingArgs(tenant_id, company_id, kind, periodId, date, description, parsedLines),
        token,
      );
      setNotice(
        label(
          data.posting_policy === "direct"
            ? "governedPostingDirectPosted"
            : "governedPostingSubmitted",
        ),
      );
      setRevision((v) => v + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : label("requestFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function generate() {
    if (!data?.permissions.request || !periodId || busy) return;
    if (kind === "recurring" && !templateId) return;
    setBusy("generate");
    setNotice(null);
    setError(null);
    try {
      if (kind === "depreciation") {
        await callRpc(
          "bmk_generate_depreciation_request",
          { t: tenant_id, c: company_id, p_period_id: periodId },
          token,
        );
      } else {
        await callRpc(
          "bmk_generate_recurring_request",
          { t: tenant_id, c: company_id, p_recurring: templateId, p_period_id: periodId },
          token,
        );
      }
      setNotice(
        label(
          data.posting_policy === "direct" ? "governedPostingDirectPosted" : "governedGenerateDone",
        ),
      );
      setRevision((v) => v + 1);
    } catch {
      setError(label("governedGenerateFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function act(id: string, action: "approve" | "reject" | "cancel" | "post") {
    if (busy) return;
    setBusy(id + action);
    setNotice(null);
    try {
      await callRpc(
        "bmk_action_governed_posting",
        { t: tenant_id, c: company_id, p_request: id, p_action: action, p_reason: reason || null },
        token,
      );
      setReason("");
      setRevision((v) => v + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : label("requestFailed"));
    } finally {
      setBusy(null);
    }
  }

  function registerTable() {
    if (!data || data.requests.length === 0) return null;
    return governedPostingRegisterTable(data.requests, data.periods, lang);
  }

  function downloadRegisterCsv() {
    const table = registerTable();
    if (!table) return;
    const csv = reportCsv(table.headers, table.rows, table.numericColumns);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `governed-posting-register-${scope.company_id}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function downloadRegisterWorkbook() {
    const table = registerTable();
    if (!table) return;
    const bytes = reportWorkbookXlsx(
      label("governedPostingTitle"),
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
    anchor.download = `governed-posting-register-${scope.company_id}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function printRegister() {
    const table = registerTable();
    if (!table) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.onload = () => printWindow.print();
    printWindow.document.open();
    printWindow.document.write(
      reportDocumentHtml(
        label("governedPostingTitle"),
        table.headers,
        table.rows,
        arabic ? "rtl" : "ltr",
      ),
    );
    printWindow.document.close();
  }

  if (error && !data)
    return (
      <section aria-label={label("governedPostingTitle")}>
        <p role="alert">{error}</p>
      </section>
    );
  if (!data) return <p>{label("governedPostingLoading")}</p>;

  return (
    <section className="grid gap-4" aria-label={label("governedPostingTitle")}>
      <h3 className="text-lg font-semibold">{label("governedPostingTitle")}</h3>
      <p>
        {label(
          data.posting_policy === "direct" ? "governedPostingDirectIntro" : "governedPostingIntro",
        )}
      </p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {data.permissions.request && (
        <form onSubmit={submit} className="grid gap-3">
          <label>
            {label("governedPostingKind")}
            <select
              aria-label={label("governedPostingKind")}
              value={kind}
              onChange={(e) => setKind(e.target.value as GovernedPostingKind)}
            >
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {label(k.label)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {label("leasePostingPeriod")}
            <select
              aria-label={label("leasePostingPeriod")}
              value={periodId}
              onChange={(e) => setPeriodId(e.target.value)}
              required
            >
              <option value="">{label("leasePostingSelect")}</option>
              {data.periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} ({p.starts_on} – {p.ends_on})
                </option>
              ))}
            </select>
          </label>
          <label>
            {label("governedPostingDate")}
            <Input
              aria-label={label("governedPostingDate")}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </label>
          <label>
            {label("governedPostingDescription")}
            <Input
              aria-label={label("governedPostingDescription")}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
          </label>
          {lines.map((line, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <select
                aria-label={`${label("governedPostingAccount")} ${i + 1}`}
                value={line.account_id}
                onChange={(e) =>
                  setLines(
                    lines.map((l, j) => (j === i ? { ...l, account_id: e.target.value } : l)),
                  )
                }
                required
              >
                <option value="">{label("governedPostingChooseAccount")}</option>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
              <Input
                aria-label={`${label("governedPostingDebit")} ${i + 1}`}
                type="number"
                min="0"
                step="0.01"
                value={line.debit}
                onChange={(e) =>
                  setLines(lines.map((l, j) => (j === i ? { ...l, debit: e.target.value } : l)))
                }
              />
              <Input
                aria-label={`${label("governedPostingCredit")} ${i + 1}`}
                type="number"
                min="0"
                step="0.01"
                value={line.credit}
                onChange={(e) =>
                  setLines(lines.map((l, j) => (j === i ? { ...l, credit: e.target.value } : l)))
                }
              />
              <Button
                type="button"
                variant="outline"
                disabled={lines.length <= 2}
                aria-label={`${label("governedPostingRemoveLine")} ${i + 1}`}
                onClick={() => setLines(lines.filter((_, j) => j !== i))}
              >
                {label("governedPostingRemoveLine")}
              </Button>
            </div>
          ))}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLines([...lines, { account_id: "", debit: "", credit: "" }])}
            >
              {label("governedPostingAddLine")}
            </Button>
            <Button type="submit" disabled={!!lineError || busy !== null}>
              {label(
                data.posting_policy === "direct"
                  ? "governedPostingDirectSubmit"
                  : "governedPostingSubmit",
              )}
            </Button>
          </div>
          {lineError && <p>{lineError}</p>}
        </form>
      )}
      {data.permissions.request && (kind === "depreciation" || kind === "recurring") && (
        <section className="grid gap-3 rounded-xl border bg-card p-4">
          <h4 className="font-semibold">{label("governedGenerateTitle")}</h4>
          {!generationMigrationVerified ? (
            <p role="note" className="text-sm text-muted-foreground">
              {label("governedGenerateGate")}
            </p>
          ) : (
            <>
              {kind === "recurring" && (
                <label>
                  {label("governedGenerateTemplate")}
                  <select
                    aria-label={label("governedGenerateTemplate")}
                    value={templateId}
                    onChange={(e) => setTemplateId(e.target.value)}
                  >
                    <option value="">{label("governedGenerateChooseTemplate")}</option>
                    {data.recurring_templates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.code} — {tpl.name} · {tpl.frequency}
                        {tpl.next_run ? ` · ${tpl.next_run}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Button
                type="button"
                className="w-fit"
                disabled={!periodId || busy !== null || (kind === "recurring" && !templateId)}
                onClick={() => void generate()}
              >
                {label(
                  kind === "depreciation"
                    ? "governedGenerateDepreciation"
                    : "governedGenerateRecurring",
                )}
              </Button>
            </>
          )}
        </section>
      )}
      <label>
        {label("leasePostingReason")}
        <Input
          aria-label={label("leasePostingReason")}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={data.requests.length === 0}
          onClick={downloadRegisterCsv}
        >
          <Download className="me-2 size-4" aria-hidden="true" />
          {label("governedPostingExportCsv")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={data.requests.length === 0}
          onClick={downloadRegisterWorkbook}
        >
          <Download className="me-2 size-4" aria-hidden="true" />
          {label("governedPostingExportXlsx")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={data.requests.length === 0}
          onClick={printRegister}
        >
          {label("governedPostingPrint")}
        </Button>
      </div>
      {data.requests.length === 0 && <p>{label("governedPostingEmpty")}</p>}
      <ul className="grid gap-2">
        {data.requests.map((r) => (
          <li key={r.id} className="rounded border p-3">
            <span>
              {label(KINDS.find((k) => k.value === r.kind)?.label ?? "governedPostingKind")} ·{" "}
              {r.posting_date} · {r.description} · {r.total} · {r.status}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!r.can_approve || busy !== null}
                onClick={() => act(r.id, "approve")}
              >
                {label("leasePostingApprove")}
              </Button>
              <Button
                disabled={!r.can_reject || !reason.trim() || busy !== null}
                onClick={() => act(r.id, "reject")}
              >
                {label("leasePostingReject")}
              </Button>
              <Button
                disabled={!r.can_cancel || !reason.trim() || busy !== null}
                onClick={() => act(r.id, "cancel")}
              >
                {label("leasePostingCancel")}
              </Button>
              <Button disabled={!r.can_post || busy !== null} onClick={() => act(r.id, "post")}>
                {label("governedPostingPostJournal")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
