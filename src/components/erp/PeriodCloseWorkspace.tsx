import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Download } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PERIOD_CLOSE_TASK_LABELS,
  periodCloseReadinessTable,
} from "@/lib/bmk/coreAccountingReports";
import { reportCsv } from "@/lib/bmk/financialWorkspace";
import { reportDocumentHtml, reportWorkbookXlsx } from "@/lib/bmk/reportExport";
import { callRpc, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import {
  PERIOD_CLOSE_TASKS,
  attestPeriodCloseArgs,
  periodCloseReadyForReview,
  periodCloseWorkspaceArgs,
  reviewPeriodCloseArgs,
  startPeriodCloseArgs,
  type PeriodCloseTaskCode,
} from "@/lib/bmk/periodClose";

const snapshotSchema = z.object({
  period_id: z.string(),
  starts_on: z.string(),
  ends_on: z.string(),
  is_open: z.boolean(),
  year_closed: z.boolean(),
  pending_journals: z.number(),
  posted_journals: z.number(),
  invalid_posted_journals: z.number(),
  misdated_posted_journals: z.number(),
  earlier_open_periods: z.number(),
  pending_fx_runs: z.number(),
  automated_checks_pass: z.boolean(),
});
const taskSchema = z.object({
  code: z.string(),
  evidence: z.string().nullable(),
  attested_by: z.string().nullable(),
  attested_at: z.string().nullable(),
});
const caseSchema = z.object({
  id: z.string(),
  code: z.string(),
  display_code: z.string(),
  status: z.enum(["OPEN", "REVIEWED"]),
  prepared_by: z.string(),
  prepared_at: z.string(),
  reviewed_by: z.string().nullable(),
  reviewed_at: z.string().nullable(),
  reviewed_snapshot: z.unknown().nullable(),
  tasks: z.array(taskSchema),
});
const workspaceSchema = z.object({
  current_snapshot: snapshotSchema,
  cases: z.array(caseSchema),
});
const reviewResultSchema = z.object({
  status: z.literal("REVIEWED"),
  period_locked: z.boolean(),
});
const treasurySchema = z.object({
  periods: z.array(z.object({ id: z.string(), code: z.string(), is_open: z.boolean() })),
});
type Snapshot = z.infer<typeof snapshotSchema>;
type CloseCase = z.infer<typeof caseSchema>;
type Props = { scope: Scope; token: string; arabic: boolean; enabled: boolean };
type Notice = { ok: boolean; text: string };
type Label = (en: string, ar: string) => string;

const labeler =
  (arabic: boolean): Label =>
  (en, ar) =>
    arabic ? ar : en;
const errorText = (error: unknown, label: Label) =>
  error instanceof RpcError && error.denied
    ? label(
        "The server denied this operation for the selected company or role.",
        "رفض الخادم العملية لهذه الشركة أو الصلاحية.",
      )
    : error instanceof Error
      ? error.message
      : label("Request failed.", "تعذر تنفيذ الطلب.");

export function PeriodCloseWorkspace({ scope, token, arabic, enabled }: Props) {
  const label = useMemo(() => labeler(arabic), [arabic]);
  const [periodId, setPeriodId] = useState("");
  const [periods, setPeriods] = useState<z.infer<typeof treasurySchema>["periods"]>([]);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [cases, setCases] = useState<CloseCase[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [revision, setRevision] = useState(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setError(null);
      setSnapshot(null);
      setCases([]);
      if (!enabled) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const catalogPromise = callRpc<unknown>(
        "bmk_treasury_workspace",
        scopedArgs("bmk_treasury_workspace", scope),
        token,
        signal,
      );
      let workspacePromise: Promise<unknown> | null = null;
      if (periodId) {
        try {
          workspacePromise = callRpc<unknown>(
            "bmk_period_close_workspace",
            scopedArgs("bmk_period_close_workspace", scope, periodCloseWorkspaceArgs(periodId)),
            token,
            signal,
          );
        } catch (reason) {
          setError(errorText(reason, label));
        }
      }
      const [catalogResult, workspaceResult] = await Promise.allSettled([
        catalogPromise,
        workspacePromise ?? Promise.resolve(null),
      ]);
      if (signal?.aborted) return;
      if (catalogResult.status === "fulfilled") {
        const parsed = treasurySchema.safeParse(catalogResult.value);
        if (parsed.success) {
          setPeriods(parsed.data.periods);
          if (!periodId && parsed.data.periods.length) {
            setPeriodId(
              parsed.data.periods.find((period) => period.is_open)?.id ??
                parsed.data.periods[0]!.id,
            );
          }
        }
      } else {
        setPeriods([]);
      }
      if (workspacePromise) {
        if (workspaceResult.status === "rejected") {
          setError(errorText(workspaceResult.reason, label));
        } else {
          const parsed = workspaceSchema.safeParse(workspaceResult.value);
          if (parsed.success && parsed.data.current_snapshot.period_id === periodId) {
            setSnapshot(parsed.data.current_snapshot);
            setCases(parsed.data.cases);
          } else if (parsed.success) {
            setError(
              label(
                "The server returned close readiness for a different fiscal period.",
                "أعاد الخادم جاهزية إقفال لفترة مالية مختلفة.",
              ),
            );
          } else {
            setError(
              label(
                "The server returned an unsupported close-readiness response.",
                "أعاد الخادم بيانات غير متوافقة لمسار جاهزية الإقفال.",
              ),
            );
          }
        }
      }
      setLoading(false);
    },
    [enabled, label, periodId, scope, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, revision]);

  async function startCase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || busy || lock.current) return;
    const form = new FormData(event.currentTarget);
    try {
      const selected = String(form.get("period_id") ?? "");
      const args = startPeriodCloseArgs(selected);
      lock.current = true;
      setBusy(true);
      setNotice(null);
      await callRpc(
        "bmk_start_period_close",
        scopedArgs("bmk_start_period_close", scope, args),
        token,
      );
      setPeriodId(selected);
      setNotice({
        ok: true,
        text: label(
          "Readiness case started or resumed. No period is locked.",
          "بدأت قائمة الجاهزية أو استؤنفت؛ لم تُقفل الفترة.",
        ),
      });
      setRevision((value) => value + 1);
    } catch (reason) {
      setNotice({ ok: false, text: errorText(reason, label) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function attest(event: FormEvent<HTMLFormElement>, closeCase: CloseCase, task: string) {
    event.preventDefault();
    if (!enabled || busy || closeCase.status !== "OPEN" || lock.current) return;
    const form = new FormData(event.currentTarget);
    try {
      const args = attestPeriodCloseArgs({
        caseId: closeCase.id,
        task,
        evidence: String(form.get("evidence") ?? ""),
      });
      lock.current = true;
      setBusy(true);
      setNotice(null);
      await callRpc(
        "bmk_attest_period_close_task",
        scopedArgs("bmk_attest_period_close_task", scope, args),
        token,
      );
      setNotice({
        ok: true,
        text: label("Evidence saved to the audit trail.", "حُفظ الدليل في سجل التدقيق."),
      });
      setRevision((value) => value + 1);
    } catch (reason) {
      setNotice({ ok: false, text: errorText(reason, label) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function review(closeCase: CloseCase) {
    if (!enabled || busy || lock.current) return;
    try {
      const args = reviewPeriodCloseArgs(closeCase.id);
      lock.current = true;
      setBusy(true);
      setNotice(null);
      const response = await callRpc<unknown>(
        "bmk_review_period_close",
        scopedArgs("bmk_review_period_close", scope, args),
        token,
      );
      const parsedResult = reviewResultSchema.safeParse(response);
      if (!parsedResult.success) {
        throw new Error(
          label(
            "The server did not confirm that the readiness review was recorded.",
            "لم يؤكد الخادم تسجيل مراجعة الجاهزية.",
          ),
        );
      }
      const result = parsedResult.data;
      setNotice({
        ok: true,
        text: result.period_locked
          ? label("The server reports the period locked.", "أكد الخادم قفل الفترة.")
          : label(
              "Independent readiness review recorded. The period remains open.",
              "سُجلت مراجعة الجاهزية المستقلة؛ وتظل الفترة مفتوحة.",
            ),
      });
      setRevision((value) => value + 1);
    } catch (reason) {
      setNotice({ ok: false, text: errorText(reason, label) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!enabled)
    return (
      <section
        className="grid gap-3 rounded-xl border bg-card p-4"
        aria-labelledby="period-close-title"
      >
        <h2 id="period-close-title" className="text-xl font-semibold">
          {label("Period-close readiness", "جاهزية إقفال الفترة")}
        </h2>
        <p role="note" className="text-sm text-muted-foreground">
          {label(
            "Unavailable until deployment confirms managed migration 0049. This checklist records readiness review and does not perform an accounting lock.",
            "غير متاحة حتى يؤكد النشر تطبيق الترحيل المُدار 0049. تسجل هذه القائمة مراجعة الجاهزية ولا تنفذ قفلًا محاسبيًا.",
          )}
        </p>
      </section>
    );

  const currentCase = cases.find((closeCase) => closeCase.status === "OPEN");
  const ready = currentCase ? periodCloseReadyForReview(snapshot, currentCase.tasks) : false;
  const periodCode = periods.find((period) => period.id === snapshot?.period_id)?.code ?? "";
  const readiness = periodCloseReadinessTable(snapshot, cases, periodCode, arabic ? "ar" : "en");
  const readinessTitle = snapshot
    ? `${label("Period-close readiness", "جاهزية إقفال الفترة")} — ${periodCode || `${snapshot.starts_on} — ${snapshot.ends_on}`}`
    : label("Period-close readiness", "جاهزية إقفال الفترة");

  function downloadReadinessCsv() {
    if (readiness.rows.length === 0) return;
    const csv = reportCsv(readiness.headers, readiness.rows, readiness.numericColumns);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `period-close-readiness-${snapshot?.period_id ?? periodId}-${scope.company_id}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function downloadReadinessWorkbook() {
    if (readiness.rows.length === 0) return;
    const bytes = reportWorkbookXlsx(
      readinessTitle,
      readiness.headers,
      readiness.rows,
      readiness.numericColumns,
      arabic ? "rtl" : "ltr",
    );
    const url = URL.createObjectURL(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `period-close-readiness-${snapshot?.period_id ?? periodId}-${scope.company_id}.xlsx`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function printReadiness() {
    if (readiness.rows.length === 0) return;
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;
    printWindow.onload = () => printWindow.print();
    printWindow.document.open();
    printWindow.document.write(
      reportDocumentHtml(readinessTitle, readiness.headers, readiness.rows, arabic ? "rtl" : "ltr"),
    );
    printWindow.document.close();
  }

  return (
    <section className="grid min-w-0 gap-4" aria-labelledby="period-close-title">
      <header className="grid gap-1">
        <h2 id="period-close-title" className="text-xl font-semibold">
          {label("Period-close readiness", "جاهزية إقفال الفترة")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {label(
            "Ten evidence tasks and independent readiness review. Review does not lock the period or post closing entries.",
            "عشر مهام للأدلة ومراجعة جاهزية مستقلة. لا تقفل المراجعة الفترة ولا ترحل قيود الإقفال.",
          )}
        </p>
      </header>

      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`rounded-lg border p-3 text-sm ${notice.ok ? "text-foreground" : "text-destructive"}`}
        >
          {notice.text}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border p-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <form
        className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_auto]"
        onSubmit={startCase}
      >
        <label className="grid min-w-0 gap-1 text-sm">
          <span>{label("Fiscal period", "الفترة المالية")}</span>
          {periods.length ? (
            <select
              name="period_id"
              value={periodId}
              onChange={(event) => setPeriodId(event.target.value)}
              className="min-h-10 rounded-md border bg-background px-3"
            >
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.code}
                  {period.is_open ? "" : ` — ${label("closed", "مغلقة")}`}
                </option>
              ))}
            </select>
          ) : (
            <Input
              name="period_id"
              value={periodId}
              onChange={(event) => setPeriodId(event.target.value)}
              dir="ltr"
              placeholder={label("Fiscal period UUID", "معرف الفترة المالية")}
              required
            />
          )}
        </label>
        <div className="flex items-end">
          <Button type="submit" disabled={busy || !periodId}>
            {busy
              ? label("Working…", "جارٍ التنفيذ…")
              : label("Start / resume checklist", "بدء / استئناف القائمة")}
          </Button>
        </div>
      </form>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={readiness.rows.length === 0}
          onClick={downloadReadinessCsv}
        >
          <Download className="me-2 size-4" aria-hidden="true" />
          {label("Export readiness CSV", "تصدير الجاهزية CSV")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={readiness.rows.length === 0}
          onClick={downloadReadinessWorkbook}
        >
          <Download className="me-2 size-4" aria-hidden="true" />
          {label("Export readiness Excel", "تصدير الجاهزية Excel")}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={readiness.rows.length === 0}
          onClick={printReadiness}
        >
          {label("Print readiness report", "طباعة تقرير الجاهزية")}
        </Button>
      </div>

      {loading ? (
        <p aria-busy="true" className="text-sm text-muted-foreground">
          {label("Loading close readiness…", "جارٍ تحميل جاهزية الإقفال…")}
        </p>
      ) : !snapshot ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          {label(
            "Choose a fiscal period to load its checks and evidence.",
            "اختر فترة مالية لتحميل الفحوصات والأدلة.",
          )}
        </p>
      ) : (
        <section
          className="grid gap-3 rounded-xl border bg-card p-4"
          aria-label={label("Automated period checks", "الفحوصات الآلية للفترة")}
        >
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">
              <bdi dir="ltr">{snapshot.starts_on}</bdi> — <bdi dir="ltr">{snapshot.ends_on}</bdi>
            </h3>
            <span
              className={`rounded-full border px-2 py-1 text-xs ${snapshot.automated_checks_pass ? "text-foreground" : "text-destructive"}`}
            >
              {snapshot.automated_checks_pass
                ? label("Checks pass", "الفحوصات ناجحة")
                : label("Checks block review", "الفحوصات تمنع المراجعة")}
            </span>
          </header>
          <dl className="grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
            {(
              [
                ["pending_journals", "Pending journals", "قيود معلقة"],
                ["posted_journals", "Posted journals", "قيود مرحلة"],
                ["invalid_posted_journals", "Invalid posted journals", "قيود مرحلة غير صالحة"],
                ["misdated_posted_journals", "Misdated posted journals", "قيود بتاريخ غير مطابق"],
                ["earlier_open_periods", "Earlier open periods", "فترات سابقة مفتوحة"],
                ["pending_fx_runs", "Pending FX revaluations", "إعادة تقييم عملات معلقة"],
              ] as const
            ).map(([key, en, ar]) => (
              <div key={key} className="rounded-md bg-muted/40 p-2">
                <dt className="text-xs text-muted-foreground">{label(en, ar)}</dt>
                <dd className="font-mono">
                  <bdi dir="ltr">{snapshot[key]}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {cases.map((closeCase) => (
        <article key={closeCase.id} className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">
              <bdi dir="ltr">{closeCase.display_code}</bdi>
            </h3>
            <span className="rounded-full border px-2 py-1 text-xs">{closeCase.status}</span>
          </header>
          <div className="grid gap-3">
            {closeCase.tasks.map((task) => {
              const [en, ar] = PERIOD_CLOSE_TASK_LABELS[task.code as PeriodCloseTaskCode] ?? [
                task.code,
                task.code,
              ];
              return (
                <form
                  key={task.code}
                  className="grid min-w-0 gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                  onSubmit={(event) => void attest(event, closeCase, task.code)}
                >
                  <label className="grid min-w-0 gap-1 text-sm">
                    <span>{label(en, ar)}</span>
                    <textarea
                      name="evidence"
                      defaultValue={task.evidence ?? ""}
                      maxLength={4000}
                      required
                      disabled={closeCase.status !== "OPEN"}
                      rows={2}
                      className="min-w-0 rounded-md border bg-background p-2"
                      placeholder={label(
                        "Reference or justified not-applicable statement (max 4000 characters)",
                        "مرجع الدليل أو تبرير عدم الانطباق (4000 حرف كحد أقصى)",
                      )}
                    />
                  </label>
                  <div className="flex items-end">
                    {closeCase.status === "OPEN" ? (
                      <Button type="submit" variant="outline" size="sm" disabled={busy}>
                        {label("Save evidence", "حفظ الدليل")}
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {task.attested_at ? label("Attested", "موثق") : label("Missing", "مفقود")}
                      </span>
                    )}
                  </div>
                </form>
              );
            })}
          </div>
          {closeCase.status === "OPEN" && (
            <div className="grid gap-2">
              <Button
                type="button"
                className="w-fit"
                disabled={busy || !ready}
                onClick={() => void review(closeCase)}
              >
                {label("Independent readiness review", "مراجعة جاهزية مستقلة")}
              </Button>
              {!ready && (
                <p className="text-xs text-muted-foreground">
                  {label(
                    "Review requires all ten saved attestations and passing server checks. The server also enforces a distinct reviewer who did not attest a task.",
                    "تتطلب المراجعة حفظ إقرارات المهام العشر ونجاح فحوصات الخادم. كما يفرض الخادم أن يكون المراجع مختلفًا ولم يوثق أي مهمة.",
                  )}
                </p>
              )}
            </div>
          )}
          {closeCase.status === "REVIEWED" && (
            <p className="rounded-md border p-3 text-sm text-muted-foreground">
              {label(
                "Readiness was reviewed. The period remains open until its separately governed closing process.",
                "تمت مراجعة الجاهزية. تظل الفترة مفتوحة حتى تنفيذ إجراء الإقفال المنفصل والمُدار.",
              )}
            </p>
          )}
        </article>
      ))}
    </section>
  );
}
