import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const projectUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const managedWorkspaceEnabled = Boolean(projectUrl || publicKey);

const tokenShape = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
const scopeShape = z.object({
  tenant_id: z.uuid(), tenant_name: z.string(),
  group_name: z.string(), company_id: z.uuid(), company_name: z.string(),
  branch_id: z.uuid(), branch_name: z.string(),
});
const sessionShape = z.object({ display_name: z.string(), scopes: z.array(scopeShape) }).nullable();
const workspaceShape = z.object({
  periods: z.array(z.object({ id: z.uuid(), code: z.string(), is_open: z.boolean() })),
  entries: z.array(z.object({
    id: z.uuid(), entry_date: z.string(), description: z.string(), status: z.string(),
    lines: z.array(z.object({ line_no: z.number(), account_code: z.string(),
      account_name: z.string(), debit: z.string(), credit: z.string() })),
  })),
  has_more: z.boolean(),
});

class WorkspaceResponseError extends Error {
  constructor(readonly status: number) { super("Workspace request failed"); }
}

async function request(path: string, body: unknown, token?: string, signal?: AbortSignal) {
  if (!projectUrl || !publicKey?.startsWith("sb_publishable_")) throw new Error("Configuration");
  const origin = new URL(projectUrl);
  if (origin.protocol !== "https:" || origin.username || origin.password) throw new Error("Configuration");
  const response = await fetch(new URL(path, origin.origin), {
    method: "POST", redirect: "error", signal,
    headers: { apikey: publicKey, "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new WorkspaceResponseError(response.status);
  return response.status === 204 ? null : await response.json() as unknown;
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
  const [error, setError] = useState<"signin" | "expired" | null>(null);
  const [busy, setBusy] = useState(false);
  const label = (en: string, ar: string) => arabic ? ar : en;

  useEffect(() => {
    document.documentElement.lang = arabic ? "ar" : "en";
    document.documentElement.dir = arabic ? "rtl" : "ltr";
  }, [arabic]);

  useEffect(() => {
    if (!session) return;
    const expiry = window.setTimeout(() => {
      setSession(null);
      setError("expired");
    }, Math.max(0, session.expiresAt - Date.now()));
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
      const issued = tokenShape.parse(await request("/auth/v1/token?grant_type=password", {
        email: String(fields.get("email")).trim(), password: String(fields.get("password")),
      }));
      const expiresAt = Date.now() + issued.expires_in * 1000;
      const workspace = sessionShape.parse(await request("/rest/v1/rpc/bmk_session", {}, issued.access_token));
      setScopeIndex(0);
      setSession({ token: issued.access_token, expiresAt, workspace: workspace ?? { display_name: "", scopes: [] } });
    } catch {
      setError("signin");
    } finally {
      form.reset();
      setBusy(false);
    }
  }

  function signOut() {
    if (session) void request("/auth/v1/logout?scope=local", {}, session.token).catch(() => undefined);
    setSession(null);
    setError(null);
  }

  const activeScope = session?.workspace.scopes[scopeIndex];
  return (
    <main className="mx-auto grid min-h-screen max-w-5xl content-start gap-6 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold" dir="ltr">BMK Smart ERP</h1>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setArabic(!arabic)}>{label("العربية", "English")}</Button>
          {session && <Button variant="outline" onClick={signOut}>{label("Sign out", "تسجيل الخروج")}</Button>}
        </div>
      </header>
      {!session ? (
        <form onSubmit={signIn} className="mx-auto grid w-full max-w-sm gap-4 rounded-xl border bg-card p-6">
          <h2 className="text-xl font-semibold">{label("Sign in", "تسجيل الدخول")}</h2>
          <label>{label("Email address", "البريد الإلكتروني")}
            <Input name="email" type="email" autoComplete="username" required dir="ltr" />
          </label>
          <label>{label("Password", "كلمة المرور")}
            <Input name="password" type="password" autoComplete="current-password" required dir="ltr" />
          </label>
          {error && <p role="alert">{error === "expired"
            ? label("Your session expired. Sign in again.", "انتهت الجلسة. سجّل الدخول مجددًا.")
            : label("Sign-in was unsuccessful.", "تعذّر تسجيل الدخول.")}</p>}
          <Button disabled={busy}>{busy ? label("Signing in…", "جارٍ تسجيل الدخول…") : label("Continue", "متابعة")}</Button>
        </form>
      ) : activeScope ? (
        <>
          <label className="grid gap-2">
            {label("Company and branch", "الشركة والفرع")}
            <select className="w-full rounded-md border bg-card p-2" value={scopeIndex}
              onChange={(event) => setScopeIndex(Number(event.target.value))}>
              {session.workspace.scopes.map((scope, index) => (
                <option key={scope.branch_id + scope.company_id + scope.tenant_id} value={index}>
                  {[scope.tenant_name, scope.group_name, scope.company_name, scope.branch_name].join(" / ")}
                </option>
              ))}
            </select>
          </label>
          <JournalList key={activeScope.tenant_id + activeScope.company_id + activeScope.branch_id}
            scope={activeScope} token={session.token} arabic={arabic} />
        </>
      ) : <p>{label("No organization access is assigned.", "لا توجد صلاحية معيّنة لأي شركة أو فرع.")}</p>}
    </main>
  );
}

function JournalList({ scope, token, arabic }: {
  scope: z.infer<typeof scopeShape>; token: string; arabic: boolean;
}) {
  const [workspace, setWorkspace] = useState<z.infer<typeof workspaceShape> | null>(null);
  const [error, setError] = useState<"denied" | "load" | null>(null);
  const [period, setPeriod] = useState("");
  const { tenant_id, company_id, branch_id } = scope;
  const label = (en: string, ar: string) => arabic ? ar : en;

  useEffect(() => {
    const controller = new AbortController();
    void request("/rest/v1/rpc/bmk_journal_workspace", {
      t: tenant_id, c: company_id, b: branch_id, period: period || null,
    }, token, controller.signal).then((data) => {
      if (!controller.signal.aborted) setWorkspace(workspaceShape.parse(data));
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setError(error instanceof WorkspaceResponseError && error.status === 403 ? "denied" : "load");
      }
    });
    return () => controller.abort();
  }, [tenant_id, company_id, branch_id, token, period]);

  if (error) return <p role="alert">{error === "denied"
    ? label("Journal permissions are required for this branch.", "يلزم تعيين صلاحية القيود لهذا الفرع.")
    : label("Journal entries could not be loaded.", "تعذّر تحميل القيود.")}</p>;

  return (
    <section className="grid gap-4" aria-busy={!workspace}>
      <h2 className="text-xl font-semibold">{label("Journal entries", "القيود المحاسبية")}</h2>
      {workspace && (
        <label className="grid gap-2">{label("Fiscal period", "الفترة المالية")}
          <select className="rounded-md border bg-card p-2" value={period}
            onChange={(event) => setPeriod(event.target.value)}>
            <option value="">{label("All periods", "كل الفترات")}</option>
            {workspace.periods.map((item) => <option key={item.id} value={item.id}>{item.code}</option>)}
          </select>
        </label>
      )}
      {workspace?.entries.length === 0 && <p>{label("No entries in this scope.", "لا توجد قيود في هذا النطاق.")}</p>}
      {workspace?.entries.map((entry) => (
        <details key={entry.id} className="rounded-lg border bg-card p-4">
          <summary><bdi>{entry.entry_date}</bdi> · {entry.description} · <bdi>{entry.status}</bdi></summary>
          <ul className="mt-3 grid gap-2">
            {entry.lines.map((line) => <li key={line.line_no}>
              <bdi>{line.account_code}</bdi> {line.account_name} · {label("Debit", "مدين")} <bdi>{line.debit}</bdi>
              {" / "}{label("Credit", "دائن")} <bdi>{line.credit}</bdi>
            </li>)}
          </ul>
        </details>
      ))}
      {workspace?.has_more && <p>{label("Showing the latest 30 entries. Select a period to narrow the list.",
        "تُعرض أحدث 30 قيدًا. اختر فترة لتضييق نطاق القائمة.")}</p>}
    </section>
  );
}
