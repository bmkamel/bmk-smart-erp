import { useCallback, useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { callRpc, type Scope } from "@/lib/bmk/rpc";
import { t, type Key, type Lang } from "@/lib/i18n";
import { bankImportArgs, bankMatchArgs, parseBankStatementCsv } from "@/lib/bmk/bankReconciliation";
import { bankStatementTable } from "@/lib/bmk/financeReports";
import { ReportExportButtons } from "./ReportExportButtons";

const schema = z.object({
  can_manage: z.boolean(),
  cash_accounts: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      currency: z.string().nullable(),
      gl_account_id: z.uuid().nullable(),
    }),
  ),
  statement_lines: z.array(
    z.object({
      id: z.uuid(),
      cash_account_id: z.uuid(),
      txn_date: z.string(),
      description: z.string(),
      reference: z.string(),
      amount: z.string(),
      matched_journal_id: z.uuid().nullable(),
      matched_line_no: z.number().nullable(),
    }),
  ),
  candidate_journal_lines: z.array(
    z.object({
      journal_id: z.uuid(),
      line_no: z.number(),
      entry_date: z.string(),
      description: z.string(),
      cash_account_id: z.uuid(),
      amount: z.string(),
    }),
  ),
});
type Data = z.infer<typeof schema>;
type Props = { scope: Scope; token: string; arabic: boolean };

export function BankReconciliationWorkspace({ scope, token, arabic }: Props) {
  const lang: Lang = arabic ? "ar" : "en";
  const label = useCallback((key: Key) => t(key, lang), [lang]);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cashAccountId, setCashAccountId] = useState("");
  const [csv, setCsv] = useState("");
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const { tenant_id, company_id } = scope;

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError(null);
    void callRpc<unknown>(
      "bmk_bank_reconciliation_workspace",
      { t: tenant_id, c: company_id },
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
  }, [tenant_id, company_id, token, revision]);

  async function importLines(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data?.can_manage || !cashAccountId || busy) return;
    setBusy("import");
    setError(null);
    setNotice(null);
    try {
      const lines = parseBankStatementCsv(csv);
      await callRpc(
        "bmk_import_bank_statement_lines",
        bankImportArgs(tenant_id, company_id, cashAccountId, lines),
        token,
      );
      setCsv("");
      setNotice(label("bankRecImported"));
      setRevision((v) => v + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : label("requestFailed"));
    } finally {
      setBusy(null);
    }
  }

  async function match(lineId: string, journalId: string | null, lineNo: number | null) {
    if (busy) return;
    setBusy(lineId);
    setError(null);
    try {
      await callRpc(
        "bmk_match_bank_statement_line",
        bankMatchArgs(tenant_id, company_id, lineId, journalId, lineNo),
        token,
      );
      setRevision((v) => v + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : label("requestFailed"));
    } finally {
      setBusy(null);
    }
  }

  if (error && !data)
    return (
      <section aria-label={label("bankRecTitle")}>
        <p role="alert">{error}</p>
      </section>
    );
  if (!data) return <p>{label("bankRecLoading")}</p>;

  return (
    <section className="grid gap-4" aria-label={label("bankRecTitle")}>
      <h3 className="text-lg font-semibold">{label("bankRecTitle")}</h3>
      <p className="text-sm text-muted-foreground">{label("bankRecIntro")}</p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {data.can_manage && (
        <form onSubmit={importLines} className="grid gap-3">
          <label className="grid gap-1 text-sm">
            {label("bankRecCashAccount")}
            <select
              aria-label={label("bankRecCashAccount")}
              className="rounded-md border bg-background p-2"
              value={cashAccountId}
              onChange={(e) => setCashAccountId(e.target.value)}
              required
            >
              <option value="">{label("bankRecChooseAccount")}</option>
              {data.cash_accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                  {a.currency ? ` (${a.currency})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {label("bankRecCsv")}
            <textarea
              aria-label={label("bankRecCsv")}
              className="rounded-md border bg-background p-2 font-mono text-xs"
              dir="ltr"
              rows={5}
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
              placeholder={"2026-01-31,Bank charges,CHG-1,-25.0000"}
              required
            />
          </label>
          <Button type="submit" disabled={busy !== null} className="w-fit">
            {busy === "import" ? label("pleaseWait") : label("bankRecImport")}
          </Button>
        </form>
      )}
      <ReportExportButtons
        table={bankStatementTable(data.statement_lines, data.cash_accounts, lang)}
        title={label("bankRecTitle")}
        fileBase={`bank-statement-${company_id}`}
        arabic={arabic}
        csvLabel={label("bankRecExportCsv")}
        xlsxLabel={label("bankRecExportXlsx")}
        printLabel={label("bankRecPrint")}
      />
      {data.statement_lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">{label("bankRecEmpty")}</p>
      ) : (
        <ul className="grid gap-3">
          {data.statement_lines.map((line) => {
            const candidates = data.candidate_journal_lines.filter(
              (cand) =>
                cand.cash_account_id === line.cash_account_id &&
                Number(cand.amount) === Number(line.amount),
            );
            const selected = choice[line.id] ?? "";
            const [journalId, lineNo] = selected.split(":");
            return (
              <li key={line.id} className="grid gap-2 rounded-xl border bg-card p-4 text-sm">
                <p>
                  <bdi dir="ltr">{line.txn_date}</bdi> · {line.description || "—"}
                  {line.reference ? (
                    <>
                      {" · "}
                      <bdi dir="ltr">{line.reference}</bdi>
                    </>
                  ) : null}{" "}
                  ·{" "}
                  <bdi dir="ltr" className="font-mono">
                    {line.amount}
                  </bdi>{" "}
                  · {label(line.matched_journal_id ? "bankRecMatched" : "bankRecUnmatched")}
                </p>
                {data.can_manage &&
                  (line.matched_journal_id ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-fit"
                      disabled={busy !== null}
                      onClick={() => void match(line.id, null, null)}
                    >
                      {label("bankRecUnmatch")}
                    </Button>
                  ) : candidates.length === 0 ? (
                    <p className="text-muted-foreground">{label("bankRecNoCandidates")}</p>
                  ) : (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="grid gap-1">
                        {label("bankRecCandidate")}
                        <select
                          aria-label={label("bankRecCandidate")}
                          className="rounded-md border bg-background p-2"
                          value={selected}
                          onChange={(e) =>
                            setChoice((prev) => ({ ...prev, [line.id]: e.target.value }))
                          }
                        >
                          <option value="">{label("bankRecChooseCandidate")}</option>
                          {candidates.map((cand) => (
                            <option
                              key={`${cand.journal_id}:${cand.line_no}`}
                              value={`${cand.journal_id}:${cand.line_no}`}
                            >
                              {cand.entry_date} — {cand.description} ({cand.amount})
                            </option>
                          ))}
                        </select>
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy !== null || !journalId}
                        onClick={() => journalId && void match(line.id, journalId, Number(lineNo))}
                      >
                        {label("bankRecMatch")}
                      </Button>
                    </div>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
