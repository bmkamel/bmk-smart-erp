import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { callRpc, RpcError, scopedArgs, type Scope } from "@/lib/bmk/rpc";
import {
  fxActionArgs,
  fxPrepareArgs,
  type FxRevaluationAction,
} from "@/lib/bmk/fxRevaluation";

const workspaceSchema = z.object({
  runs: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      display_code: z.string(),
      cash_account_id: z.string(),
      account_id: z.string(),
      currency: z.string(),
      as_of: z.string(),
      period_id: z.string(),
      status: z.enum(["SUBMITTED", "APPROVED", "POSTED", "CANCELLED"]),
      rate: z.string(),
      foreign_balance: z.string(),
      carrying_amount: z.string(),
      target_amount: z.string(),
      difference: z.string(),
      journal_id: z.string().nullable(),
      prepared_by: z.string(),
      approved_by: z.string().nullable(),
      posted_by: z.string().nullable(),
    }),
  ),
});
const treasurySchema = z.object({
  cash_accounts: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      currency: z.string().nullable(),
    }),
  ),
});
const chartSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      active: z.boolean(),
      postable: z.boolean(),
      category: z.string(),
    }),
  ),
});
type Run = z.infer<typeof workspaceSchema>["runs"][number];
type Props = { scope: Scope; token: string; arabic: boolean };
type Notice = { ok: boolean; text: string };
const labeler = (ar: boolean) => (en: string, arabic: string) =>
  ar ? arabic : en;
const today = () => new Date().toISOString().slice(0, 10);
const errorText = (
  error: unknown,
  label: (en: string, ar: string) => string,
) =>
  error instanceof RpcError && error.denied
    ? label(
        "The server denied this action for the selected company or role.",
        "رفض الخادم الإجراء لهذه الشركة أو الصلاحية.",
      )
    : error instanceof Error
      ? error.message
      : label("Request failed.", "تعذر تنفيذ الطلب.");

