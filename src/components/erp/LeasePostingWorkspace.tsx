import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { callRpc, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import { leaseRequestsTable, leaseScheduleTable } from "@/lib/bmk/financeReports";
import { ReportExportButtons } from "./ReportExportButtons";
import { t, type Key, type Lang } from "@/lib/i18n";

const workspaceSchema = z.object({
  permissions: z.object({ request: z.boolean() }),
  leases: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      status: z.string(),
      schedule_period_no: z.number().int().nullable(),
      due_date: z.string().nullable(),
      payment: z.string().nullable(),
      interest: z.string().nullable(),
      principal: z.string().nullable(),
      amortization: z.string().nullable(),
    }),
  ),
  periods: z.array(
    z.object({ id: z.uuid(), code: z.string(), starts_on: z.string(), ends_on: z.string() }),
  ),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  requests: z.array(
    z.object({
      id: z.uuid(),
      lease_id: z.uuid(),
      lease_code: z.string(),
      period_id: z.uuid(),
      period_code: z.string(),
      schedule_period_no: z.number().int(),
      status: z.enum(["SUBMITTED", "APPROVED", "REJECTED", "POSTED", "CANCELLED"]),
      requested_at: z.string(),
      approved_at: z.string().nullable(),
      posted_at: z.string().nullable(),
      journal_id: z.uuid().nullable(),
      can_approve: z.boolean(),
      can_reject: z.boolean(),
      can_cancel: z.boolean(),
      can_post: z.boolean(),
    }),
  ),
});

type Data = z.infer<typeof workspaceSchema>;
type Props = { scope: Scope; token: string; arabic: boolean };
type Notice = { ok: boolean; text: string };
const statusKey: Record<Data["requests"][number]["status"], Key> = {
  SUBMITTED: "leasePostingStatusSubmitted",
  APPROVED: "leasePostingStatusApproved",
  REJECTED: "leasePostingStatusRejected",
  POSTED: "leasePostingStatusPosted",
  CANCELLED: "leasePostingStatusCancelled",
};

