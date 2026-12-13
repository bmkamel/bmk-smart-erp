import { useEffect, useState, type ReactNode } from "react";
import { Building2, Clock, GitBranch, Languages, LogOut, ShieldOff } from "lucide-react";
import { FinancialCore } from "@/components/erp/FinancialCore";
import { BrandSignIn } from "@/components/erp/BrandSignIn";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { demoSessionProvider as provider } from "@/lib/session/demo-provider";
import type { Session } from "@/lib/session/types";
import {
  groupOf,
  initialScope,
  isExpired,
  permittedBranches,
  permittedCompanies,
  selectBranch,
  selectCompany,
  type ActiveScope,
} from "@/lib/session/scope";
import { t, type Lang } from "@/lib/i18n";

/** Latin codes inside Arabic text keep their own direction. */
const Code = ({ children }: { children: ReactNode }) => (
  <bdi dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
    {children}
  </bdi>
);

export function ErpApp() {
  const [lang, setLang] = useState<Lang>("en");
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [scope, setScope] = useState<ActiveScope>({ companyId: null, branchId: null });

  useEffect(() => {
    const saved = window.localStorage.getItem("bmk-lang");
    if (saved === "ar" || saved === "en") setLang(saved);
    const s = provider.restore(Date.now());
    if (s) {
      setSession(s);
      const tn = provider.getTenant(s.tenantId);
      if (tn) setScope(initialScope(s, tn));
    }
    setReady(true);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    window.localStorage.setItem("bmk-lang", lang);
  }, [lang]);

  const tenant = session ? provider.getTenant(session.tenantId) : undefined;
  const expired = session ? isExpired(session, Date.now()) : false;
  const L = (k: Parameters<typeof t>[0]) => t(k, lang);

  const signIn = (id: string) => {
    const s = provider.signIn(id, Date.now());
    const tn = provider.getTenant(s.tenantId);
    setSession(s);
    if (tn) setScope(initialScope(s, tn));
  };
  const signOut = () => {
    provider.signOut();
    setSession(null);
    setScope({ companyId: null, branchId: null });
  };

  if (ready && (!session || !tenant)) {
    return <BrandSignIn lang={lang} onLangChange={setLang} onPick={signIn} />;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card">
        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="grid size-9 shrink-0 place-items-center rounded-md bg-primary font-bold text-primary-foreground"
              dir="ltr"
            >
              B
            </div>
            <div className="min-w-0">
              <p className="truncate font-semibold" dir="ltr">
                {L("appName")}
              </p>
              <p className="truncate text-xs text-muted-foreground">{L("release")}</p>
            </div>
            <Badge
              variant="outline"
              className="shrink-0 border-warning bg-warning/15 text-warning-foreground"
            >
              {L("demo")}
            </Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLang(lang === "en" ? "ar" : "en")}
              aria-label="Switch language"
            >
              <Languages /> <span>{L("lang")}</span>
            </Button>
            {session && !expired && (
              <Button variant="outline" size="sm" onClick={signOut}>
                <LogOut /> <span className="hidden sm:inline">{L("signOut")}</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <div className="border-b bg-warning/10 px-4 py-2 text-center text-xs text-muted-foreground">
        {L("demoNote")}
      </div>

      <main className="mx-auto max-w-6xl px-4 py-8">
        {!ready || !session || !tenant ? null : expired ? (
          <StateCard icon={<Clock />} title={L("expiredTitle")} body={L("expiredBody")}>
            <Button onClick={signOut}>{L("signInAgain")}</Button>
          </StateCard>
        ) : permittedCompanies(session, tenant).length === 0 ? (
          <StateCard icon={<ShieldOff />} title={L("noAccessTitle")} body={L("noAccessBody")}>
            <Button variant="outline" onClick={signOut}>
              <LogOut /> {L("signOut")}
            </Button>
          </StateCard>
        ) : (
          <Workspace
            lang={lang}
            session={session}
            scope={scope}
            onCompany={(id) => setScope(selectCompany(session, tenant, id))}
            onBranch={(id) => setScope(selectBranch(session, tenant, scope, id))}
            onExpire={() => setSession(provider.expireNow())}
          />
        )}
      </main>
    </div>
  );
}

function StateCard({
  icon,
  title,
  body,
  children,
}: {
  icon: ReactNode;
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <Card className="mx-auto max-w-md p-8 text-center">
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
        {icon}
      </div>
      <h1 className="mt-4 text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{body}</p>
      <div className="mt-6 flex justify-center">{children}</div>
    </Card>
  );
}

function Workspace({
  lang,
  session,
  scope,
  onCompany,
  onBranch,
  onExpire,
}: {
  lang: Lang;
  session: Session;
  scope: ActiveScope;
  onCompany: (id: string) => void;
  onBranch: (id: string) => void;
  onExpire: () => void;
}) {
  const tenant = provider.getTenant(session.tenantId)!;
  const companies = permittedCompanies(session, tenant);
  const branches = permittedBranches(session, tenant, scope.companyId);
  const company = companies.find((c) => c.id === scope.companyId);
  const branch = branches.find((b) => b.id === scope.branchId);
  const group = groupOf(tenant, scope.companyId);

  return (
    <div className="space-y-6">
      <div className="grid gap-1">
        <h1 className="text-2xl font-bold">{session.displayName[lang]}</h1>
        <p className="text-sm text-muted-foreground">{t(`role_${session.role}`, lang)}</p>
      </div>

      <Card className="grid gap-4 p-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="company">{t("company", lang)}</Label>
          <Select value={scope.companyId ?? ""} onValueChange={onCompany}>
            <SelectTrigger id="company" aria-label={t("company", lang)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {companies.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name[lang]} <Code>{c.code}</Code>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="branch">{t("branch", lang)}</Label>
          <Select
            key={scope.companyId ?? "none"}
            value={scope.branchId ?? ""}
            onValueChange={onBranch}
          >
            <SelectTrigger id="branch" aria-label={t("branch", lang)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name[lang]} <Code>{b.code}</Code>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      <Card className="p-5" data-testid="active-scope">
        <h2 className="font-semibold">{t("activeScope", lang)}</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-4">
          {[
            { k: t("tenant", lang), v: tenant.name[lang], c: tenant.code, i: <Building2 /> },
            { k: t("group", lang), v: group?.name[lang] ?? "—", c: group?.code, i: <Building2 /> },
            {
              k: t("company", lang),
              v: company?.name[lang] ?? "—",
              c: company?.code,
              i: <Building2 />,
            },
            {
              k: t("branch", lang),
              v: branch?.name[lang] ?? "—",
              c: branch?.code,
              i: <GitBranch />,
            },
          ].map((r) => (
            <div key={r.k} className="min-w-0 rounded-md border p-3">
              <dt className="flex items-center gap-1.5 text-xs text-muted-foreground [&_svg]:size-3.5">
                {r.i}
                {r.k}
              </dt>
              <dd className="mt-1 font-medium">{r.v}</dd>
              {r.c && (
                <dd className="mt-1">
                  <Code>{r.c}</Code>
                </dd>
              )}
            </div>
          ))}
        </dl>
      </Card>

      <Card className="p-5">
        <h2 className="font-semibold">{t("assigned", lang)}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("assignedSub", lang)}</p>
        <ul className="mt-4 space-y-2">
          {companies.map((c) => (
            <li key={c.id} className="text-sm">
              <span className="font-medium">{c.name[lang]}</span> <Code>{c.code}</Code>
              <span className="text-muted-foreground">
                {" "}
                —{" "}
                {permittedBranches(session, tenant, c.id)
                  .map((b) => b.name[lang])
                  .join("، ")}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <FinancialCore lang={lang} scopeKey={`${scope.companyId}`} />

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-sm text-muted-foreground">
        <p className="min-w-0">{t("nextModules", lang)}</p>
        <Button variant="ghost" size="sm" onClick={onExpire}>
          <Clock /> {t("expire", lang)}
        </Button>
      </div>
    </div>
  );
}