export function FxRevaluationWorkspace({ scope, token, arabic }: Props) {
  const label = useMemo(() => labeler(arabic), [arabic]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [cashAccounts, setCashAccounts] = useState<
    z.infer<typeof treasurySchema>["cash_accounts"]
  >([]);
  const [accounts, setAccounts] = useState<
    z.infer<typeof chartSchema>["accounts"]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [revision, setRevision] = useState(0);
  const scopeKey = JSON.stringify([
    scope.tenant_id,
    scope.company_id,
    scope.branch_id,
    token,
  ]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      const workspace = callRpc<unknown>(
        "bmk_fx_revaluation_workspace",
        scopedArgs("bmk_fx_revaluation_workspace", scope),
        token,
        signal,
      );
      const treasury = callRpc<unknown>(
        "bmk_treasury_workspace",
        scopedArgs("bmk_treasury_workspace", scope),
        token,
        signal,
      );
      const chart = callRpc<unknown>(
        "bmk_chart_workspace",
        scopedArgs("bmk_chart_workspace", scope),
        token,
        signal,
      );
      const [runResult, cashResult, accountResult] = await Promise.allSettled([
        workspace,
        treasury,
        chart,
      ]);
      if (signal?.aborted) return;
      if (runResult.status === "rejected") {
        setError(errorText(runResult.reason, label));
        setRuns([]);
      } else {
        const parsed = workspaceSchema.safeParse(runResult.value);
        if (!parsed.success) {
          setError(
            label(
              "The server returned an unsupported FX workflow response.",
              "أعاد الخادم بيانات غير متوافقة لمسار العملات.",
            ),
          );
          setRuns([]);
        } else {
          setRuns(parsed.data.runs);
        }
      }
      const cashData =
        cashResult.status === "fulfilled"
          ? treasurySchema.safeParse(cashResult.value)
          : null;
      const accountData =
        accountResult.status === "fulfilled"
          ? chartSchema.safeParse(accountResult.value)
          : null;
      setCashAccounts(cashData?.success ? cashData.data.cash_accounts : []);
      setAccounts(
        accountData?.success
          ? accountData.data.accounts.filter((a) => a.active && a.postable)
          : [],
      );
      setLoading(false);
    },
    [scope, token, label],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, revision, scopeKey]);

  const gainAccounts = accounts.filter(
    (account) => account.category === "REVENUE",
  );
  const lossAccounts = accounts.filter(
    (account) => account.category === "EXPENSE",
  );

  async function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || lock.current) return;
    const form = new FormData(event.currentTarget);
    try {
      const args = fxPrepareArgs({
        cashAccountId: String(form.get("cash_account") ?? ""),
        asOf: String(form.get("as_of") ?? ""),
        gainAccountId: String(form.get("gain_account") ?? ""),
        lossAccountId: String(form.get("loss_account") ?? ""),
      });
      lock.current = true;
      setBusy(true);
      setNotice(null);
      await callRpc(
        "bmk_prepare_fx_revaluation",
        scopedArgs("bmk_prepare_fx_revaluation", scope, args),
        token,
      );
      setNotice({
        ok: true,
        text: label(
          "Run prepared from posted GL exposure. Approval and posting are separate server-controlled actions.",
          "أُعدّ التشغيل من تعرض الأستاذ المرحّل؛ وتظل الموافقة والترحيل عمليتين منفصلتين يضبطهما الخادم.",
        ),
      });
      setRevision((n) => n + 1);
    } catch (reason) {
      setNotice({ ok: false, text: errorText(reason, label) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function act(run: Run, action: FxRevaluationAction, reason = "") {
    if (busy || lock.current) return;
    try {
      const args = fxActionArgs({ runId: run.id, action, reason });
      lock.current = true;
      setBusy(true);
      setNotice(null);
      const result = await callRpc<{
        status: string;
        journal_id: string | null;
        difference: string;
      }>(
        "bmk_fx_revaluation_action",
        scopedArgs("bmk_fx_revaluation_action", scope, args),
        token,
      );
      setNotice({
        ok: true,
        text: label(
          `Server accepted ${action}; resulting status: ${result.status}.`,
          `قبل الخادم الإجراء؛ الحالة الناتجة: ${result.status}.`,
        ),
      });
      setRevision((n) => n + 1);
    } catch (reason) {
      setNotice({ ok: false, text: errorText(reason, label) });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const accountField = (
    name: string,
    caption: string,
    options: typeof accounts,
    category: string,
  ) => (
    <label className="grid min-w-0 gap-1 text-sm" key={name}>
      <span>{caption}</span>
      {options.length ? (
        <select
          name={name}
          required
          className="min-h-10 rounded-md border bg-background px-3"
          defaultValue=""
        >
          <option value="">{label("Select account", "اختر الحساب")}</option>
          {options.map((account) => (
            <option key={account.id} value={account.id}>
              {account.code} — {account.name}
            </option>
          ))}
        </select>
      ) : (
        <Input
          name={name}
          required
          dir="ltr"
          placeholder={label(
            `Postable ${category} account UUID`,
            `معرف حساب ${category} القابل للترحيل`,
          )}
        />
      )}
    </label>
  );

  return (
    <section
      className="grid min-w-0 gap-4"
      aria-labelledby="fx-revaluation-title"
    >
      <header className="grid gap-1">
        <h2 id="fx-revaluation-title" className="text-xl font-semibold">
          {label(
            "Foreign exchange revaluation",
            "إعادة تقييم العملات الأجنبية",
          )}
        </h2>
        <p className="text-sm text-muted-foreground">
          {label(
            "Creates a controlled period-end run from posted GL cash exposure and the dated direct closing rate. AR/AP open items are not included.",
            "ينشئ تشغيلًا مضبوطًا لنهاية الفترة من تعرض النقد المرحّل ومعدل الإقفال المباشر بتاريخ التقرير. لا يشمل البنود المفتوحة للذمم المدينة أو الدائنة.",
          )}
        </p>
      </header>

      <form
        className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-4"
        onSubmit={prepare}
      >
        <label className="grid min-w-0 gap-1 text-sm">
          <span>
            {label("Foreign-currency cash account", "حساب النقد الأجنبي")}
          </span>
          {cashAccounts.length ? (
            <select
              name="cash_account"
              required
              className="min-h-10 rounded-md border bg-background px-3"
              defaultValue=""
            >
              <option value="">
                {label("Select cash account", "اختر حساب النقد")}
              </option>
              {cashAccounts
                .filter((cash) => cash.currency)
                .map((cash) => (
                  <option key={cash.id} value={cash.id}>
                    {cash.code} — {cash.name} ({cash.currency})
                  </option>
                ))}
            </select>
          ) : (
            <Input
              name="cash_account"
              required
              dir="ltr"
              placeholder={label("Cash account UUID", "معرف حساب النقد")}
            />
          )}
        </label>
        <label className="grid min-w-0 gap-1 text-sm">
          <span>{label("Reporting period end", "نهاية الفترة المالية")}</span>
          <Input name="as_of" type="date" required />
        </label>
        {accountField(
          "gain_account",
          label("FX gain account", "حساب أرباح العملة"),
          gainAccounts,
          "revenue",
        )}
        {accountField(
          "loss_account",
          label("FX loss account", "حساب خسائر العملة"),
          lossAccounts,
          "expense",
        )}
        <div className="sm:col-span-2 xl:col-span-4">
          <Button type="submit" disabled={busy}>
            {busy
              ? label("Working…", "جارٍ التنفيذ…")
              : label("Prepare revaluation", "إعداد إعادة التقييم")}
          </Button>
        </div>
      </form>

      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`rounded-lg border p-3 text-sm ${notice.ok ? "text-foreground" : "text-destructive"}`}
        >
          {notice.text}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {loading ? (
        <p aria-busy="true" className="text-sm text-muted-foreground">
          {label("Loading FX runs…", "جارٍ تحميل عمليات إعادة التقييم…")}
        </p>
      ) : runs.length === 0 ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          {label(
            "No revaluation runs for this company.",
            "لا توجد عمليات إعادة تقييم لهذه الشركة.",
          )}
        </p>
      ) : (
        <div className="grid gap-3">
          {runs.map((run) => (
            <article
              key={run.id}
              className="grid min-w-0 gap-3 rounded-xl border bg-card p-4"
            >
              <header className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">
                  <bdi dir="ltr">{run.display_code}</bdi> ·{" "}
                  <bdi dir="ltr">{run.currency}</bdi> ·{" "}
                  <bdi dir="ltr">{run.as_of}</bdi>
                </h3>
                <span className="rounded-full border px-2 py-1 text-xs">
                  {run.status}
                </span>
              </header>
              <dl className="grid min-w-0 gap-2 text-sm sm:grid-cols-2 xl:grid-cols-4">
                {(
                  [
                    ["rate", "Closing rate", "معدل الإقفال"],
                    ["foreign_balance", "Foreign balance", "الرصيد الأجنبي"],
                    ["carrying_amount", "Carrying amount", "القيمة الدفترية"],
                    ["target_amount", "Target amount", "القيمة المستهدفة"],
                    ["difference", "Gain / (loss)", "ربح / (خسارة)"],
                  ] as const
                ).map(([key, en, ar]) => (
                  <div key={key} className="min-w-0 rounded-md bg-muted/40 p-2">
                    <dt className="text-xs text-muted-foreground">
                      {label(en, ar)}
                    </dt>
                    <dd className="break-all font-mono">
                      <bdi dir="ltr">{run[key]}</bdi>
                    </dd>
                  </div>
                ))}
              </dl>
              {run.journal_id && (
                <p className="text-xs text-muted-foreground">
                  {label("Journal", "القيد")}:{" "}
                  <bdi dir="ltr" className="font-mono">
                    {run.journal_id}
                  </bdi>
                </p>
              )}
              {run.status === "SUBMITTED" && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => void act(run, "approve")}
                  >
                    {label("Approve", "موافقة")}
                  </Button>
                  <CancelButton
                    disabled={busy}
                    arabic={arabic}
                    onCancel={(reason) => void act(run, "cancel", reason)}
                  />
                </div>
              )}
              {run.status === "APPROVED" && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => void act(run, "post")}
                  >
                    {label("Post", "ترحيل")}
                  </Button>
                  <CancelButton
                    disabled={busy}
                    arabic={arabic}
                    onCancel={(reason) => void act(run, "cancel", reason)}
                  />
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {!cashAccounts.length && (
        <p role="note" className="text-xs text-muted-foreground">
          {label(
            "Treasury account choices were not available to this role; enter the scoped account UUID. The server validates company, currency, permissions, posting accounts and rate.",
            "لم تتوفر قائمة حسابات الخزينة لهذه الصلاحية؛ أدخل معرف الحساب ضمن نطاق الشركة. يتحقق الخادم من الشركة والعملة والصلاحيات وحسابات الترحيل والمعدل.",
          )}
        </p>
      )}
    </section>
  );
}

function CancelButton({
  disabled,
  arabic,
  onCancel,
}: {
  disabled: boolean;
  arabic: boolean;
  onCancel: (reason: string) => void;
}) {
  const label = labeler(arabic);
  const [reason, setReason] = useState("");
  return (
    <div className="flex min-w-0 flex-1 flex-wrap gap-2">
      <Input
        aria-label={label("Cancellation reason", "سبب الإلغاء")}
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={500}
      />
      <Button
        type="button"
        variant="outline"
        disabled={disabled || !reason.trim()}
        onClick={() => onCancel(reason)}
      >
        {label("Cancel run", "إلغاء التشغيل")}
      </Button>
    </div>
  );
}