export function LeasePostingWorkspace({ scope, token, arabic }: Props) {
  const lang: Lang = arabic ? "ar" : "en";
  const label = useCallback((key: Key) => t(key, lang), [lang]);
  const [data, setData] = useState<Data | null>(null);
  const [dataKey, setDataKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [leaseId, setLeaseId] = useState("");
  const [periodId, setPeriodId] = useState("");
  const [cashAccountId, setCashAccountId] = useState("");
  const [reason, setReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const { tenant_id, company_id, branch_id } = scope;
  const requestKey = JSON.stringify([tenant_id, company_id, branch_id, token]);
  const currentData = dataKey === requestKey ? data : null;
  const selectedLease = useMemo(
    () => currentData?.leases.find((lease) => lease.id === leaseId) ?? null,
    [currentData, leaseId],
  );

  useEffect(() => {
    const controller = new AbortController();
    const key = requestKey;
    setData(null);
    setDataKey("");
    setError(null);
    setNotice(null);
    setLeaseId("");
    setPeriodId("");
    setCashAccountId("");
    void callRpc<unknown>(
      "bmk_lease_posting_workspace",
      scopedArgs("bmk_lease_posting_workspace", { tenant_id, company_id, branch_id }),
      token,
      controller.signal,
    )
      .then((raw) => {
        if (controller.signal.aborted) return;
        const next = workspaceSchema.parse(raw);
        setData(next);
        setDataKey(key);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : label("requestFailed"));
      });
    return () => controller.abort();
    // Scope and session identity are captured by requestKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!currentData?.permissions.request || !leaseId || !periodId || !cashAccountId || busyId)
      return;
    setBusyId("submit");
    setNotice(null);
    try {
      await callRpc(
        "bmk_request_lease_period",
        {
          t: tenant_id,
          c: company_id,
          p_lease: leaseId,
          p_period_id: periodId,
          p_cash_account: cashAccountId,
        },
        token,
      );
      setNotice({ ok: true, text: label("leasePostingStatusSubmitted") });
      setLeaseId("");
      setPeriodId("");
      setCashAccountId("");
      setRevision((value) => value + 1);
    } catch (cause) {
      setNotice({
        ok: false,
        text: cause instanceof Error ? cause.message : label("requestFailed"),
      });
    } finally {
      setBusyId(null);
    }
  }

  const transition = useCallback(
    async (requestId: string, action: "approve" | "reject" | "cancel" | "post") => {
      if (busyId) return;
      if ((action === "reject" || action === "cancel") && !reason.trim()) {
        setNotice({ ok: false, text: label("leasePostingReason") });
        return;
      }
      setBusyId(requestId);
      setNotice(null);
      try {
        await callRpc(
          "bmk_action_lease_posting_request",
          {
            t: tenant_id,
            c: company_id,
            p_request: requestId,
            p_action: action,
            p_reason: action === "reject" || action === "cancel" ? reason.trim() : null,
          },
          token,
        );
        setNotice({
          ok: true,
          text: label(
            statusKey[
              action === "approve"
                ? "APPROVED"
                : action === "reject"
                  ? "REJECTED"
                  : action === "cancel"
                    ? "CANCELLED"
                    : "POSTED"
            ],
          ),
        });
        setReason("");
        setRevision((value) => value + 1);
      } catch (cause) {
        setNotice({
          ok: false,
          text: cause instanceof Error ? cause.message : label("requestFailed"),
        });
      } finally {
        setBusyId(null);
      }
    },
    [busyId, company_id, label, reason, tenant_id, token],
  );

  return (
    <section className="grid gap-4" aria-labelledby="lease-posting-title">
      <header className="grid gap-1">
        <h2 id="lease-posting-title" className="text-xl font-semibold">
          {label("leasePostingTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{label("leasePostingIntro")}</p>
      </header>
      {error && (
        <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm">
          {error}
        </p>
      )}
      {!currentData && !error && (
        <p role="status" aria-busy="true" className="text-sm text-muted-foreground">
          {label("leasePostingLoading")}
        </p>
      )}
      {notice && (
        <p role={notice.ok ? "status" : "alert"} className="rounded-md border p-3 text-sm">
          {notice.text}
        </p>
      )}
      {currentData?.permissions.request && (
        <form onSubmit={submit} className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-4">
          <label className="grid gap-1 text-sm font-medium">
            {label("leasePostingLease")}
            <select
              className="rounded-md border bg-background p-2"
              value={leaseId}
              onChange={(event) => setLeaseId(event.target.value)}
              required
            >
              <option value="">{label("leasePostingSelect")}</option>
              {currentData.leases
                .filter((lease) => lease.schedule_period_no !== null)
                .map((lease) => (
                  <option key={lease.id} value={lease.id}>
                    {lease.code} — {lease.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {label("leasePostingPeriod")}
            <select
              className="rounded-md border bg-background p-2"
              value={periodId}
              onChange={(event) => setPeriodId(event.target.value)}
              required
            >
              <option value="">{label("leasePostingSelect")}</option>
              {currentData.periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.code} · {period.starts_on} – {period.ends_on}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {label("leasePostingCashAccount")}
            <select
              className="rounded-md border bg-background p-2"
              value={cashAccountId}
              onChange={(event) => setCashAccountId(event.target.value)}
              required
            >
              <option value="">{label("leasePostingSelect")}</option>
              {currentData.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.code} — {account.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <Button
              type="submit"
              disabled={
                busyId !== null ||
                currentData.leases.every((lease) => lease.schedule_period_no === null) ||
                currentData.periods.length === 0 ||
                currentData.accounts.length === 0
              }
            >
              {busyId === "submit" ? label("pleaseWait") : label("leasePostingRequest")}
            </Button>
          </div>
          {selectedLease && (
            <div className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm md:col-span-4 md:grid-cols-5">
              <strong className="md:col-span-5">
                {label("leasePostingSchedule")}:{" "}
                {selectedLease.schedule_period_no ?? label("leasePostingNoSchedule")}
              </strong>
              {selectedLease.due_date && <span>{selectedLease.due_date}</span>}
              {(
                [
                  ["payment", "leasePostingAmountPayment"],
                  ["interest", "leasePostingAmountInterest"],
                  ["principal", "leasePostingAmountPrincipal"],
                  ["amortization", "leasePostingAmountAmortization"],
                ] as const
              ).map(([field, key]) => (
                <span key={field}>
                  {label(key)}:{" "}
                  <bdi dir="ltr" className="font-mono">
                    {selectedLease[field] ?? "—"}
                  </bdi>
                </span>
              ))}
            </div>
          )}
        </form>
      )}
      <ReportExportButtons
        table={currentData ? leaseScheduleTable(currentData.leases, lang) : null}
        title={label("leasePostingSchedule")}
        fileBase={`lease-schedule-${scope.company_id}`}
        arabic={arabic}
        csvLabel={label("leaseScheduleExportCsv")}
        xlsxLabel={label("leaseScheduleExportXlsx")}
        printLabel={label("leaseSchedulePrint")}
      />
      <div className="grid gap-3">
        <h3 className="font-semibold">{label("leasePostingRequests")}</h3>
        {currentData?.requests.length === 0 && (
          <p className="text-sm text-muted-foreground">{label("leasePostingNoRequests")}</p>
        )}
        <ReportExportButtons
          table={currentData ? leaseRequestsTable(currentData.requests, lang) : null}
          title={label("leasePostingRequests")}
          fileBase={`lease-posting-requests-${scope.company_id}`}
          arabic={arabic}
          csvLabel={label("leaseRequestsExportCsv")}
          xlsxLabel={label("leaseRequestsExportXlsx")}
          printLabel={label("leaseRequestsPrint")}
        />
        {currentData?.requests.map((request) => (
          <article key={request.id} className="grid gap-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>
                {request.lease_code} · {request.period_code} · {label("leasePostingPeriodNumber")}{" "}
                {request.schedule_period_no}
              </strong>
              <span className="rounded-full bg-muted px-2 py-1 text-xs">
                {label(statusKey[request.status])}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">{request.requested_at}</div>
            {(request.can_reject || request.can_cancel) && (
              <label className="grid gap-1 text-sm font-medium">
                {label("leasePostingReason")}
                <Input
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  maxLength={500}
                />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {request.can_approve && (
                <Button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void transition(request.id, "approve")}
                >
                  {label("leasePostingApprove")}
                </Button>
              )}
              {request.can_reject && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busyId !== null || !reason.trim()}
                  onClick={() => void transition(request.id, "reject")}
                >
                  {label("leasePostingReject")}
                </Button>
              )}
              {request.can_cancel && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busyId !== null || !reason.trim()}
                  onClick={() => void transition(request.id, "cancel")}
                >
                  {label("leasePostingCancel")}
                </Button>
              )}
              {request.can_post && (
                <Button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void transition(request.id, "post")}
                >
                  {label("leasePostingPost")}
                </Button>
              )}
            </div>
            {request.journal_id && (
              <span className="font-mono text-xs text-muted-foreground">
                <bdi dir="ltr">{request.journal_id}</bdi>
              </span>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
