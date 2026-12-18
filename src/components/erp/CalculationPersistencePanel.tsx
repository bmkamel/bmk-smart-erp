import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  envelopeHash,
  idempotencyKey,
  validateEnvelope,
  type CalculationRunAction,
  type CalculationRunSummary,
  type CalculationSuite,
} from "@/lib/bmk/calculationPersistence";
import { callRpc, scopedArgs, type Scope } from "@/lib/bmk/rpc";

const persistenceApplied =
  import.meta.env["VITE_BMK_CALCULATION_PERSISTENCE_0077_APPLIED"] === "true";

type Workspace = {
  can_save: boolean;
  can_review: boolean;
  runs: CalculationRunSummary[];
};

/**
 * Durable save/review/approve panel shared by every calculation suite.
 * Until migration 0077 is applied through the owner-approved managed path
 * and verified live, the panel is honest: it offers a portable JSON
 * envelope (export/import) and never claims a server save happened.
 * Saving never posts a journal.
 */
export function CalculationPersistencePanel({
  suite,
  scope,
  token,
  arabic,
}: {
  suite: CalculationSuite;
  scope: Scope;
  token: string;
  arabic: boolean;
}) {
  const label = useCallback((en: string, ar: string) => (arabic ? ar : en), [arabic]);
  const [title, setTitle] = useState("");
  const [periodLabel, setPeriodLabel] = useState("");
  const [currency, setCurrency] = useState("");
  const [payloadText, setPayloadText] = useState("{}");
  const [resultText, setResultText] = useState("{}");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!persistenceApplied) return;
      try {
        const data = await callRpc<Workspace>(
          "bmk_calculation_runs_workspace",
          scopedArgs("bmk_calculation_runs_workspace", scope, {
            p_suite: suite,
          }),
          token,
          signal,
        );
        if (!signal?.aborted) setWorkspace(data);
      } catch (e) {
        if (!signal?.aborted)
          setMessage({
            ok: false,
            text: e instanceof Error ? e.message : label("Request failed.", "تعذّر تنفيذ الطلب."),
          });
      }
    },
    [label, scope, suite, token],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function buildEnvelope() {
    return validateEnvelope({
      schema: "bmk.calculation-run/v1",
      suite,
      title,
      periodLabel,
      currency,
      payload: JSON.parse(payloadText) as unknown,
      result: JSON.parse(resultText) as unknown,
    });
  }

  async function save() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const envelope = buildEnvelope();
      const hash = await envelopeHash(envelope);
      if (!persistenceApplied) {
        const blob = new Blob([JSON.stringify({ ...envelope, payload_hash: hash }, null, 2)], {
          type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${suite}-calculation-run.json`;
        a.click();
        URL.revokeObjectURL(url);
        setMessage({
          ok: true,
          text: label(
            "Portable envelope exported. Server persistence is not applied yet, so nothing was saved on the server.",
            "تم تصدير مظروف قابل للنقل. الحفظ على الخادم غير مطبق بعد، فلم يُحفظ شيء على الخادم.",
          ),
        });
        return;
      }
      await callRpc(
        "bmk_save_calculation_run",
        scopedArgs("bmk_save_calculation_run", scope, {
          p_id: null,
          p_suite: suite,
          p_title: envelope.title,
          p_period_label: envelope.periodLabel,
          p_currency: envelope.currency,
          p_payload: envelope.payload,
          p_result: envelope.result,
          p_payload_hash: hash,
          p_idempotency_key: idempotencyKey(scope, envelope, hash),
          p_expected_version: null,
        }),
        token,
      );
      setMessage({
        ok: true,
        text: label("Saved as a draft. Nothing was posted.", "تم الحفظ مسودة. لم يُرحَّل شيء."),
      });
      await load();
    } catch (e) {
      setMessage({
        ok: false,
        text: e instanceof Error ? e.message : label("Request failed.", "تعذّر تنفيذ الطلب."),
      });
    } finally {
      setBusy(false);
    }
  }

  async function transition(run: CalculationRunSummary, action: CalculationRunAction) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await callRpc(
        "bmk_transition_calculation_run",
        scopedArgs("bmk_transition_calculation_run", scope, {
          p_id: run.id,
          p_action: action,
          p_expected_version: run.version,
        }),
        token,
      );
      await load();
    } catch (e) {
      setMessage({
        ok: false,
        text: e instanceof Error ? e.message : label("Request failed.", "تعذّر تنفيذ الطلب."),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="grid gap-3 rounded-xl border bg-card p-4"
      aria-label={label("Durable calculation persistence", "الحفظ الدائم للحسابات")}
    >
      <h3 className="font-semibold">
        {label("Durable calculation persistence", "الحفظ الدائم للحسابات")}
      </h3>
      {!persistenceApplied && (
        <p role="note" className="text-sm text-muted-foreground">
          {label(
            "Server persistence (migration 0077) is prepared in code but not applied yet. Export a portable envelope now; server save, review and approval unlock after the managed application and live verification. Saving never posts a journal.",
            "الحفظ على الخادم (الترحيل 0077) معدّ في الكود ولم يُطبق بعد. صدّر مظروفاً قابلاً للنقل الآن؛ ويُفتح الحفظ والمراجعة والاعتماد على الخادم بعد التطبيق المدار والتحقق الحي. الحفظ لا يُرحّل قيداً أبداً.",
          )}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">
          {label("Title", "العنوان")}
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
        </label>
        <label className="grid gap-1 text-sm">
          {label("Period label", "وصف الفترة")}
          <Input
            value={periodLabel}
            onChange={(e) => setPeriodLabel(e.target.value)}
            maxLength={80}
          />
        </label>
        <label className="grid gap-1 text-sm">
          {label("Currency", "العملة")}
          <Input
            value={currency}
            onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            maxLength={3}
            dir="ltr"
          />
        </label>
        <label className="grid gap-1 text-sm">
          {label("Inputs (JSON object)", "المدخلات (كائن JSON)")}
          <textarea
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
            rows={4}
            dir="ltr"
            className="rounded-md border bg-background p-2 font-mono text-xs"
          />
        </label>
        <label className="grid gap-1 text-sm sm:col-span-2">
          {label("Result (JSON object)", "النتيجة (كائن JSON)")}
          <textarea
            value={resultText}
            onChange={(e) => setResultText(e.target.value)}
            rows={4}
            dir="ltr"
            className="rounded-md border bg-background p-2 font-mono text-xs"
          />
        </label>
      </div>
      <Button type="button" disabled={busy} onClick={() => void save()} className="w-fit">
        {persistenceApplied
          ? label("Save draft", "حفظ مسودة")
          : label("Export portable envelope", "تصدير مظروف قابل للنقل")}
      </Button>
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={message.ok ? "text-sm" : "text-sm text-destructive"}
        >
          {message.text}
        </p>
      )}
      {persistenceApplied && workspace && (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="px-3 py-2 text-start">{label("Title", "العنوان")}</th>
                <th className="px-3 py-2 text-start">{label("Period", "الفترة")}</th>
                <th className="px-3 py-2 text-start">{label("Status", "الحالة")}</th>
                <th className="px-3 py-2 text-start">{label("Version", "الإصدار")}</th>
                <th className="px-3 py-2 text-start">{label("Actions", "الإجراءات")}</th>
              </tr>
            </thead>
            <tbody>
              {workspace.runs.map((run) => (
                <tr key={run.id} className="border-t">
                  <td className="px-3 py-2">{run.title}</td>
                  <td className="px-3 py-2">{run.period_label || "—"}</td>
                  <td className="px-3 py-2">{run.status}</td>
                  <td className="px-3 py-2">{run.version}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      {run.status === "draft" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || !workspace.can_review}
                          onClick={() => void transition(run, "review")}
                        >
                          {label("Review", "مراجعة")}
                        </Button>
                      )}
                      {run.status === "reviewed" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || !workspace.can_review}
                          onClick={() => void transition(run, "approve")}
                        >
                          {label("Approve", "اعتماد")}
                        </Button>
                      )}
                      {run.status !== "archived" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy || !workspace.can_review}
                          onClick={() => void transition(run, "archive")}
                        >
                          {label("Archive", "أرشفة")}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {workspace.runs.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">
              {label("No saved runs yet.", "لا توجد حسابات محفوظة بعد.")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
