import { useEffect, useMemo, useState } from "react";
import { NEXUS_CLOUD_ERP_LOGO } from "@/assets/nexus-cloud-erp-logo";
import { Link } from "@tanstack/react-router";
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Cloud,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  X,
  FileBarChart,
  CheckCheck,
  ArrowUpDown,
  Building2,
  CalendarRange,
  Palette,
  Languages,
  User,
  Check,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "sonner";
import {
  ENTERPRISE_THEMES,
  DEFAULT_THEME,
  resolveTheme,
  THEMES,
  THEME_STORAGE_KEY,
  type ThemeId,
} from "@/lib/themes";
import { cn } from "@/lib/utils";
import {
  ALL_LEAVES,
  ENTITIES,
  INVENTORY,
  NAV,
  REGION_SERIES,
  ROWS,
  SPARK,
  STATUS,
  type Lang,
  type Row,
  type Status,
  type Text,
} from "./data";

type Tab = { id: string; title: Text };
const DASH: Tab = { id: "exec", title: { en: "Executive Overview", ar: "النظرة التنفيذية" } };
const money = (n: number, c: string) =>
  `${c} ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const TONE = {
  ok: "text-status-ok bg-status-ok/12 border-status-ok/30",
  warn: "text-status-warn bg-status-warn/12 border-status-warn/30",
  bad: "text-status-bad bg-status-bad/12 border-status-bad/30",
};

export function StatusPill({ status, lang }: { status: Status; lang: Lang }) {
  const s = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        TONE[s.tone],
      )}
    >
      {s[lang]}
    </span>
  );
}

export function CommandCenter() {
  const [lang, setLang] = useState<Lang>("en");
  const T = (t: Text) => t[lang];
  const L = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({ dash: true, fin: true });
  const [tabs, setTabs] = useState<Tab[]>([
    DASH,
    { id: "doc:JV-1042", title: { en: "Journal Voucher #JV-1042", ar: "قيد يومية #JV-1042" } },
    { id: "tb", title: { en: "Trial Balance", ar: "ميزان المراجعة" } },
  ]);
  const [active, setActive] = useState("exec");
  const [cmd, setCmd] = useState(false);
  const [entity, setEntity] = useState<string>("global");
  const [branch, setBranch] = useState<string>("ruh");
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);
  const [unread, setUnread] = useState(3);

  useEffect(() => {
    let saved: ThemeId = DEFAULT_THEME;
    try {
      const raw = localStorage.getItem(THEME_STORAGE_KEY);
      if (raw) saved = resolveTheme(raw);
    } catch {
      /* storage unavailable */
    }
    setTheme(saved);
    document.documentElement.dataset["theme"] = saved;
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmd((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function chooseTheme(id: ThemeId) {
    setTheme(id);
    document.documentElement.dataset["theme"] = id;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, id);
    } catch {
      /* not persisted */
    }
  }
  function openTab(tab: Tab) {
    setTabs((cur) => (cur.some((t) => t.id === tab.id) ? cur : [...cur, tab]));
    setActive(tab.id);
    setMobileNav(false);
  }
  function closeTab(id: string) {
    setTabs((cur) => {
      const idx = cur.findIndex((t) => t.id === id);
      const next = cur.filter((t) => t.id !== id);
      if (active === id) setActive(next[Math.max(0, idx - 1)]?.id ?? "exec");
      return next.length ? next : [DASH];
    });
  }
  const ent = ENTITIES.find((e) => e.id === entity) ?? ENTITIES[0];
  const br = ent.branches.find((b) => b.id === branch) ?? ent.branches[0];
  const activeTab = tabs.find((t) => t.id === active) ?? DASH;
  const rtl = lang === "ar";
  const Prev = rtl ? ChevronRight : ChevronLeft;

  const sidebar = (
    <nav
      aria-label={L("Modules", "الوحدات")}
      className={cn(
        "flex h-full flex-col bg-sidebar text-sidebar-foreground border-e border-sidebar-border transition-[width] duration-200",
        collapsed ? "w-14" : "w-64",
      )}
    >
      <div className="flex h-12 items-center gap-2 px-3 border-b border-sidebar-border">
        <img src={NEXUS_CLOUD_ERP_LOGO} alt="Nexus Cloud ERP" className="nexus-sidebar-logo" />
        {!collapsed && (
          <span className="min-w-0 truncate text-sm font-semibold">
            <bdi dir="ltr">Nexus Cloud ERP</bdi>
          </span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="ms-auto hidden md:grid size-8 place-items-center rounded-md hover:bg-sidebar-accent"
          aria-label={
            collapsed ? L("Expand sidebar", "توسيع القائمة") : L("Collapse sidebar", "طي القائمة")
          }
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4 rtl:-scale-x-100" />
          ) : (
            <PanelLeftClose className="size-4 rtl:-scale-x-100" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setMobileNav(false)}
          className="ms-auto md:hidden grid size-8 place-items-center rounded-md hover:bg-sidebar-accent"
          aria-label={L("Close menu", "إغلاق القائمة")}
        >
          <X className="size-4" />
        </button>
      </div>
      <ul className="flex-1 overflow-y-auto py-2 text-sm">
        {NAV.map((g) => {
          const isOpen = !!open[g.id] && !collapsed;
          const hasActive = g.leaves.some((l) => l.id === active);
          return (
            <li key={g.id}>
              <button
                type="button"
                aria-expanded={isOpen}
                title={collapsed ? T(g) : undefined}
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false);
                    setOpen((o) => ({ ...o, [g.id]: true }));
                  } else setOpen((o) => ({ ...o, [g.id]: !o[g.id] }));
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 px-4 py-2 hover:bg-sidebar-accent",
                  hasActive && "text-sidebar-primary font-medium",
                )}
              >
                <g.icon className="size-4 shrink-0" aria-hidden="true" />
                {!collapsed && (
                  <>
                    <span className="min-w-0 flex-1 truncate text-start">{T(g)}</span>
                    <ChevronDown
                      className={cn(
                        "size-3.5 shrink-0 transition-transform",
                        isOpen && "rotate-180",
                      )}
                    />
                  </>
                )}
              </button>
              <div
                className={cn(
                  "grid transition-[grid-template-rows] duration-200",
                  isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <ul className="overflow-hidden">
                  {g.leaves.map((l) => (
                    <li key={l.id}>
                      <button
                        type="button"
                        tabIndex={isOpen ? 0 : -1}
                        onClick={() => openTab({ id: l.id, title: { en: l.en, ar: l.ar } })}
                        aria-current={active === l.id ? "page" : undefined}
                        className={cn(
                          "block w-full truncate py-1.5 ps-11 pe-4 text-start text-[13px] hover:bg-sidebar-accent",
                          active === l.id
                            ? "bg-sidebar-accent text-sidebar-primary font-medium border-s-2 border-sidebar-primary"
                            : "opacity-80",
                        )}
                      >
                        {T(l)}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
    </nav>
  );

  return (
    <div
      dir={rtl ? "rtl" : "ltr"}
      lang={lang}
      className="cc-shell flex h-screen w-full overflow-hidden bg-background text-foreground"
    >
      <div className="hidden md:block shrink-0">{sidebar}</div>
      {mobileNav && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button
            type="button"
            aria-label={L("Close menu", "إغلاق القائمة")}
            className="absolute inset-0 bg-foreground/40"
            onClick={() => setMobileNav(false)}
          />
          <div className="absolute inset-y-0 start-0">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-chrome text-chrome-foreground px-2 sm:px-3">
          <button
            type="button"
            className="md:hidden grid size-9 place-items-center rounded-md hover:bg-muted/20"
            aria-label={L("Open menu", "فتح القائمة")}
            onClick={() => setMobileNav(true)}
          >
            <Menu className="size-4" />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex min-w-0 items-center gap-1.5 rounded-md border border-current/15 px-2 py-1.5 text-xs hover:bg-muted/20"
              >
                <Building2 className="size-3.5 shrink-0" />
                <span className="min-w-0 truncate max-w-[9rem] sm:max-w-[16rem]">
                  {T(ent)} <span className="opacity-60">→</span> {T(br)}
                </span>
                <ChevronsUpDown className="size-3 shrink-0 opacity-60" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              {ENTITIES.map((e) => (
                <div key={e.id}>
                  <DropdownMenuLabel className="text-xs">{T(e)}</DropdownMenuLabel>
                  {e.branches.map((b) => (
                    <DropdownMenuItem
                      key={b.id}
                      onSelect={() => {
                        setEntity(e.id);
                        setBranch(b.id);
                        toast.success(L(`Scope: ${e.en} / ${b.en}`, `النطاق: ${e.ar} / ${b.ar}`));
                      }}
                    >
                      <span className="ps-3 flex-1">{T(b)}</span>
                      {e.id === entity && b.id === branch && <Check className="size-3.5" />}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                </div>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <span className="hidden lg:inline-flex items-center gap-1.5 rounded-md bg-muted/20 px-2 py-1 text-[11px] cc-num">
            <CalendarRange className="size-3.5" />
            <bdi dir="ltr">FY 2026 | Q4 | SAR / AED / USD</bdi>
          </span>
          <button
            type="button"
            onClick={() => setCmd(true)}
            className="mx-auto flex min-w-0 max-w-sm flex-1 items-center gap-2 rounded-md border border-current/15 px-2.5 py-1.5 text-xs opacity-80 hover:opacity-100"
          >
            <Search className="size-3.5 shrink-0" />
            <span className="hidden sm:inline truncate">
              {L("Search modules, vouchers, reports…", "ابحث في الوحدات والقيود والتقارير…")}
            </span>
            <kbd className="ms-auto hidden sm:inline rounded border border-current/20 px-1 text-[10px]">
              <bdi dir="ltr">Ctrl K</bdi>
            </kbd>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={L("Theme", "المظهر")}>
                <Palette className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>{L("Enterprise themes", "ثيمات المؤسسة")}</DropdownMenuLabel>
              {ENTERPRISE_THEMES.map((id) => {
                const th = THEMES.find((x) => x.id === id);
                return (
                  <DropdownMenuItem key={id} onSelect={() => chooseTheme(id)}>
                    <span
                      className="theme-swatch size-3 rounded-full border bg-primary"
                      data-theme={id}
                    />
                    <span className="flex-1">{th ? th[lang] : id}</span>
                    {theme === id && <Check className="size-3.5" />}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="sm"
            className="px-2 text-xs"
            onClick={() => setLang(rtl ? "en" : "ar")}
            aria-label={L("Switch to Arabic", "التبديل إلى الإنجليزية")}
          >
            <Languages className="size-4" />
            <span>{rtl ? "EN" : "عربي"}</span>
          </Button>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="relative"
                aria-label={L(`Notifications, ${unread} unread`, `الإشعارات، ${unread} غير مقروءة`)}
              >
                <Bell className="size-4" />
                {unread > 0 && (
                  <span className="absolute top-1 end-1 grid min-w-4 h-4 place-items-center rounded-full bg-status-bad px-1 text-[10px] text-primary-foreground cc-num">
                    {unread}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 p-0">
              <div className="flex items-center justify-between border-b px-3 py-2 text-sm font-medium">
                {L("Notifications", "الإشعارات")}
                <button type="button" className="text-xs text-primary" onClick={() => setUnread(0)}>
                  {L("Mark all read", "تعليم الكل كمقروء")}
                </button>
              </div>
              <ul className="text-xs divide-y">
                {[
                  L("12 purchase orders await approval", "12 أمر شراء بانتظار الاعتماد"),
                  L("Q4 period close starts in 5 days", "إقفال الربع الرابع يبدأ بعد 5 أيام"),
                  L("Bank feed for Riyadh HQ synced", "تمت مزامنة كشف بنك المقر الرئيسي"),
                ].map((n, i) => (
                  <li key={n} className={cn("px-3 py-2", i < unread && "bg-primary/5 font-medium")}>
                    {n}
                  </li>
                ))}
              </ul>
            </PopoverContent>
          </Popover>
          <span
            className="hidden sm:inline-flex items-center gap-1 text-[11px] text-status-ok"
            title={L("Cloud sync healthy", "المزامنة السحابية سليمة")}
          >
            <Cloud className="size-4" />
            <span className="hidden xl:inline">{L("Synced", "متزامن")}</span>
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={L("Profile", "الملف الشخصي")}>
                <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground text-[11px] font-semibold">
                  <User className="size-3.5" />
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>{L("Demo analyst", "محلل تجريبي")}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to="/">{L("Open live workspace", "فتح مساحة العمل الفعلية")}</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <div
          role="tablist"
          aria-label={L("Open screens", "الشاشات المفتوحة")}
          className="flex h-9 shrink-0 items-end gap-px overflow-x-auto border-b bg-muted/50 px-2"
        >
          {tabs.map((t) => (
            <div
              key={t.id}
              className={cn(
                "group flex h-8 shrink-0 items-center gap-1 rounded-t-md border border-b-0 px-3 text-xs",
                t.id === active
                  ? "bg-background text-foreground border-border"
                  : "border-transparent text-muted-foreground hover:bg-background/60",
              )}
            >
              <button
                type="button"
                role="tab"
                aria-selected={t.id === active}
                onClick={() => setActive(t.id)}
                className="max-w-[12rem] truncate"
              >
                {T(t.title)}
              </button>
              {t.id !== "exec" && (
                <button
                  type="button"
                  onClick={() => closeTab(t.id)}
                  aria-label={L(`Close ${t.title.en}`, `إغلاق ${t.title.ar}`)}
                  className="grid size-4 place-items-center rounded hover:bg-muted"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          ))}
        </div>

        <main className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
          {active === "exec" ? (
            <Dashboard lang={lang} onOpen={openTab} prev={Prev} />
          ) : (
            <ModulePane tab={activeTab} lang={lang} onOpen={openTab} />
          )}
        </main>
      </div>

      <CommandDialog open={cmd} onOpenChange={setCmd}>
        <CommandInput
          placeholder={L("Jump to module, voucher or report…", "انتقل إلى وحدة أو قيد أو تقرير…")}
        />
        <CommandList>
          <CommandEmpty>{L("No results.", "لا توجد نتائج.")}</CommandEmpty>
          <CommandGroup heading={L("Reports", "التقارير")}>
            {[
              { id: "tb", en: "Trial Balance", ar: "ميزان المراجعة" },
              { id: "is", en: "Statement of Comprehensive Income", ar: "قائمة الدخل الشامل" },
              { id: "bs", en: "Statement of Financial Position", ar: "قائمة المركز المالي" },
            ].map((r) => (
              <CommandItem
                key={r.id}
                value={`${r.en} ${r.ar}`}
                onSelect={() => {
                  openTab({ id: r.id, title: r });
                  setCmd(false);
                }}
              >
                <FileBarChart className="size-4" />
                {T(r)}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading={L("Modules", "الوحدات")}>
            {ALL_LEAVES.map((l) => (
              <CommandItem
                key={l.id}
                value={`${l.en} ${l.ar} ${l.group.en}`}
                onSelect={() => {
                  openTab({ id: l.id, title: { en: l.en, ar: l.ar } });
                  setCmd(false);
                }}
              >
                <l.group.icon className="size-4" />
                {T(l)}
                <span className="ms-auto text-xs text-muted-foreground">{T(l.group)}</span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading={L("Vouchers (demo)", "القيود (تجريبية)")}>
            {ROWS.slice(0, 12).map((r) => (
              <CommandItem
                key={r.id}
                value={`${r.ref} ${r.type.en}`}
                onSelect={() => {
                  openTab({
                    id: `doc:${r.ref}`,
                    title: { en: `${r.type.en} #${r.ref}`, ar: `${r.type.ar} #${r.ref}` },
                  });
                  setCmd(false);
                }}
              >
                <bdi dir="ltr" className="font-mono text-xs">
                  {r.ref}
                </bdi>
                {T(r.type)}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}

