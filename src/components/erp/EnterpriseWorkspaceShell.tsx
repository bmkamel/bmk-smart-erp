import { useEffect, useState, type ReactNode } from "react";
import {
  BookOpen,
  Boxes,
  ChevronDown,
  GraduationCap,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  ShoppingCart,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { WorkspaceItem } from "@/lib/bmk/workspaceNavigation";
import type { WorkspaceTabs } from "@/lib/bmk/workspaceTabs";
import { cn } from "@/lib/utils";

const groups = [
  { id: "financials", en: "Finance & accounting", ar: "المالية والمحاسبة", icon: BookOpen },
  { id: "supply", en: "Supply chain & inventory", ar: "سلاسل الإمداد والمخزون", icon: Boxes },
  { id: "procurement", en: "Procurement", ar: "المشتريات", icon: ShoppingCart },
  { id: "sales", en: "Sales & customers", ar: "المبيعات والعملاء", icon: ShoppingCart },
  { id: "education", en: "Education", ar: "التعليم", icon: GraduationCap },
  { id: "administration", en: "System administration", ar: "إدارة النظام", icon: Settings },
];
function itemGroup(item: WorkspaceItem) {
  if (item.module === "inventory") return "supply";
  if (item.module === "procurement") return "procurement";
  if (item.module === "sales") return "sales";
  return item.section;
}

export function EnterpriseWorkspaceShell({
  enabled,
  arabic,
  items,
  tabs,
  onNavigate,
  onClose,
  header,
  scopeControl,
  children,
}: {
  enabled: boolean;
  arabic: boolean;
  items: WorkspaceItem[];
  tabs: WorkspaceTabs;
  onNavigate: (id: string) => void;
  onClose: (id: string) => void;
  header: ReactNode;
  scopeControl: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ financials: true });
  const label = (en: string, ar: string) => (arabic ? ar : en);
  useEffect(() => {
    if (!enabled) return;
    const listener = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch((v) => !v);
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [enabled]);
  if (!enabled) return children;
  const navigate = (id: string) => {
    onNavigate(id);
    setMobile(false);
    setSearch(false);
  };
  const sidebar = (compact: boolean) => (
    <nav
      aria-label={label("Workspace modules", "وحدات مساحة العمل")}
      className="flex h-full flex-col bg-sidebar text-sidebar-foreground"
    >
      <div
        className={cn(
          "flex shrink-0 items-center gap-2 border-b border-sidebar-border px-3",
          compact ? "flex-col py-2" : "h-14",
        )}
      >
        <bdi dir="ltr" className="font-bold italic text-sidebar-primary">
          BMK
        </bdi>
        {!compact && (
          <bdi dir="ltr" className="min-w-0 flex-1 truncate text-sm font-semibold">
            Nexus ERP
          </bdi>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="hidden shrink-0 md:inline-flex"
          aria-label={label(
            compact ? "Expand sidebar" : "Collapse sidebar",
            compact ? "توسيع القائمة" : "طي القائمة",
          )}
          onClick={() => setCollapsed((v) => !v)}
        >
          {compact ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto py-2">
        <Button
          variant="ghost"
          className="w-full justify-start rounded-none px-4"
          title={label("Command center", "مركز القيادة")}
          aria-label={label("Command center", "مركز القيادة")}
          aria-current={tabs.active === "home" ? "page" : undefined}
          onClick={() => navigate("home")}
        >
          <LayoutDashboard className="size-4 shrink-0" />
          {!compact && label("Command center", "مركز القيادة")}
        </Button>
        {groups.map((group) => {
          const entries = items.filter((item) => itemGroup(item) === group.id);
          if (!entries.length) return null;
          const open = !!expanded[group.id] && !compact;
          return (
            <div key={group.id}>
              <Button
                variant="ghost"
                className="h-auto min-h-10 w-full justify-start rounded-none px-4 text-start"
                aria-expanded={open}
                title={label(group.en, group.ar)}
                aria-label={label(group.en, group.ar)}
                onClick={() => {
                  setCollapsed(false);
                  setExpanded((v) => ({ ...v, [group.id]: compact || !v[group.id] }));
                }}
              >
                <group.icon className="size-4 shrink-0" />
                {!compact && (
                  <>
                    <span className="min-w-0 flex-1 whitespace-normal text-xs font-semibold">
                      {label(group.en, group.ar)}
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-3 shrink-0 transition-transform motion-reduce:transition-none",
                        open && "rotate-180",
                      )}
                    />
                  </>
                )}
              </Button>
              {open && (
                <div className="border-s border-sidebar-border ms-6 my-1">
                  {entries.map((item) => (
                    <Button
                      key={item.id}
                      variant="ghost"
                      className={cn(
                        "h-auto min-h-8 w-full justify-start rounded-none py-2 ps-4 pe-3 text-start text-xs whitespace-normal",
                        tabs.active === item.id &&
                          "bg-sidebar-accent text-sidebar-accent-foreground font-semibold",
                      )}
                      aria-current={tabs.active === item.id ? "page" : undefined}
                      onClick={() => navigate(item.id)}
                    >
                      {label(item.en, item.ar)}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="border-t border-sidebar-border p-3 text-xs text-sidebar-foreground">
        {!compact && label("Cloud ERP", "Cloud ERP")}
      </div>
    </nav>
  );
  return (
    <div
      dir={arabic ? "rtl" : "ltr"}
      className="enterprise-workspace cc-shell flex h-dvh min-w-0 overflow-hidden bg-background text-foreground"
    >
      <aside
        className={cn(
          "hidden shrink-0 border-e border-sidebar-border md:block",
          collapsed ? "w-16" : "w-64",
        )}
      >
        {sidebar(collapsed)}
      </aside>
      <Sheet open={mobile} onOpenChange={setMobile}>
        <SheetContent side={arabic ? "right" : "left"} className="w-72 p-0">
          <SheetTitle className="sr-only">
            {label("Workspace modules", "وحدات مساحة العمل")}
          </SheetTitle>
          {sidebar(false)}
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="enterprise-header shrink-0 border-b bg-chrome text-chrome-foreground">
          <div className="flex min-w-0 items-center gap-2 px-3 pt-2">
            <Button
              className="md:hidden shrink-0"
              variant="ghost"
              size="icon"
              aria-label={label("Open menu", "فتح القائمة")}
              onClick={() => setMobile(true)}
            >
              <Menu className="size-4" />
            </Button>
            <div className="min-w-0 flex-1">{scopeControl}</div>
            <Button
              variant="outline"
              className="shrink-0 text-xs"
              aria-label={label("Search workspaces", "البحث في مساحات العمل")}
              onClick={() => setSearch(true)}
            >
              <Search className="size-4" />
              <span className="hidden sm:inline">{label("Search", "بحث")}</span>
              <kbd className="hidden lg:inline" dir="ltr">
                Ctrl K
              </kbd>
            </Button>
          </div>
          {header}
        </div>
        <div
          role="tablist"
          aria-label={label("Open screens", "الشاشات المفتوحة")}
          className="flex h-10 shrink-0 items-end gap-1 overflow-x-auto border-b bg-muted/50 px-3"
        >
          {tabs.open.map((id) => {
            const item = items.find((i) => i.id === id);
            const title = item ? label(item.en, item.ar) : label("Command center", "مركز القيادة");
            return (
              <div
                key={id}
                className={cn(
                  "flex h-9 shrink-0 items-center rounded-t-md border border-b-0",
                  tabs.active === id
                    ? "bg-background border-border"
                    : "border-transparent text-muted-foreground",
                )}
              >
                <Button
                  variant="ghost"
                  role="tab"
                  id={`workspace-tab-${id}`}
                  aria-controls={`workspace-panel-${id}`}
                  aria-selected={tabs.active === id}
                  className="h-8 max-w-60 rounded-none px-3 text-xs"
                  onClick={() => navigate(id)}
                >
                  {title}
                </Button>
                {id !== "home" && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7 me-1"
                    aria-label={label(`Close ${title}`, `إغلاق ${title}`)}
                    onClick={() => onClose(id)}
                  >
                    <X className="size-3" />
                  </Button>
                )}
              </div>
            );
          })}
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-auto">{children}</div>
      </div>
      <Dialog open={search} onOpenChange={setSearch}>
        <DialogContent className="p-0 overflow-hidden" dir={arabic ? "rtl" : "ltr"}>
          <DialogTitle className="sr-only">
            {label("Search workspaces", "البحث في مساحات العمل")}
          </DialogTitle>
          <Command>
            <CommandInput
              placeholder={label("Search modules and reports…", "ابحث في الوحدات والتقارير…")}
            />
            <CommandList>
              <CommandEmpty>{label("No available matches", "لا توجد نتائج متاحة")}</CommandEmpty>
              <CommandGroup>
                <CommandItem value="Command center مركز القيادة" onSelect={() => navigate("home")}>
                  <LayoutDashboard className="size-4" />
                  {label("Command center", "مركز القيادة")}
                </CommandItem>
                {items.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={`${item.en} ${item.ar}`}
                    onSelect={() => navigate(item.id)}
                  >
                    <BookOpen className="size-4" />
                    {label(item.en, item.ar)}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}
