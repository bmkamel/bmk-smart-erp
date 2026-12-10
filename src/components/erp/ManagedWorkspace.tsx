import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const projectUrl = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const publicKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;
export const managedWorkspaceEnabled = Boolean(
  projectUrl && publicKey?.startsWith("sb_publishable_"),
);

const tokenShape = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
const scopeShape = z.object({
  tenant_id: z.uuid(),
  tenant_name: z.string(),
  group_name: z.string(),
  company_id: z.uuid(),
  company_name: z.string(),
  branch_id: z.uuid(),
  branch_name: z.string(),
});
const sessionShape = z.object({ display_name: z.string(), scopes: z.array(scopeShape) }).nullable();
const workspaceShape = z.object({
  can_create: z.boolean(),
  can_read_ledger: z.boolean(),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
  entries: z.array(
    z.object({
      id: z.uuid(),
      entry_date: z.string(),
      description: z.string(),
      status: z.string(),
      can_submit: z.boolean(),
      can_approve: z.boolean(),
      can_post: z.boolean(),
      reverses_id: z.uuid().nullable(),
      lines: z.array(
        z.object({
          line_no: z.number(),
          account_code: z.string(),
          account_name: z.string(),
          debit: z.string(),
          credit: z.string(),
        }),
      ),
    }),
  ),
  has_more: z.boolean(),
});

class WorkspaceResponseError extends Error {
  constructor(readonly status: number) {
    super("Workspace request failed");
  }
}

