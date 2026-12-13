import { useMemo, useState } from "react";
import {
  BookOpen,
  Building2,
  Calculator,
  GraduationCap,
  LayoutGrid,
  Search,
  Settings,
  ShoppingCart,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { WorkspaceItem } from "@/lib/bmk/workspaceNavigation";

const sections = [
  { id: "financials", en: "Financials", ar: "المالية والمحاسبة", icon: Calculator },
  { id: "commercial", en: "Business operations", ar: "العمليات التجارية", icon: ShoppingCart },
  { id: "education", en: "Education", ar: "التعليم", icon: GraduationCap },
  {
    id: "administration",
    en: "Configuration and administration",
    ar: "التهيئة والإدارة",
    icon: Settings,
  },
] as const;

export function WorkspaceNavigation({
  items,
  view,
  arabic,
  onNavigate,
}: {
  items: WorkspaceItem[];
  view: string;
  arabic: boolean;
  onNavigate: (id: string) => void;
}) {
  const label = (en: string, ar: string) => (arabic ? ar : en);
  return (
    <nav
      className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-3"
      aria-label={label("Workspace navigation", "التنقل في مساحة العمل")}
    >
      <Button
        type="button"
        variant={view === "home" ? "default" : "outline"}
        onClick={() => onNavigate("home")}
      >
        <LayoutGrid className="size-4" aria-hidden="true" />
        {label("Launchpad", "مركز التطبيقات")}
      </Button>
      <select
        className="min-w-0 flex-1 rounded-md border bg-background p-2 text-sm"
        aria-label={label("Go to workspace", "الانتقال إلى مساحة العمل")}
        value={items.some((item) => item.id === view) ? view : ""}
        onChange={(e) => e.target.value && onNavigate(e.target.value)}
      >
        <option value="">{label("Choose workspace…", "اختر مساحة العمل…")}</option>
        {sections.map((section) => {
          const options = items.filter((item) => item.section === section.id);
          return options.length ? (
            <optgroup key={section.id} label={label(section.en, section.ar)}>
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {label(item.en, item.ar)}
                </option>
              ))}
            </optgroup>
          ) : null;
        })}
      </select>
    </nav>
  );
}

export function NexusLaunchpad({
  items,
  scope,
  arabic,
  onNavigate,
}: {
  items: WorkspaceItem[];
  scope: { group_name: string; company_name: string; branch_name: string };
  arabic: boolean;
  onNavigate: (id: string) => void;
}) {
  const [search, setSearch] = useState("");
  const label = (en: string, ar: string) => (arabic ? ar : en);
  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return items.filter(
      (item) => !query || (item.en + " " + item.ar).toLocaleLowerCase().includes(query),
    );
  }, [search, items]);
  return (
    <section className="grid gap-5" aria-labelledby="nexus-launchpad-title">
      <header className="grid gap-3 border-b pb-4">
        <div className="flex items-center gap-3">
          <Building2 className="size-7 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="nexus-launchpad-title" className="text-xl font-semibold">
              {label("Global operations command center", "مركز قيادة العمليات")}
            </h2>
            <p className="break-words text-sm text-muted-foreground">
              {scope.group_name} / {scope.company_name} / {scope.branch_name}
            </p>
          </div>
        </div>
        <div className="relative">
          <Search
            className="absolute start-3 top-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            className="ps-9"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={label("Find a workspace…", "ابحث عن مساحة عمل…")}
            aria-label={label("Search workspaces", "البحث في مساحات العمل")}
          />
        </div>
        <p className="text-xs text-muted-foreground">
          {label(
            "Modules shown follow company activation. Individual operations remain subject to your server-side permissions.",
            "تظهر الوحدات حسب تفعيل الشركة، وتظل كل عملية خاضعة لصلاحياتك على الخادم.",
          )}
        </p>
      </header>
      {!filtered.length && (
        <p role="status" className="rounded-lg border p-4 text-sm">
          {label("No matching workspaces.", "لا توجد مساحات عمل مطابقة.")}
        </p>
      )}
      {sections.map((section) => {
        const matches = filtered.filter((item) => item.section === section.id);
        if (!matches.length) return null;
        const Icon = section.icon;
        return (
          <section key={section.id} className="grid gap-3">
            <h3 className="flex items-center gap-2 font-semibold">
              <Icon className="size-5 text-primary" aria-hidden="true" />
              {label(section.en, section.ar)}
            </h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {matches.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className="flex min-h-20 min-w-0 items-center gap-3 rounded-lg border bg-card p-4 text-start transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <BookOpen className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium">
                      {label(item.en, item.ar)}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {item.kind === "dedicated"
                        ? label("Workspace", "مساحة عمل")
                        : label("General tools", "أدوات عامة")}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </section>
  );
}
