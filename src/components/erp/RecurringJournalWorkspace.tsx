import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  recurringTemplateArgs,
  type RecurringFrequency,
  type RecurringLineInput,
} from "@/lib/bmk/recurringJournal";
import { callRpc, type Scope } from "@/lib/bmk/rpc";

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
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
});

const emptyLine = (): RecurringLineInput => ({ account_id: "", debit: "", credit: "" });
type Label = (en: string, ar: string) => string;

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
  const label = useCallback<Label>((en, ar) => (arabic ? ar : en), [arabic]);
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
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error ? cause.message : label("Request failed.", "تعذّر تنفيذ الطلب."),
          );
      });
    return () => controller.abort();
    // Scope identity is represented by scopeKey; the route remounts on a scope change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, reload, enabled, label]);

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
      setMessage(
        label(
          "Template saved. It will not post until a user runs it.",
          "حُفظ القالب. لن يُرحّل حتى يشغّله مستخدم.",
        ),
      );
      setReload((value) => value + 1);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : label("Request failed.", "تعذّر تنفيذ الطلب."),
      );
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
          {label("Recurring journal templates", "قوالب القيود المتكررة")}
        </h2>
        <p role="note" className="text-sm text-muted-foreground">
          {label(
            "This workspace is disabled until deployment evidence confirms migration 0034 is applied.",
            "مساحة العمل معطلة حتى تأكيد نشر الترحيل 0034.",
          )}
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
          {label("Retry", "إعادة المحاولة")}
        </Button>
      </div>
    );

  if (!workspace)
    return (
      <p aria-busy="true" className="text-sm text-muted-foreground">
        {label("Loading recurring journals…", "جارٍ تحميل القيود المتكررة…")}
      </p>
    );

  return (
    <section className="grid gap-4" aria-labelledby="recurring-title">
      <header className="grid gap-1">
        <h2 id="recurring-title" className="text-xl font-semibold">
          {label("Recurring journal templates", "قوالب القيود المتكررة")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {label(
            "Create and review balanced templates for the selected company. Posting stays disabled because the existing server run RPC posts immediately without a separate approval stage.",
            "أنشئ القوالب المتوازنة وراجعها للشركة المحددة. يظل الترحيل معطلاً لأن وظيفة الخادم الحالية ترحّل فوراً دون مرحلة اعتماد منفصلة.",
          )}
        </p>
      </header>

      <div className="grid gap-2 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">{label("Existing templates", "القوالب الحالية")}</h3>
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
                  {item.frequency} · {item.lines} {label("lines", "أسطر")} · {item.runs}{" "}
                  {label("runs", "مرات")}
                </span>
                <span className={item.active ? "text-foreground" : "text-muted-foreground"}>
                  {item.active ? label("Active", "نشط") : label("Inactive", "غير نشط")}
                </span>
                <span className="text-muted-foreground">
                  {label("Next run", "التشغيل التالي")}: {item.next_run ?? "—"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {label("No templates yet.", "لا توجد قوالب بعد.")}
          </p>
        )}
      </div>

      <form onSubmit={saveTemplate} className="grid gap-3 rounded-xl border bg-card p-4">
        <h3 className="font-semibold">{label("Create a template", "إنشاء قالب")}</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">
            {label("Code", "الرمز")}
            <Input
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
              maxLength={80}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Name", "الاسم")}
            <Input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={160}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Description", "الوصف")}
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
            />
          </label>
          <label className="grid gap-1 text-sm">
            {label("Frequency", "التكرار")}
            <select
              className="rounded-md border bg-background p-2"
              value={frequency}
              onChange={(event) => setFrequency(event.target.value as RecurringFrequency)}
            >
              <option value="MONTHLY">{label("Monthly", "شهري")}</option>
              <option value="QUARTERLY">{label("Quarterly", "ربع سنوي")}</option>
              <option value="YEARLY">{label("Yearly", "سنوي")}</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {label("Next run date", "تاريخ التشغيل التالي")}
            <Input
              type="date"
              required
              value={nextRun}
              onChange={(event) => setNextRun(event.target.value)}
            />
          </label>
        </div>

        <fieldset disabled={busy} className="grid gap-2">
          <legend className="text-sm font-medium">{label("Journal lines", "أسطر القيد")}</legend>
          {lines.map((line, index) => (
            <div
              key={index}
              className="grid gap-2 rounded-md border p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]"
            >
              <label className="grid gap-1 text-sm">
                {label("Leaf account", "حساب تفصيلي")}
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
                  <option value="">{label("Choose account…", "اختر حساباً…")}</option>
                  {workspace.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.code} — {account.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                {label("Debit", "مدين")}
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
                {label("Credit", "دائن")}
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
                  aria-label={label("Remove line", "حذف السطر")}
                  onClick={() => setLines((current) => current.filter((_, row) => row !== index))}
                >
                  {label("Remove", "حذف")}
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
            {label("Add line", "إضافة سطر")}
          </Button>
        </fieldset>
        <Button type="submit" disabled={busy || workspace.accounts.length === 0} className="w-fit">
          {busy ? label("Please wait…", "يرجى الانتظار…") : label("Save template", "حفظ القالب")}
        </Button>
      </form>

      <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground" role="note">
        {label(
          "Template posting is unavailable until the server provides approval and maker-checker controls. Saving a template does not create a journal.",
          "ترحيل القوالب غير متاح حتى يوفر الخادم اعتماداً وضوابط maker-checker. حفظ القالب لا ينشئ قيداً.",
        )}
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