async function request(path: string, body: unknown, token?: string, signal?: AbortSignal) {
  if (!projectUrl || !publicKey?.startsWith("sb_publishable_")) throw new Error("Configuration");
  const origin = new URL(projectUrl);
  if (origin.protocol !== "https:" || origin.username || origin.password)
    throw new Error("Configuration");
  const response = await fetch(new URL(path, origin.origin), {
    method: "POST",
    redirect: "error",
    signal: signal ?? null,
    headers: {
      apikey: publicKey,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new WorkspaceResponseError(response.status);
  return response.status === 204 ? null : ((await response.json()) as unknown);
}

type ActiveSession = {
  token: string;
  expiresAt: number;
  workspace: NonNullable<z.infer<typeof sessionShape>>;
};

export function ManagedWorkspace() {
  const [arabic, setArabic] = useState(false);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [scopeIndex, setScopeIndex] = useState(0);
  const [view, setView] = useState<
    "journal" | "masterdata" | "partners" | "ar" | "ap" | "treasury"
  >("journal");
  const [error, setError] = useState<"signin" | "expired" | null>(null);
  const [busy, setBusy] = useState(false);
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    document.documentElement.lang = arabic ? "ar" : "en";
    document.documentElement.dir = arabic ? "rtl" : "ltr";
  }, [arabic]);

  useEffect(() => {
    if (!session) return;
    const expiry = window.setTimeout(
      () => {
        setSession(null);
        setError("expired");
      },
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => window.clearTimeout(expiry);
  }, [session]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError(null);
    try {
      const issued = tokenShape.parse(
        await request("/auth/v1/token?grant_type=password", {
          email: String(fields.get("email")).trim(),
          password: String(fields.get("password")),
        }),
      );
      const expiresAt = Date.now() + issued.expires_in * 1000;
      const workspace = sessionShape.parse(
        await request("/rest/v1/rpc/bmk_session", {}, issued.access_token),
      );
      setScopeIndex(0);
      setSession({
        token: issued.access_token,
        expiresAt,
        workspace: workspace ?? { display_name: "", scopes: [] },
      });
    } catch {
      setError("signin");
    } finally {
      form.reset();
      setBusy(false);
    }
  }

  function signOut() {
    if (session)
      void request("/auth/v1/logout?scope=local", {}, session.token).catch(() => undefined);
    setSession(null);
    setError(null);
  }

  const activeScope = session?.workspace.scopes[scopeIndex];
  return (
    <main className="mx-auto grid min-h-screen max-w-5xl content-start gap-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold" dir="ltr">
          BMK Smart ERP
        </h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setArabic(!arabic)}>
            {label("العربية", "English")}
          </Button>
          {session && (
            <Button variant="outline" onClick={signOut}>
              {label("Sign out", "تسجيل الخروج")}
            </Button>
          )}
        </div>
      </header>
      {!session ? (
        <form
          onSubmit={signIn}
          className="mx-auto grid w-full max-w-sm gap-4 rounded-xl border bg-card p-6"
        >
          <h2 className="text-xl font-semibold">{label("Sign in", "تسجيل الدخول")}</h2>
          <label>
            {label("Email address", "البريد الإلكتروني")}
            <Input name="email" type="email" autoComplete="username" required dir="ltr" />
          </label>
          <label>
            {label("Password", "كلمة المرور")}
            <Input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              dir="ltr"
            />
          </label>
          {error && (
            <p role="alert">
              {error === "expired"
                ? label("Your session expired. Sign in again.", "انتهت الجلسة. سجّل الدخول مجددًا.")
                : label("Sign-in was unsuccessful.", "تعذّر تسجيل الدخول.")}
            </p>
          )}
          <Button disabled={busy}>
            {busy ? label("Signing in…", "جارٍ تسجيل الدخول…") : label("Continue", "متابعة")}
          </Button>
        </form>
      ) : activeScope ? (
        <>
          <label className="grid gap-2">
            {label("Company and branch", "الشركة والفرع")}
            <select
              className="w-full rounded-md border bg-card p-2"
              value={scopeIndex}
              onChange={(event) => setScopeIndex(Number(event.target.value))}
            >
              {session.workspace.scopes.map((scope, index) => (
                <option key={scope.branch_id + scope.company_id + scope.tenant_id} value={index}>
                  {[
                    scope.tenant_name,
                    scope.group_name,
                    scope.company_name,
                    scope.branch_name,
                  ].join(" / ")}
                </option>
              ))}
            </select>
          </label>
          <nav className="flex flex-wrap gap-2">
            <Button
              variant={view === "journal" ? "default" : "outline"}
              onClick={() => setView("journal")}
            >
              {label("Journal entries", "القيود المحاسبية")}
            </Button>
            <Button
              variant={view === "masterdata" ? "default" : "outline"}
              onClick={() => setView("masterdata")}
            >
              {label("Master data", "البيانات الرئيسية")}
            </Button>
            <Button
              variant={view === "partners" ? "default" : "outline"}
              onClick={() => setView("partners")}
            >
              {label("Partners", "الشركاء")}
            </Button>
            <Button variant={view === "ar" ? "default" : "outline"} onClick={() => setView("ar")}>
              {label("Receivables", "الذمم المدينة")}
            </Button>
            <Button variant={view === "ap" ? "default" : "outline"} onClick={() => setView("ap")}>
              {label("Payables", "الذمم الدائنة")}
            </Button>
            <Button
              variant={view === "treasury" ? "default" : "outline"}
              onClick={() => setView("treasury")}
            >
              {label("Treasury", "الخزينة")}
            </Button>
          </nav>
          {view === "journal" && (
            <JournalList
              key={activeScope.tenant_id + activeScope.company_id + activeScope.branch_id}
              scope={activeScope}
              token={session.token}
              arabic={arabic}
            />
          )}
          {view === "masterdata" && (
            <MasterData
              key={"md" + activeScope.tenant_id + activeScope.company_id + activeScope.branch_id}
              scope={activeScope}
              token={session.token}
              arabic={arabic}
            />
          )}
          {view === "partners" && (
            <Partners
              key={"pt" + activeScope.tenant_id + activeScope.company_id + activeScope.branch_id}
              scope={activeScope}
              token={session.token}
              arabic={arabic}
            />
          )}
          {view === "ar" && (
            <Receivables
              key={"ar" + activeScope.tenant_id + activeScope.company_id + activeScope.branch_id}
              scope={activeScope}
              token={session.token}
              arabic={arabic}
            />
          )}
          {view === "ap" && (
            <Payables
              key={"ap" + activeScope.tenant_id + activeScope.company_id + activeScope.branch_id}
              scope={activeScope}
              token={session.token}
              arabic={arabic}
            />
          )}
          {view === "treasury" && (
            <Treasury
              key={"tr" + activeScope.tenant_id + activeScope.company_id + activeScope.branch_id}
              scope={activeScope}
              token={session.token}
              arabic={arabic}
            />
          )}
        </>
      ) : (
        <Onboarding
          token={session.token}
          arabic={arabic}
          onDone={(scopes) => {
            setScopeIndex(0);
            setSession({ ...session, workspace: { ...session.workspace, scopes } });
          }}
        />
      )}
    </main>
  );
}

function Onboarding({
  token,
  arabic,
  onDone,
}: {
  token: string;
  arabic: boolean;
  onDone: (scopes: z.infer<typeof scopeShape>[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const label = (en: string, ar: string) => (arabic ? ar : en);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("company")).trim();
    const currency = String(fields.get("currency") || "AED")
      .trim()
      .toUpperCase();
    const suffix = Date.now().toString(36).toUpperCase().slice(-5);
    setBusy(true);
    setError(false);
    try {
      await request(
        "/rest/v1/rpc/bmk_provision_company",
        {
          tenant_code: "T-" + suffix,
          tenant_name: name,
          group_code: "G-" + suffix,
          group_name: name,
          company_code: "C-" + suffix,
          company_name: name,
          base_currency: currency,
          branch_code: "B-" + suffix,
          branch_name: label("Head Office", "المقر الرئيسي"),
          display_name: name,
        },
        token,
      );
      const refreshed = sessionShape.parse(await request("/rest/v1/rpc/bmk_session", {}, token));
      const scopes = refreshed?.scopes ?? [];
      const created = scopes[scopes.length - 1] ?? scopes[0];
      if (created) {
        const ctx = { t: created.tenant_id, c: created.company_id };
        await request("/rest/v1/rpc/bmk_seed_accounts", ctx, token);
        const year = new Date().getFullYear();
        await request(
          "/rest/v1/rpc/bmk_setup_fiscal_year",
          { ...ctx, year_code: String(year), starts_on: `${year}-01-01`, ends_on: `${year}-12-31` },
          token,
        );
      }
      onDone(scopes);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mx-auto grid w-full max-w-sm gap-4 rounded-xl border bg-card p-6"
    >
      <h2 className="text-xl font-semibold">{label("Create your company", "أنشئ شركتك")}</h2>
      <p className="text-sm text-muted-foreground">
        {label(
          "Set up a tenant, company, chart of accounts and fiscal year to start.",
          "تهيئة مستأجر وشركة ودليل حسابات وسنة مالية للبدء.",
        )}
      </p>
      <label>
        {label("Company name", "اسم الشركة")}
        <Input name="company" required />
      </label>
      <label>
        {label("Base currency", "العملة الأساسية")}
        <Input name="currency" defaultValue="AED" dir="ltr" maxLength={3} />
      </label>
      {error && (
        <p role="alert">
          {label("Could not create the company. Try again.", "تعذّر إنشاء الشركة. حاول مجددًا.")}
        </p>
      )}
      <Button disabled={busy}>
        {busy ? label("Creating…", "جارٍ الإنشاء…") : label("Create", "إنشاء")}
      </Button>
    </form>
  );
}

function JournalList({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [workspace, setWorkspace] = useState<z.infer<typeof workspaceShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [period, setPeriod] = useState("");
  const [revision, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failedAction, setFailedAction] = useState(false);
  const [form, setForm] = useState<{ original?: string; requestId: string } | null>(null);
  const [report, setReport] = useState<{ title: string; ledger: boolean; rows: string[][] } | null>(
    null,
  );
  const [reportPending, setReportPending] = useState(false);
  const { tenant_id, company_id, branch_id } = scope;
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request(
      "/rest/v1/rpc/bmk_journal_workspace",
      {
        t: tenant_id,
        c: company_id,
        b: branch_id,
        period: period || null,
      },
      token,
      controller.signal,
    )
      .then((data) => {
        if (!controller.signal.aborted) setWorkspace(workspaceShape.parse(data));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            error instanceof WorkspaceResponseError && error.status === 403 ? "denied" : "load",
          );
        }
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, period, revision]);

  const context = { t: tenant_id, c: company_id, b: branch_id };

  async function applyJournal(rpc: string, values: Record<string, unknown>) {
    if (pending) return;
    setPending(true);
    setFailedAction(false);
    try {
      await request(`/rest/v1/rpc/${rpc}`, { ...context, ...values }, token);
      setWorkspace(null);
      setForm(null);
      setReport(null);
      refresh((value) => value + 1);
    } catch {
      setFailedAction(true);
    } finally {
      setPending(false);
    }
  }

  async function readReport(kind: "ledger" | "trial") {
    if (!period || reportPending) return;
    setFailedAction(false);
    setReport(null);
    setReportPending(true);
    try {
      const ledger = kind === "ledger";
      const path = ledger ? "bmk_general_ledger" : "bmk_trial_balance";
      const amount = z.union([z.string(), z.number()]).transform(String);
      const data = await request(`/rest/v1/rpc/${path}`, { ...context, period }, token);
      const account = { account_code: z.string(), account_name: z.string() };
      const rows = ledger
        ? z
            .array(z.object({ ...account, entry_date: z.string(), debit: amount, credit: amount }))
            .parse(data)
            .map((line) => [
              line.entry_date,
              line.account_code,
              line.account_name,
              line.debit,
              line.credit,
            ])
        : z
            .array(z.object({ ...account, total_debit: amount, total_credit: amount }))
            .parse(data)
            .map((line) => [
              line.account_code,
              line.account_name,
              line.total_debit,
              line.total_credit,
            ]);
      setReport({
        ledger,
        title: ledger
          ? label("General ledger", "دفتر الأستاذ")
          : label("Trial balance movements", "حركة ميزان المراجعة"),
        rows,
      });
    } catch {
      setFailedAction(true);
    } finally {
      setReportPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label(
              "Journal permissions are required for this branch.",
              "يلزم تعيين صلاحية القيود لهذا الفرع.",
            )
          : label("Journal entries could not be loaded.", "تعذّر تحميل القيود.")}
      </p>
    );

  return (
    <section className="grid gap-4" aria-busy={!workspace}>
      <h2 className="text-xl font-semibold">{label("Journal entries", "القيود المحاسبية")}</h2>
      {workspace && (
        <label className="grid gap-2">
          {label("Fiscal period", "الفترة المالية")}
          <select
            className="rounded-md border bg-card p-2"
            value={period}
            disabled={pending || reportPending}
            onChange={(event) => {
              setPeriod(event.target.value);
              setReport(null);
            }}
          >
            <option value="">{label("All periods", "كل الفترات")}</option>
            {workspace.periods.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code}
              </option>
            ))}
          </select>
        </label>
      )}
      {failedAction && (
        <p role="alert">
          {label(
            "The request failed. Check the period, access and journal amounts.",
            "تعذّر تنفيذ الطلب. تحقق من الفترة والصلاحيات ومبالغ القيد.",
          )}
        </p>
      )}
      {workspace?.can_create && !form && (
        <Button
          type="button"
          disabled={pending || reportPending}
          onClick={() => setForm({ requestId: crypto.randomUUID() })}
        >
          {label("New journal", "قيد جديد")}
        </Button>
      )}
      {workspace && form && (
        <JournalForm
          key={form.requestId}
          workspace={workspace}
          arabic={arabic}
          original={form.original}
          busy={pending}
          onCancel={() => setForm(null)}
          onSave={(values) =>
            void applyJournal(form.original ? "bmk_create_reversal" : "bmk_create_journal", {
              ...values,
              request_id: form.requestId,
            })
          }
        />
      )}
      {workspace?.can_read_ledger && period && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={reportPending || pending}
            onClick={() => void readReport("ledger")}
          >
            {label("General ledger", "دفتر الأستاذ")}
          </Button>
          <Button
            variant="outline"
            disabled={reportPending || pending}
            onClick={() => void readReport("trial")}
          >
            {label("Trial balance movements", "حركة ميزان المراجعة")}
          </Button>
        </div>
      )}
      {report && (
        <div className="overflow-x-auto">
          <table className="w-full border text-start">
            <caption className="p-2 text-start font-semibold">{report.title}</caption>
            <thead>
              <tr>
                {(report.ledger
                  ? [
                      label("Date", "التاريخ"),
                      label("Code", "الرمز"),
                      label("Account", "الحساب"),
                      label("Debit", "مدين"),
                      label("Credit", "دائن"),
                    ]
                  : [
                      label("Code", "الرمز"),
                      label("Account", "الحساب"),
                      label("Debit", "مدين"),
                      label("Credit", "دائن"),
                    ]
                ).map((heading) => (
                  <th scope="col" className="p-2 text-start" key={heading}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row, index) => (
                <tr className="border-t" key={index}>
                  {row.map((cell, column) => (
                    <td key={column} className="p-2">
                      <bdi>{cell}</bdi>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {report.rows.length === 0 && (
            <p>{label("No posted movements.", "لا توجد حركات مرحّلة.")}</p>
          )}
        </div>
      )}
      {workspace?.entries.length === 0 && (
        <p>{label("No entries in this scope.", "لا توجد قيود في هذا النطاق.")}</p>
      )}
      {workspace?.entries.map((entry) => (
        <details key={entry.id} className="rounded-lg border bg-card p-4">
          <summary>
            <bdi>{entry.entry_date}</bdi> · {entry.description} · <bdi>{entry.status}</bdi>
          </summary>
          <ul className="mt-3 grid gap-2">
            {entry.lines.map((line) => (
              <li key={line.line_no}>
                <bdi>{line.account_code}</bdi> {line.account_name} · {label("Debit", "مدين")}{" "}
                <bdi>{line.debit}</bdi>
                {" / "}
                {label("Credit", "دائن")} <bdi>{line.credit}</bdi>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                ["submit", entry.can_submit, label("Submit", "إرسال للمراجعة")],
                ["approve", entry.can_approve, label("Approve", "اعتماد")],
                ["post", entry.can_post, label("Post", "ترحيل")],
              ] as const
            )
              .filter(([, allowed]) => allowed)
              .map(([operation, , caption]) => (
                <Button
                  key={operation}
                  disabled={pending || reportPending}
                  onClick={() =>
                    void applyJournal("bmk_transition_journal", { entry_id: entry.id, operation })
                  }
                >
                  {caption}
                </Button>
              ))}
            {workspace.can_create && !form && entry.status === "POSTED" && !entry.reverses_id && (
              <Button
                variant="outline"
                disabled={pending || reportPending}
                onClick={() => setForm({ original: entry.id, requestId: crypto.randomUUID() })}
              >
                {label("Create reversal", "إنشاء قيد عكسي")}
              </Button>
            )}
          </div>
        </details>
      ))}
      {workspace?.has_more && (
        <p>
          {label(
            "Showing the latest 30 entries. Select a period to narrow the list.",
            "تُعرض أحدث 30 قيدًا. اختر فترة لتضييق نطاق القائمة.",
          )}
        </p>
      )}
    </section>
  );
}

function JournalForm({
  workspace,
  arabic,
  original,
  busy,
  onSave,
  onCancel,
}: {
  workspace: z.infer<typeof workspaceShape>;
  arabic: boolean;
  original: string | undefined;
  busy: boolean;
  onSave: (values: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const [lineCount, setLineCount] = useState(2);
  const label = (en: string, ar: string) => (arabic ? ar : en);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const common = { period: fields.get("period"), entry_day: fields.get("date") };
    const memo = String(fields.get("memo")).trim();
    if (original) {
      onSave({ ...common, original_id: original, reason: memo });
      return;
    }
    const lines = Array.from({ length: lineCount }, (_, index) => {
      const side = fields.get(`side-${index}`);
      const amount = String(fields.get(`amount-${index}`));
      return {
        account_id: fields.get(`account-${index}`),
        debit: side === "debit" ? amount : "0",
        credit: side === "credit" ? amount : "0",
      };
    });
    onSave({ ...common, memo, lines });
  }

  return (
    <form onSubmit={save} className="grid gap-4 rounded-lg border p-4">
      <h3 className="font-semibold">
        {original ? label("Reversal draft", "مسودة قيد عكسي") : label("Journal draft", "مسودة قيد")}
      </h3>
      <fieldset disabled={busy} className="grid gap-3">
        <label>
          {label("Open fiscal period", "الفترة المالية المفتوحة")}
          <select name="period" required className="block w-full rounded-md border bg-card p-2">
            <option value="">{label("Choose a period", "اختر الفترة")}</option>
            {workspace.periods
              .filter((item) => item.is_open)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code}
                </option>
              ))}
          </select>
        </label>
        <label>
          {label("Entry date", "تاريخ القيد")}
          <Input name="date" type="date" required />
        </label>
        <label>
          {original ? label("Reason", "سبب العكس") : label("Description", "البيان")}
          <Input name="memo" required />
        </label>
        {!original &&
          Array.from({ length: lineCount }, (_, index) => (
            <fieldset key={index} className="grid gap-2 rounded-md border p-2 sm:grid-cols-3">
              <legend>
                {label("Line", "السطر")} {index + 1}
              </legend>
              <label>
                {label("Account", "الحساب")}
                <select
                  required
                  name={`account-${index}`}
                  className="block w-full rounded-md border bg-card p-2"
                >
                  <option value="">{label("Choose an account", "اختر الحساب")}</option>
                  {workspace.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.code} · {account.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {label("Side", "الطرف")}
                <select
                  name={`side-${index}`}
                  defaultValue={index === 0 ? "debit" : "credit"}
                  className="block w-full rounded-md border bg-card p-2"
                >
                  <option value="debit">{label("Debit", "مدين")}</option>
                  <option value="credit">{label("Credit", "دائن")}</option>
                </select>
              </label>
              <label>
                {label("Amount", "المبلغ")}
                <Input
                  required
                  name={`amount-${index}`}
                  type="number"
                  min="0.000001"
                  step="0.000001"
                  dir="ltr"
                />
              </label>
            </fieldset>
          ))}
        <div className="flex flex-wrap gap-2">
          {!original && (
            <Button
              type="button"
              variant="outline"
              disabled={lineCount >= 500}
              onClick={() => setLineCount((count) => count + 1)}
            >
              {label("Add line", "إضافة سطر")}
            </Button>
          )}
          {!original && lineCount > 2 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setLineCount((count) => count - 1)}
            >
              {label("Remove last line", "حذف آخر سطر")}
            </Button>
          )}
          <Button type="submit">{label("Save draft", "حفظ المسودة")}</Button>
          <Button type="button" variant="outline" onClick={onCancel}>
            {label("Cancel", "إلغاء")}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

const masterShape = z.object({
  can_manage: z.boolean(),
  units: z.array(
    z.object({ id: z.uuid(), code: z.string(), name: z.string(), active: z.boolean() }),
  ),
  payment_terms: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      net_days: z.number(),
      active: z.boolean(),
    }),
  ),
  tax_codes: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      rate_percent: z.string(),
      active: z.boolean(),
    }),
  ),
  exchange_rates: z.array(
    z.object({
      id: z.uuid(),
      from_code: z.string(),
      to_code: z.string(),
      rate_date: z.string(),
      rate: z.string(),
    }),
  ),
  currencies: z.array(z.object({ code: z.string(), decimals: z.number() })),
});