function ModulePane({ tab, lang, onOpen }: { tab: Tab; lang: Lang; onOpen: (t: Tab) => void }) {
  const L = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const doc = tab.id.startsWith("doc:") ? ROWS.find((r) => `doc:${r.ref}` === tab.id) : undefined;
  return (
    <section className="mx-auto max-w-3xl rounded-lg border bg-card p-5 shadow-xs">
      <h1 className="text-lg font-semibold">{tab.title[lang]}</h1>
      {doc ? (
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
          <dt className="text-muted-foreground">{L("Reference", "المرجع")}</dt>
          <dd>
            <bdi dir="ltr" className="font-mono">
              {doc.ref}
            </bdi>
          </dd>
          <dt className="text-muted-foreground">{L("Date", "التاريخ")}</dt>
          <dd className="cc-num">
            <bdi dir="ltr">{doc.date}</bdi>
          </dd>
          <dt className="text-muted-foreground">{L("Entity", "الكيان")}</dt>
          <dd>{doc.entity}</dd>
          <dt className="text-muted-foreground">{L("Amount", "المبلغ")}</dt>
          <dd className="cc-num">
            <bdi dir="ltr">{money(doc.amount, doc.currency)}</bdi>
          </dd>
          <dt className="text-muted-foreground">{L("Status", "الحالة")}</dt>
          <dd>
            <StatusPill status={doc.status} lang={lang} />
          </dd>
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          {L(
            "This screen is part of the design preview. Live postings, approvals and permissions for this module run in the live workspace.",
            "هذه الشاشة ضمن معاينة التصميم. تتم الترحيلات والاعتمادات والصلاحيات الفعلية لهذه الوحدة في مساحة العمل الفعلية.",
          )}
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/">{L("Open live workspace", "فتح مساحة العمل الفعلية")}</Link>
        </Button>
        <Button variant="outline" onClick={() => onOpen(DASH)}>
          {L("Back to dashboard", "العودة للوحة القيادة")}
        </Button>
      </div>
    </section>
  );
}

function Dashboard({
  lang,
  onOpen,
  prev: Prev,
}: {
  lang: Lang;
  onOpen: (t: Tab) => void;
  prev: typeof ChevronLeft;
}) {
  const L = (en: string, ar: string) => (lang === "ar" ? ar : en);
  const Next = Prev === ChevronLeft ? ChevronRight : ChevronLeft;
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "ok" | "warn" | "bad">("all");
  const [compact, setCompact] = useState(true);
  const [sort, setSort] = useState<{ key: "ref" | "date" | "amount"; dir: 1 | -1 }>({
    key: "date",
    dir: -1,
  });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const per = 8;
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return ROWS.filter(
      (r) =>
        (filter === "all" || STATUS[r.status].tone === filter) &&
        (!s || `${r.ref} ${r.type.en} ${r.type.ar} ${r.entity}`.toLowerCase().includes(s)),
    ).sort((a, b) => {
      const x = a[sort.key],
        y = b[sort.key];
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [q, filter, sort]);
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const cur = Math.min(page, pages - 1);
  const view = rows.slice(cur * per, cur * per + per);
  const pending = ROWS.filter(
    (r) => r.type.en === "Purchase Order" && r.status === "pending",
  ).length;
  const allOnPage = view.length > 0 && view.every((r) => sel.has(r.id));
  const toggleSort = (key: "ref" | "date" | "amount") =>
    setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }));
  const cell = compact ? "px-2.5 py-1.5" : "px-3 py-3";
  const filters = [
    { id: "all", en: "All", ar: "الكل" },
    { id: "ok", en: "Approved / Posted", ar: "معتمد / مرحّل" },
    { id: "warn", en: "Pending / Draft", ar: "معلّق / مسودة" },
    { id: "bad", en: "Overdue / Rejected", ar: "متأخر / مرفوض" },
  ] as const;
  const SortBtn = ({
    k,
    children,
    end,
  }: {
    k: "ref" | "date" | "amount";
    children: React.ReactNode;
    end?: boolean;
  }) => (
    <button
      type="button"
      onClick={() => toggleSort(k)}
      className={cn(
        "inline-flex items-center gap-1 hover:text-foreground",
        end && "flex-row-reverse",
      )}
      aria-label={L(`Sort by ${k}`, "فرز")}
    >
      {children}
      <ArrowUpDown className={cn("size-3", sort.key === k ? "text-primary" : "opacity-40")} />
    </button>
  );
  const kpis = [
    {
      en: "Total Group Revenue",
      ar: "إجمالي إيرادات المجموعة",
      v: "SAR 184.6M",
      d: "+14.2% vs Q3",
      da: "+14.2% مقارنة بالربع الثالث",
      tone: "ok" as const,
      spark: true,
    },
    {
      en: "Operating Cash Flow",
      ar: "التدفق النقدي التشغيلي",
      v: "SAR 42.3M",
      d: "+6.8% vs Q3",
      da: "+6.8% مقارنة بالربع الثالث",
      tone: "ok" as const,
    },
    {
      en: "Active Procurement Spend",
      ar: "الإنفاق الشرائي النشط",
      v: "SAR 27.9M",
      d: "92% of budget",
      da: "92% من الموازنة",
      tone: "warn" as const,
    },
    {
      en: "Production & MRP Efficiency",
      ar: "كفاءة الإنتاج وتخطيط المواد",
      v: "87.4%",
      d: "-1.9 pts vs target",
      da: "-1.9 نقطة عن المستهدف",
      tone: "bad" as const,
    },
  ];
  const axis = { fontSize: 11, fill: "var(--muted-foreground)" };
  return (
    <div className="mx-auto grid max-w-[1600px] gap-3">
      <div className="grid gap-3 lg:flex lg:items-end lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">
              {L(
                "Global Operations & Financial Command Center",
                "مركز القيادة المالية والعمليات العالمية",
              )}
            </h1>
            <span className="rounded-full border border-status-warn/40 bg-status-warn/12 px-2 py-0.5 text-[11px] font-medium text-status-warn">
              {L("Demo data", "بيانات تجريبية")}
            </span>
          </div>
          <p className="text-sm text-muted-foreground cc-num">
            {L(
              "Consolidated view · FY 2026, Q4 (Oct–Dec) · Reporting currency SAR",
              "عرض موحّد · السنة المالية 2026، الربع الرابع (أكتوبر–ديسمبر) · عملة التقرير ريال",
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onOpen({
                id: "doc:JV-NEW",
                title: { en: "New Journal Voucher", ar: "قيد يومية جديد" },
              })
            }
          >
            <Plus className="size-4" />
            {L("New Journal Voucher", "قيد يومية جديد")}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              onOpen({ id: "consol", title: { en: "Consolidated Report", ar: "التقرير الموحّد" } })
            }
          >
            <FileBarChart className="size-4" />
            {L("Run Consolidated Report", "تشغيل التقرير الموحّد")}
          </Button>
          <Button
            size="sm"
            onClick={() =>
              onOpen({ id: "po", title: { en: "Purchase Orders", ar: "أوامر الشراء" } })
            }
          >
            <CheckCheck className="size-4" />
            {L(`Approve Purchase Orders (${pending})`, `اعتماد أوامر الشراء (${pending})`)}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((k) => (
          <article key={k.en} className="rounded-lg border bg-card p-3 shadow-xs">
            <p className="text-xs text-muted-foreground">{lang === "ar" ? k.ar : k.en}</p>
            <div className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
              <p className="text-2xl font-semibold cc-num">
                <bdi dir="ltr">{k.v}</bdi>
              </p>
              {k.spark && (
                <div className="h-9 w-24" aria-hidden="true">
                  <ResponsiveContainer>
                    <LineChart data={SPARK}>
                      <Line
                        type="monotone"
                        dataKey="v"
                        stroke="var(--primary)"
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
            <span
              className={cn(
                "mt-2 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium cc-num",
                TONE[k.tone],
              )}
            >
              {lang === "ar" ? k.da : k.d}
            </span>
          </article>
        ))}
      </div>

      <section className="rounded-lg border bg-card shadow-xs">
        <div className="grid gap-2 border-b p-3 lg:flex lg:items-center">
          <h2 className="text-sm font-semibold lg:me-auto">
            {L(
              "Critical Approvals & Consolidated Journal Entries",
              "الاعتمادات الحرجة والقيود الموحّدة",
            )}
          </h2>
          <div className="relative">
            <Search className="pointer-events-none absolute start-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder={L("Filter…", "تصفية…")}
              className="h-8 w-full ps-7 text-xs lg:w-52"
              aria-label={L("Filter entries", "تصفية القيود")}
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => {
                  setFilter(f.id);
                  setPage(0);
                }}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px]",
                  filter === f.id
                    ? "bg-primary text-primary-foreground border-primary"
                    : "hover:bg-muted",
                )}
              >
                {lang === "ar" ? f.ar : f.en}
              </button>
            ))}
          </div>
          <div
            className="inline-flex rounded-md border p-0.5 text-[11px]"
            role="group"
            aria-label={L("Density", "الكثافة")}
          >
            {[true, false].map((c) => (
              <button
                key={String(c)}
                type="button"
                aria-pressed={compact === c}
                onClick={() => setCompact(c)}
                className={cn("rounded px-2 py-0.5", compact === c && "bg-muted font-medium")}
              >
                {c ? L("Compact", "مضغوط") : L("Comfortable", "مريح")}
              </button>
            ))}
          </div>
        </div>
        {sel.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-primary/5 px-3 py-2 text-xs">
            <span className="cc-num">{L(`${sel.size} selected`, `${sel.size} محدد`)}</span>
            <Button
              size="sm"
              className="h-7"
              onClick={() => {
                toast.success(
                  L(
                    `${sel.size} items sent for approval (demo)`,
                    `أُرسل ${sel.size} عنصر للاعتماد (تجريبي)`,
                  ),
                );
                setSel(new Set());
              }}
            >
              {L("Send for approval", "إرسال للاعتماد")}
            </Button>
            <Button size="sm" variant="ghost" className="h-7" onClick={() => setSel(new Set())}>
              {L("Clear", "مسح")}
            </Button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs cc-num">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr className="text-start">
                <th className={cn(cell, "w-8")}>
                  <Checkbox
                    checked={allOnPage}
                    onCheckedChange={(v) =>
                      setSel((s) => {
                        const n = new Set(s);
                        view.forEach((r) => (v ? n.add(r.id) : n.delete(r.id)));
                        return n;
                      })
                    }
                    aria-label={L("Select page", "تحديد الصفحة")}
                  />
                </th>
                <th className={cn(cell, "text-start font-medium")}>
                  <SortBtn k="ref">{L("Reference", "المرجع")}</SortBtn>
                </th>
                <th className={cn(cell, "text-start font-medium")}>
                  <SortBtn k="date">{L("Date", "التاريخ")}</SortBtn>
                </th>
                <th className={cn(cell, "text-start font-medium")}>
                  {L("Document type", "نوع المستند")}
                </th>
                <th className={cn(cell, "text-start font-medium")}>{L("Entity", "الكيان")}</th>
                <th className={cn(cell, "text-end font-medium")}>
                  <SortBtn k="amount" end>
                    {L("Amount", "المبلغ")}
                  </SortBtn>
                </th>
                <th className={cn(cell, "text-start font-medium")}>{L("Status", "الحالة")}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {view.map((r: Row) => (
                <tr key={r.id} className={cn("hover:bg-muted/40", sel.has(r.id) && "bg-primary/5")}>
                  <td className={cell}>
                    <Checkbox
                      checked={sel.has(r.id)}
                      onCheckedChange={(v) =>
                        setSel((s) => {
                          const n = new Set(s);
                          if (v) n.add(r.id);
                          else n.delete(r.id);
                          return n;
                        })
                      }
                      aria-label={r.ref}
                    />
                  </td>
                  <td className={cell}>
                    <button
                      type="button"
                      className="font-mono text-primary hover:underline"
                      onClick={() =>
                        onOpen({
                          id: `doc:${r.ref}`,
                          title: { en: `${r.type.en} #${r.ref}`, ar: `${r.type.ar} #${r.ref}` },
                        })
                      }
                    >
                      <bdi dir="ltr">{r.ref}</bdi>
                    </button>
                  </td>
                  <td className={cell}>
                    <bdi dir="ltr">{r.date}</bdi>
                  </td>
                  <td className={cell}>{r.type[lang]}</td>
                  <td className={cn(cell, "whitespace-nowrap")}>{r.entity}</td>
                  <td className={cn(cell, "text-end font-medium whitespace-nowrap")}>
                    <bdi dir="ltr">{money(r.amount, r.currency)}</bdi>
                  </td>
                  <td className={cell}>
                    <StatusPill status={r.status} lang={lang} />
                  </td>
                </tr>
              ))}
              {view.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-muted-foreground">
                    {L("No entries match the filter.", "لا توجد قيود مطابقة.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-xs text-muted-foreground cc-num">
          <span>
            {L(
              `${rows.length === 0 ? 0 : cur * per + 1}–${Math.min(rows.length, cur * per + per)} of ${rows.length}`,
              `${rows.length === 0 ? 0 : cur * per + 1}–${Math.min(rows.length, cur * per + per)} من ${rows.length}`,
            )}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              className="size-7"
              disabled={cur === 0}
              onClick={() => setPage(cur - 1)}
              aria-label={L("Previous page", "الصفحة السابقة")}
            >
              <Prev className="size-3.5" />
            </Button>
            <span className="px-2">
              {cur + 1} / {pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              className="size-7"
              disabled={cur >= pages - 1}
              onClick={() => setPage(cur + 1)}
              aria-label={L("Next page", "الصفحة التالية")}
            >
              <Next className="size-3.5" />
            </Button>
          </div>
        </div>
      </section>

      <div className="grid gap-3 xl:grid-cols-2">
        <section className="rounded-lg border bg-card p-3 shadow-xs">
          <h2 className="mb-2 text-sm font-semibold">
            {L(
              "Revenue & Expense by Region (SAR M)",
              "الإيرادات والمصروفات حسب المنطقة (مليون ريال)",
            )}
          </h2>
          <div className="h-64" dir="ltr">
            <ResponsiveContainer>
              <AreaChart
                data={REGION_SERIES.map((d) => ({ ...d, name: d.m[lang] }))}
                margin={{ left: -16, right: 8 }}
              >
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={axis} reversed={lang === "ar"} />
                <YAxis tick={axis} orientation={lang === "ar" ? "right" : "left"} />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    color: "var(--popover-foreground)",
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area
                  type="monotone"
                  dataKey="gcc"
                  name={L("GCC revenue", "إيرادات الخليج")}
                  stroke="var(--primary)"
                  fill="var(--primary)"
                  fillOpacity={0.15}
                />
                <Area
                  type="monotone"
                  dataKey="mena"
                  name={L("MENA revenue", "إيرادات الشرق الأوسط")}
                  stroke="var(--status-ok)"
                  fill="var(--status-ok)"
                  fillOpacity={0.12}
                />
                <Area
                  type="monotone"
                  dataKey="expense"
                  name={L("Operating expense", "المصروفات التشغيلية")}
                  stroke="var(--status-bad)"
                  fill="transparent"
                  strokeDasharray="4 3"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="rounded-lg border bg-card p-3 shadow-xs">
          <h2 className="mb-2 text-sm font-semibold">
            {L(
              "Supply Chain & Inventory Health (% of SKUs)",
              "صحة سلسلة الإمداد والمخزون (% من الأصناف)",
            )}
          </h2>
          <div className="h-64" dir="ltr">
            <ResponsiveContainer>
              <BarChart
                data={INVENTORY.map((d) => ({ ...d, name: lang === "ar" ? d.ar : d.en }))}
                margin={{ left: -16, right: 8 }}
              >
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={axis} reversed={lang === "ar"} />
                <YAxis tick={axis} orientation={lang === "ar" ? "right" : "left"} />
                <Tooltip
                  cursor={{ fill: "var(--muted)" }}
                  contentStyle={{
                    background: "var(--popover)",
                    border: "1px solid var(--border)",
                    color: "var(--popover-foreground)",
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  dataKey="healthy"
                  stackId="a"
                  name={L("Healthy", "سليم")}
                  fill="var(--status-ok)"
                />
                <Bar
                  dataKey="low"
                  stackId="a"
                  name={L("Low stock", "مخزون منخفض")}
                  fill="var(--status-warn)"
                />
                <Bar
                  dataKey="stockout"
                  stackId="a"
                  name={L("Stock-out", "نفاد")}
                  fill="var(--status-bad)"
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
}