function MasterData({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof masterShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id };
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request(
      "/rest/v1/rpc/bmk_masterdata_workspace",
      { t: tenant_id, c: company_id, b: branch_id },
      token,
      controller.signal,
    )
      .then((d) => {
        if (!controller.signal.aborted) setData(masterShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function save(rpc: string, values: Record<string, unknown>, form?: HTMLFormElement) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await request(`/rest/v1/rpc/${rpc}`, { ...ctx, ...values }, token);
      form?.reset();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Master data permission is required.", "يلزم صلاحية البيانات الرئيسية.")
          : label("Could not load master data.", "تعذّر تحميل البيانات الرئيسية.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const canManage = data.can_manage;
  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";

  return (
    <section className="grid gap-6">
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والصلاحية.",
          )}
        </p>
      )}

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Units of measure", "وحدات القياس")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
            </tr>
          </thead>
          <tbody>
            {data.units.map((u) => (
              <tr key={u.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{u.code}</bdi>
                </td>
                <td className={td}>{u.name}</td>
              </tr>
            ))}
            {data.units.length === 0 && (
              <tr>
                <td className={td} colSpan={2}>
                  {label("No units yet.", "لا توجد وحدات بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_unit",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-28"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Payment terms", "شروط الدفع")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Net days", "أيام السداد")}</th>
            </tr>
          </thead>
          <tbody>
            {data.payment_terms.map((p) => (
              <tr key={p.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{p.code}</bdi>
                </td>
                <td className={td}>{p.name}</td>
                <td className={td}>
                  <bdi dir="ltr">{p.net_days}</bdi>
                </td>
              </tr>
            ))}
            {data.payment_terms.length === 0 && (
              <tr>
                <td className={td} colSpan={3}>
                  {label("No payment terms yet.", "لا توجد شروط دفع بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_payment_term",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_net_days: Number(f.get("net_days") || 0),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-28"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Input
              name="net_days"
              type="number"
              min="0"
              placeholder={label("Net days", "أيام")}
              dir="ltr"
              className="w-24"
            />
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Tax codes", "رموز الضريبة")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Rate %", "النسبة %")}</th>
            </tr>
          </thead>
          <tbody>
            {data.tax_codes.map((x) => (
              <tr key={x.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{x.code}</bdi>
                </td>
                <td className={td}>{x.name}</td>
                <td className={td}>
                  <bdi dir="ltr">{x.rate_percent}</bdi>
                </td>
              </tr>
            ))}
            {data.tax_codes.length === 0 && (
              <tr>
                <td className={td} colSpan={3}>
                  {label("No tax codes yet.", "لا توجد رموز ضريبة بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_tax_code",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_rate: Number(f.get("rate") || 0),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-28"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Input
              name="rate"
              type="number"
              min="0"
              step="0.0001"
              placeholder="%"
              dir="ltr"
              className="w-24"
            />
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Exchange rates", "أسعار الصرف")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("From", "من")}</th>
              <th className={th}>{label("To", "إلى")}</th>
              <th className={th}>{label("Date", "التاريخ")}</th>
              <th className={th}>{label("Rate", "السعر")}</th>
            </tr>
          </thead>
          <tbody>
            {data.exchange_rates.map((e) => (
              <tr key={e.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{e.from_code}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{e.to_code}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{e.rate_date}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{e.rate}</bdi>
                </td>
              </tr>
            ))}
            {data.exchange_rates.length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  {label("No exchange rates yet.", "لا توجد أسعار صرف بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {canManage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_exchange_rate",
                {
                  p_from: String(f.get("from")),
                  p_to: String(f.get("to")),
                  p_date: String(f.get("date")),
                  p_rate: Number(f.get("rate") || 0),
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="from"
              required
              placeholder={label("From", "من")}
              dir="ltr"
              maxLength={3}
              className="w-20"
            />
            <Input
              name="to"
              required
              placeholder={label("To", "إلى")}
              dir="ltr"
              maxLength={3}
              className="w-20"
            />
            <Input name="date" type="date" required dir="ltr" />
            <Input
              name="rate"
              type="number"
              min="0"
              step="0.0000000001"
              required
              placeholder={label("Rate", "السعر")}
              dir="ltr"
              className="w-28"
            />
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>
    </section>
  );
}

const partnerShape = z.object({
  can_manage: z.boolean(),
  customers: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      tax_registration: z.string().nullable(),
      payment_term_id: z.uuid().nullable(),
      currency: z.string().nullable(),
      receivable_account_id: z.uuid().nullable(),
      active: z.boolean(),
    }),
  ),
  suppliers: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      tax_registration: z.string().nullable(),
      payment_term_id: z.uuid().nullable(),
      currency: z.string().nullable(),
      payable_account_id: z.uuid().nullable(),
      active: z.boolean(),
    }),
  ),
  payment_terms: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  currencies: z.array(z.object({ code: z.string() })),
});

function Partners({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof partnerShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id };
  const label = (en: string, ar: string) => (arabic ? ar : en);
  const nn = (v: FormDataEntryValue | null) => {
    const s = String(v ?? "");
    return s === "" ? null : s;
  };

  useEffect(() => {
    const controller = new AbortController();
    void request(
      "/rest/v1/rpc/bmk_partners_workspace",
      { t: tenant_id, c: company_id, b: branch_id },
      token,
      controller.signal,
    )
      .then((d) => {
        if (!controller.signal.aborted) setData(partnerShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function save(rpc: string, values: Record<string, unknown>, form: HTMLFormElement) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await request(`/rest/v1/rpc/${rpc}`, { ...ctx, ...values }, token);
      form.reset();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Partners permission is required.", "يلزم صلاحية الشركاء.")
          : label("Could not load partners.", "تعذّر تحميل الشركاء.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const selectCls = "h-9 rounded-md border bg-card px-2 text-sm";
  const termName = (id: string | null) => data.payment_terms.find((p) => p.id === id)?.code ?? "—";
  const acctName = (id: string | null) => {
    const a = data.accounts.find((x) => x.id === id);
    return a ? a.code : "—";
  };

  return (
    <section className="grid gap-6">
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والصلاحية.",
          )}
        </p>
      )}

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Customers", "العملاء")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Term", "الشرط")}</th>
              <th className={th}>{label("AR account", "حساب العملاء")}</th>
            </tr>
          </thead>
          <tbody>
            {data.customers.map((x) => (
              <tr key={x.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{x.code}</bdi>
                </td>
                <td className={td}>{x.name}</td>
                <td className={td}>
                  <bdi dir="ltr">{termName(x.payment_term_id)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{acctName(x.receivable_account_id)}</bdi>
                </td>
              </tr>
            ))}
            {data.customers.length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  {label("No customers yet.", "لا يوجد عملاء بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data.can_manage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_customer",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_tax: nn(f.get("tax")),
                  p_payment_term_id: nn(f.get("term")),
                  p_currency: nn(f.get("currency")),
                  p_receivable_account_id: nn(f.get("account")),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-24"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Input
              name="tax"
              placeholder={label("Tax reg.", "الرقم الضريبي")}
              dir="ltr"
              className="w-32"
            />
            <select name="term" className={selectCls} aria-label={label("Term", "الشرط")}>
              <option value="">{label("Term", "الشرط")}</option>
              {data.payment_terms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </select>
            <select
              name="account"
              className={selectCls}
              aria-label={label("AR account", "حساب العملاء")}
            >
              <option value="">{label("AR account", "حساب العملاء")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <select name="currency" className={selectCls} aria-label={label("Currency", "العملة")}>
              <option value="">{label("Currency", "العملة")}</option>
              {data.currencies.map((k) => (
                <option key={k.code} value={k.code}>
                  {k.code}
                </option>
              ))}
            </select>
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Suppliers", "الموردون")}</h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("Term", "الشرط")}</th>
              <th className={th}>{label("AP account", "حساب الموردين")}</th>
            </tr>
          </thead>
          <tbody>
            {data.suppliers.map((x) => (
              <tr key={x.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{x.code}</bdi>
                </td>
                <td className={td}>{x.name}</td>
                <td className={td}>
                  <bdi dir="ltr">{termName(x.payment_term_id)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{acctName(x.payable_account_id)}</bdi>
                </td>
              </tr>
            ))}
            {data.suppliers.length === 0 && (
              <tr>
                <td className={td} colSpan={4}>
                  {label("No suppliers yet.", "لا يوجد موردون بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data.can_manage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void save(
                "bmk_save_supplier",
                {
                  p_id: null,
                  p_code: String(f.get("code")),
                  p_name: String(f.get("name")),
                  p_tax: nn(f.get("tax")),
                  p_payment_term_id: nn(f.get("term")),
                  p_currency: nn(f.get("currency")),
                  p_payable_account_id: nn(f.get("account")),
                  p_active: true,
                },
                e.currentTarget,
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-24"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <Input
              name="tax"
              placeholder={label("Tax reg.", "الرقم الضريبي")}
              dir="ltr"
              className="w-32"
            />
            <select name="term" className={selectCls} aria-label={label("Term", "الشرط")}>
              <option value="">{label("Term", "الشرط")}</option>
              {data.payment_terms.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code}
                </option>
              ))}
            </select>
            <select
              name="account"
              className={selectCls}
              aria-label={label("AP account", "حساب الموردين")}
            >
              <option value="">{label("AP account", "حساب الموردين")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <select name="currency" className={selectCls} aria-label={label("Currency", "العملة")}>
              <option value="">{label("Currency", "العملة")}</option>
              {data.currencies.map((k) => (
                <option key={k.code} value={k.code}>
                  {k.code}
                </option>
              ))}
            </select>
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>
    </section>
  );
}

const arShape = z.object({
  can_manage: z.boolean(),
  can_post: z.boolean(),
  invoices: z.array(
    z.object({
      id: z.uuid(),
      invoice_number: z.string(),
      invoice_date: z.string(),
      customer_id: z.uuid(),
      currency: z.string().nullable(),
      status: z.string(),
      subtotal: z.string(),
      tax_amount: z.string(),
      total: z.string(),
      tax_account_id: z.uuid().nullable(),
      journal_id: z.uuid().nullable(),
      lines: z.array(
        z.object({
          line_no: z.number(),
          account_id: z.uuid(),
          description: z.string().nullable(),
          amount: z.string(),
        }),
      ),
    }),
  ),
  customers: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      receivable_account_id: z.uuid().nullable(),
    }),
  ),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
});

type ArLine = { account_id: string; description: string; amount: string };

function Receivables({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof arShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [lines, setLines] = useState<ArLine[]>([{ account_id: "", description: "", amount: "" }]);
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id, b: branch_id };
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_ar_workspace", ctx, token, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(arShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function act(fn: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await fn();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Receivables permission is required.", "يلزم صلاحية الذمم المدينة.")
          : label("Could not load receivables.", "تعذّر تحميل الذمم المدينة.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const selectCls = "h-9 rounded-md border bg-card px-2 text-sm";
  const customerName = (id: string) => {
    const x = data.customers.find((k) => k.id === id);
    return x ? `${x.code} · ${x.name}` : "—";
  };
  const fmt2 = (s: string) =>
    Number(s).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const setLine = (i: number, p: Partial<ArLine>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const used = lines.filter((l) => l.account_id && Number(l.amount) > 0);
    if (used.length === 0) {
      setFailed(true);
      return;
    }
    const taxAccount = String(f.get("tax_account") || "");
    void act(async () => {
      await request(
        "/rest/v1/rpc/bmk_save_ar_invoice",
        {
          ...ctx,
          p_id: null,
          p_customer_id: String(f.get("customer")),
          p_number: String(f.get("number")),
          p_date: String(f.get("date")),
          p_currency: String(f.get("currency") || "AED"),
          p_tax_account_id: taxAccount === "" ? null : taxAccount,
          p_tax_amount: Number(f.get("tax_amount") || 0),
          p_lines: used.map((l) => ({
            account_id: l.account_id,
            description: l.description,
            amount: Number(l.amount),
          })),
        },
        token,
      );
      setCreating(false);
      setLines([{ account_id: "", description: "", amount: "" }]);
    });
  }

  return (
    <section className="grid gap-4">
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values, period and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والفترة والصلاحية.",
          )}
        </p>
      )}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{label("Customer invoices", "فواتير العملاء")}</h3>
        {data.can_manage && (
          <Button variant={creating ? "outline" : "default"} onClick={() => setCreating(!creating)}>
            {creating ? label("Close", "إغلاق") : label("New invoice", "فاتورة جديدة")}
          </Button>
        )}
      </div>

      {creating && data.can_manage && (
        <form onSubmit={submit} className="grid gap-3 rounded-lg border p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              name="customer"
              required
              className={selectCls}
              aria-label={label("Customer", "العميل")}
            >
              <option value="">{label("Customer", "العميل")}</option>
              {data.customers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
            <Input
              name="number"
              required
              placeholder={label("Invoice no.", "رقم الفاتورة")}
              dir="ltr"
            />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="currency"
              defaultValue="AED"
              dir="ltr"
              maxLength={3}
              aria-label={label("Currency", "العملة")}
            />
          </div>
          <p className="text-sm font-medium text-muted-foreground">
            {label("Revenue lines", "سطور الإيراد")}
          </p>
          {lines.map((l, i) => (
            <div
              key={i}
              className="grid grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto] gap-2"
            >
              <select
                className={selectCls}
                aria-label={label("Account", "الحساب") + " " + (i + 1)}
                value={l.account_id}
                onChange={(e) => setLine(i, { account_id: e.target.value })}
              >
                <option value="">{label("Account", "الحساب")}</option>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </select>
              <Input
                placeholder={label("Description", "البيان")}
                value={l.description}
                onChange={(e) => setLine(i, { description: e.target.value })}
              />
              <Input
                type="number"
                min="0"
                step="0.0001"
                dir="ltr"
                placeholder={label("Amount", "المبلغ")}
                value={l.amount}
                onChange={(e) => setLine(i, { amount: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                disabled={lines.length <= 1}
                onClick={() => setLines(lines.filter((_, j) => j !== i))}
              >
                ×
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLines([...lines, { account_id: "", description: "", amount: "" }])}
            >
              {label("Add line", "إضافة سطر")}
            </Button>
            <select
              name="tax_account"
              className={selectCls}
              aria-label={label("Tax account", "حساب الضريبة")}
            >
              <option value="">{label("Tax account", "حساب الضريبة")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Input
              name="tax_amount"
              type="number"
              min="0"
              step="0.0001"
              dir="ltr"
              defaultValue="0"
              className="w-28"
              aria-label={label("Tax amount", "مبلغ الضريبة")}
            />
            <Button type="submit" disabled={pending}>
              {label("Save draft", "حفظ المسودة")}
            </Button>
          </div>
        </form>
      )}

      <table className="w-full border text-sm">
        <thead>
          <tr>
            <th className={th}>{label("No.", "الرقم")}</th>
            <th className={th}>{label("Date", "التاريخ")}</th>
            <th className={th}>{label("Customer", "العميل")}</th>
            <th className={th}>{label("Total", "الإجمالي")}</th>
            <th className={th}>{label("Status", "الحالة")}</th>
            <th className={th}></th>
          </tr>
        </thead>
        <tbody>
          {data.invoices.map((inv) => (
            <tr key={inv.id} className="border-t">
              <td className={td}>
                <bdi dir="ltr">{inv.invoice_number}</bdi>
              </td>
              <td className={td}>
                <bdi dir="ltr">{inv.invoice_date}</bdi>
              </td>
              <td className={td}>{customerName(inv.customer_id)}</td>
              <td className={td}>
                <bdi dir="ltr">
                  {fmt2(inv.total)} {inv.currency}
                </bdi>
              </td>
              <td className={td}>
                <bdi dir="ltr">{inv.status}</bdi>
                {inv.journal_id ? " ✓" : ""}
              </td>
              <td className={td}>
                {data.can_post && inv.status === "DRAFT" && (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      void act(() =>
                        request(
                          "/rest/v1/rpc/bmk_post_ar_invoice",
                          { ...ctx, p_invoice_id: inv.id },
                          token,
                        ),
                      )
                    }
                  >
                    {label("Post", "ترحيل")}
                  </Button>
                )}
              </td>
            </tr>
          ))}
          {data.invoices.length === 0 && (
            <tr>
              <td className={td} colSpan={6}>
                {label("No invoices yet.", "لا توجد فواتير بعد.")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

const apShape = z.object({
  can_manage: z.boolean(),
  can_post: z.boolean(),
  invoices: z.array(
    z.object({
      id: z.uuid(),
      invoice_number: z.string(),
      invoice_date: z.string(),
      supplier_id: z.uuid(),
      currency: z.string().nullable(),
      status: z.string(),
      subtotal: z.string(),
      tax_amount: z.string(),
      total: z.string(),
      tax_account_id: z.uuid().nullable(),
      journal_id: z.uuid().nullable(),
      lines: z.array(
        z.object({
          line_no: z.number(),
          account_id: z.uuid(),
          description: z.string().nullable(),
          amount: z.string(),
        }),
      ),
    }),
  ),
  suppliers: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      payable_account_id: z.uuid().nullable(),
    }),
  ),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
});

function Payables({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof apShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [lines, setLines] = useState<ArLine[]>([{ account_id: "", description: "", amount: "" }]);
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id, b: branch_id };
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_ap_workspace", ctx, token, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(apShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function act(fn: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await fn();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Payables permission is required.", "يلزم صلاحية الذمم الدائنة.")
          : label("Could not load payables.", "تعذّر تحميل الذمم الدائنة.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const selectCls = "h-9 rounded-md border bg-card px-2 text-sm";
  const supplierName = (id: string) => {
    const x = data.suppliers.find((k) => k.id === id);
    return x ? `${x.code} · ${x.name}` : "—";
  };
  const fmt2 = (s: string) =>
    Number(s).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const setLine = (i: number, p: Partial<ArLine>) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const used = lines.filter((l) => l.account_id && Number(l.amount) > 0);
    if (used.length === 0) {
      setFailed(true);
      return;
    }
    const taxAccount = String(f.get("tax_account") || "");
    void act(async () => {
      await request(
        "/rest/v1/rpc/bmk_save_ap_invoice",
        {
          ...ctx,
          p_id: null,
          p_supplier_id: String(f.get("supplier")),
          p_number: String(f.get("number")),
          p_date: String(f.get("date")),
          p_currency: String(f.get("currency") || "AED"),
          p_tax_account_id: taxAccount === "" ? null : taxAccount,
          p_tax_amount: Number(f.get("tax_amount") || 0),
          p_lines: used.map((l) => ({
            account_id: l.account_id,
            description: l.description,
            amount: Number(l.amount),
          })),
        },
        token,
      );
      setCreating(false);
      setLines([{ account_id: "", description: "", amount: "" }]);
    });
  }

  return (
    <section className="grid gap-4">
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values, period and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والفترة والصلاحية.",
          )}
        </p>
      )}
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{label("Supplier invoices", "فواتير الموردين")}</h3>
        {data.can_manage && (
          <Button variant={creating ? "outline" : "default"} onClick={() => setCreating(!creating)}>
            {creating ? label("Close", "إغلاق") : label("New invoice", "فاتورة جديدة")}
          </Button>
        )}
      </div>

      {creating && data.can_manage && (
        <form onSubmit={submit} className="grid gap-3 rounded-lg border p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              name="supplier"
              required
              className={selectCls}
              aria-label={label("Supplier", "المورّد")}
            >
              <option value="">{label("Supplier", "المورّد")}</option>
              {data.suppliers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
            <Input
              name="number"
              required
              placeholder={label("Invoice no.", "رقم الفاتورة")}
              dir="ltr"
            />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="currency"
              defaultValue="AED"
              dir="ltr"
              maxLength={3}
              aria-label={label("Currency", "العملة")}
            />
          </div>
          <p className="text-sm font-medium text-muted-foreground">
            {label("Expense lines", "سطور المصروف")}
          </p>
          {lines.map((l, i) => (
            <div
              key={i}
              className="grid grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_auto] gap-2"
            >
              <select
                className={selectCls}
                aria-label={label("Account", "الحساب") + " " + (i + 1)}
                value={l.account_id}
                onChange={(e) => setLine(i, { account_id: e.target.value })}
              >
                <option value="">{label("Account", "الحساب")}</option>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} · {a.name}
                  </option>
                ))}
              </select>
              <Input
                placeholder={label("Description", "البيان")}
                value={l.description}
                onChange={(e) => setLine(i, { description: e.target.value })}
              />
              <Input
                type="number"
                min="0"
                step="0.0001"
                dir="ltr"
                placeholder={label("Amount", "المبلغ")}
                value={l.amount}
                onChange={(e) => setLine(i, { amount: e.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                disabled={lines.length <= 1}
                onClick={() => setLines(lines.filter((_, j) => j !== i))}
              >
                ×
              </Button>
            </div>
          ))}
          <div className="flex flex-wrap items-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLines([...lines, { account_id: "", description: "", amount: "" }])}
            >
              {label("Add line", "إضافة سطر")}
            </Button>
            <select
              name="tax_account"
              className={selectCls}
              aria-label={label("Tax account", "حساب الضريبة")}
            >
              <option value="">{label("Tax account", "حساب الضريبة")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Input
              name="tax_amount"
              type="number"
              min="0"
              step="0.0001"
              dir="ltr"
              defaultValue="0"
              className="w-28"
              aria-label={label("Tax amount", "مبلغ الضريبة")}
            />
            <Button type="submit" disabled={pending}>
              {label("Save draft", "حفظ المسودة")}
            </Button>
          </div>
        </form>
      )}

      <table className="w-full border text-sm">
        <thead>
          <tr>
            <th className={th}>{label("No.", "الرقم")}</th>
            <th className={th}>{label("Date", "التاريخ")}</th>
            <th className={th}>{label("Supplier", "المورّد")}</th>
            <th className={th}>{label("Total", "الإجمالي")}</th>
            <th className={th}>{label("Status", "الحالة")}</th>
            <th className={th}></th>
          </tr>
        </thead>
        <tbody>
          {data.invoices.map((inv) => (
            <tr key={inv.id} className="border-t">
              <td className={td}>
                <bdi dir="ltr">{inv.invoice_number}</bdi>
              </td>
              <td className={td}>
                <bdi dir="ltr">{inv.invoice_date}</bdi>
              </td>
              <td className={td}>{supplierName(inv.supplier_id)}</td>
              <td className={td}>
                <bdi dir="ltr">
                  {fmt2(inv.total)} {inv.currency}
                </bdi>
              </td>
              <td className={td}>
                <bdi dir="ltr">{inv.status}</bdi>
                {inv.journal_id ? " ✓" : ""}
              </td>
              <td className={td}>
                {data.can_post && inv.status === "DRAFT" && (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      void act(() =>
                        request(
                          "/rest/v1/rpc/bmk_post_ap_invoice",
                          { ...ctx, p_invoice_id: inv.id },
                          token,
                        ),
                      )
                    }
                  >
                    {label("Post", "ترحيل")}
                  </Button>
                )}
              </td>
            </tr>
          ))}
          {data.invoices.length === 0 && (
            <tr>
              <td className={td} colSpan={6}>
                {label("No invoices yet.", "لا توجد فواتير بعد.")}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

const treasuryShape = z.object({
  can_manage: z.boolean(),
  can_post: z.boolean(),
  cash_accounts: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      gl_account_id: z.uuid().nullable(),
      currency: z.string().nullable(),
    }),
  ),
  accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  customers: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  suppliers: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  open_ar: z.array(
    z.object({ id: z.uuid(), number: z.string(), customer_id: z.uuid(), outstanding: z.string() }),
  ),
  open_ap: z.array(
    z.object({ id: z.uuid(), number: z.string(), supplier_id: z.uuid(), outstanding: z.string() }),
  ),
  receipts: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      date: z.string(),
      customer_id: z.uuid(),
      amount: z.string(),
      status: z.string(),
      journal_id: z.uuid().nullable(),
    }),
  ),
  payments: z.array(
    z.object({
      id: z.uuid(),
      number: z.string(),
      date: z.string(),
      supplier_id: z.uuid(),
      amount: z.string(),
      status: z.string(),
      journal_id: z.uuid().nullable(),
    }),
  ),
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
});

function Treasury({
  scope,
  token,
  arabic,
}: {
  scope: z.infer<typeof scopeShape>;
  token: string;
  arabic: boolean;
}) {
  const [data, setData] = useState<z.infer<typeof treasuryShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [rev, refresh] = useState(0);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rcCustomer, setRcCustomer] = useState("");
  const [payVendor, setPayVendor] = useState("");
  const { tenant_id, company_id, branch_id } = scope;
  const ctx = { t: tenant_id, c: company_id, b: branch_id };
  const label = (en: string, ar: string) => (arabic ? ar : en);

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_treasury_workspace", ctx, token, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(treasuryShape.parse(d));
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setError(e instanceof WorkspaceResponseError && e.status === 403 ? "denied" : "load");
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant_id, company_id, branch_id, token, rev]);

  async function act(fn: () => Promise<unknown>) {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await fn();
      refresh((v) => v + 1);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  if (error)
    return (
      <p role="alert">
        {error === "denied"
          ? label("Treasury permission is required.", "يلزم صلاحية الخزينة.")
          : label("Could not load treasury.", "تعذّر تحميل الخزينة.")}
      </p>
    );
  if (!data) return <p aria-busy="true">{label("Loading…", "جارٍ التحميل…")}</p>;

  const th = "p-2 text-start font-medium text-muted-foreground";
  const td = "p-2";
  const sel = "h-9 rounded-md border bg-card px-2 text-sm";
  const fmt2 = (s: string) =>
    Number(s).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nameOf = (list: { id: string; code: string; name: string }[], id: string) => {
    const x = list.find((k) => k.id === id);
    return x ? `${x.code} · ${x.name}` : "—";
  };

  return (
    <section className="grid gap-6">
      {failed && (
        <p role="alert">
          {label(
            "The request failed. Check the values, period and access.",
            "تعذّر تنفيذ الطلب. تحقق من القيم والفترة والصلاحية.",
          )}
        </p>
      )}

      <div className="grid gap-2">
        <h3 className="font-semibold">
          {label("Cash & bank accounts", "الحسابات النقدية والبنكية")}
        </h3>
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("Code", "الرمز")}</th>
              <th className={th}>{label("Name", "الاسم")}</th>
              <th className={th}>{label("GL account", "حساب الأستاذ")}</th>
            </tr>
          </thead>
          <tbody>
            {data.cash_accounts.map((a) => (
              <tr key={a.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{a.code}</bdi>
                </td>
                <td className={td}>{a.name}</td>
                <td className={td}>
                  <bdi dir="ltr">
                    {a.gl_account_id ? nameOf(data.accounts, a.gl_account_id) : "—"}
                  </bdi>
                </td>
              </tr>
            ))}
            {data.cash_accounts.length === 0 && (
              <tr>
                <td className={td} colSpan={3}>
                  {label("No cash accounts yet.", "لا توجد حسابات نقدية بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {data.can_manage && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const gl = String(f.get("gl") || "");
              void act(() =>
                request(
                  "/rest/v1/rpc/bmk_save_cash_account",
                  {
                    ...{ t: tenant_id, c: company_id },
                    p_id: null,
                    p_code: String(f.get("code")),
                    p_name: String(f.get("name")),
                    p_gl_account_id: gl === "" ? null : gl,
                    p_currency: "AED",
                    p_active: true,
                  },
                  token,
                ).then(() => (e.currentTarget as HTMLFormElement | null)?.reset?.()),
              );
            }}
          >
            <Input
              name="code"
              required
              placeholder={label("Code", "الرمز")}
              dir="ltr"
              className="w-24"
            />
            <Input name="name" required placeholder={label("Name", "الاسم")} />
            <select name="gl" className={sel} aria-label={label("GL account", "حساب الأستاذ")}>
              <option value="">{label("GL account", "حساب الأستاذ")}</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Button disabled={pending}>{label("Add", "إضافة")}</Button>
          </form>
        )}
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Customer receipts", "سندات قبض العملاء")}</h3>
        {data.can_manage && (
          <form
            className="grid gap-2 rounded-lg border p-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const inv = String(f.get("invoice") || "");
              const amount = Number(f.get("amount") || 0);
              void act(() =>
                request(
                  "/rest/v1/rpc/bmk_save_ar_receipt",
                  {
                    ...ctx,
                    p_id: null,
                    p_customer_id: String(f.get("customer")),
                    p_number: String(f.get("number")),
                    p_date: String(f.get("date")),
                    p_cash_account_id: String(f.get("cash")),
                    p_currency: "AED",
                    p_amount: amount,
                    p_allocations: inv === "" ? [] : [{ invoice_id: inv, amount }],
                  },
                  token,
                ).then(() => (e.currentTarget as HTMLFormElement | null)?.reset?.()),
              );
            }}
          >
            <select
              name="customer"
              required
              className={sel}
              value={rcCustomer}
              onChange={(e) => setRcCustomer(e.target.value)}
              aria-label={label("Customer", "العميل")}
            >
              <option value="">{label("Customer", "العميل")}</option>
              {data.customers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
            <select
              name="cash"
              required
              className={sel}
              aria-label={label("Cash account", "الحساب النقدي")}
            >
              <option value="">{label("Cash account", "الحساب النقدي")}</option>
              {data.cash_accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Input
              name="number"
              required
              placeholder={label("Receipt no.", "رقم السند")}
              dir="ltr"
            />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="amount"
              type="number"
              min="0"
              step="0.0001"
              required
              placeholder={label("Amount", "المبلغ")}
              dir="ltr"
            />
            <select
              name="invoice"
              className={sel}
              aria-label={label("Apply to invoice", "تخصيص لفاتورة")}
            >
              <option value="">{label("On account", "على الحساب")}</option>
              {data.open_ar
                .filter((i) => !rcCustomer || i.customer_id === rcCustomer)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.number} · {fmt2(i.outstanding)}
                  </option>
                ))}
            </select>
            <Button type="submit" disabled={pending} className="sm:col-span-3 sm:w-40">
              {label("Save draft", "حفظ المسودة")}
            </Button>
          </form>
        )}
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("No.", "الرقم")}</th>
              <th className={th}>{label("Date", "التاريخ")}</th>
              <th className={th}>{label("Customer", "العميل")}</th>
              <th className={th}>{label("Amount", "المبلغ")}</th>
              <th className={th}>{label("Status", "الحالة")}</th>
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {data.receipts.map((r) => (
              <tr key={r.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{r.number}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{r.date}</bdi>
                </td>
                <td className={td}>{nameOf(data.customers, r.customer_id)}</td>
                <td className={td}>
                  <bdi dir="ltr">{fmt2(r.amount)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{r.status}</bdi>
                  {r.journal_id ? " ✓" : ""}
                </td>
                <td className={td}>
                  {data.can_post && r.status === "DRAFT" && (
                    <Button
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        void act(() =>
                          request(
                            "/rest/v1/rpc/bmk_post_ar_receipt",
                            { ...ctx, p_id: r.id },
                            token,
                          ),
                        )
                      }
                    >
                      {label("Post", "ترحيل")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {data.receipts.length === 0 && (
              <tr>
                <td className={td} colSpan={6}>
                  {label("No receipts yet.", "لا توجد سندات قبض بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="grid gap-2">
        <h3 className="font-semibold">{label("Supplier payments", "سندات دفع الموردين")}</h3>
        {data.can_manage && (
          <form
            className="grid gap-2 rounded-lg border p-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const inv = String(f.get("invoice") || "");
              const amount = Number(f.get("amount") || 0);
              void act(() =>
                request(
                  "/rest/v1/rpc/bmk_save_ap_payment",
                  {
                    ...ctx,
                    p_id: null,
                    p_supplier_id: String(f.get("supplier")),
                    p_number: String(f.get("number")),
                    p_date: String(f.get("date")),
                    p_cash_account_id: String(f.get("cash")),
                    p_currency: "AED",
                    p_amount: amount,
                    p_allocations: inv === "" ? [] : [{ invoice_id: inv, amount }],
                  },
                  token,
                ).then(() => (e.currentTarget as HTMLFormElement | null)?.reset?.()),
              );
            }}
          >
            <select
              name="supplier"
              required
              className={sel}
              value={payVendor}
              onChange={(e) => setPayVendor(e.target.value)}
              aria-label={label("Supplier", "المورّد")}
            >
              <option value="">{label("Supplier", "المورّد")}</option>
              {data.suppliers.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </select>
            <select
              name="cash"
              required
              className={sel}
              aria-label={label("Cash account", "الحساب النقدي")}
            >
              <option value="">{label("Cash account", "الحساب النقدي")}</option>
              {data.cash_accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} · {a.name}
                </option>
              ))}
            </select>
            <Input
              name="number"
              required
              placeholder={label("Payment no.", "رقم السند")}
              dir="ltr"
            />
            <Input
              name="date"
              type="date"
              required
              dir="ltr"
              defaultValue={new Date().toISOString().slice(0, 10)}
            />
            <Input
              name="amount"
              type="number"
              min="0"
              step="0.0001"
              required
              placeholder={label("Amount", "المبلغ")}
              dir="ltr"
            />
            <select
              name="invoice"
              className={sel}
              aria-label={label("Apply to invoice", "تخصيص لفاتورة")}
            >
              <option value="">{label("On account", "على الحساب")}</option>
              {data.open_ap
                .filter((i) => !payVendor || i.supplier_id === payVendor)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.number} · {fmt2(i.outstanding)}
                  </option>
                ))}
            </select>
            <Button type="submit" disabled={pending} className="sm:col-span-3 sm:w-40">
              {label("Save draft", "حفظ المسودة")}
            </Button>
          </form>
        )}
        <table className="w-full border text-sm">
          <thead>
            <tr>
              <th className={th}>{label("No.", "الرقم")}</th>
              <th className={th}>{label("Date", "التاريخ")}</th>
              <th className={th}>{label("Supplier", "المورّد")}</th>
              <th className={th}>{label("Amount", "المبلغ")}</th>
              <th className={th}>{label("Status", "الحالة")}</th>
              <th className={th}></th>
            </tr>
          </thead>
          <tbody>
            {data.payments.map((p) => (
              <tr key={p.id} className="border-t">
                <td className={td}>
                  <bdi dir="ltr">{p.number}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{p.date}</bdi>
                </td>
                <td className={td}>{nameOf(data.suppliers, p.supplier_id)}</td>
                <td className={td}>
                  <bdi dir="ltr">{fmt2(p.amount)}</bdi>
                </td>
                <td className={td}>
                  <bdi dir="ltr">{p.status}</bdi>
                  {p.journal_id ? " ✓" : ""}
                </td>
                <td className={td}>
                  {data.can_post && p.status === "DRAFT" && (
                    <Button
                      size="sm"
                      disabled={pending}
                      onClick={() =>
                        void act(() =>
                          request(
                            "/rest/v1/rpc/bmk_post_ap_payment",
                            { ...ctx, p_id: p.id },
                            token,
                          ),
                        )
                      }
                    >
                      {label("Post", "ترحيل")}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {data.payments.length === 0 && (
              <tr>
                <td className={td} colSpan={6}>
                  {label("No payments yet.", "لا توجد سندات دفع بعد.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
