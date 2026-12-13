import { implementationCenterCopy } from "@/lib/i18n";

export type WorkspaceSection = "financials" | "commercial" | "education" | "administration";
export type WorkspaceItem = {
  id: string;
  en: string;
  ar: string;
  section: WorkspaceSection;
  module?: string;
  kind: "dedicated" | "generic";
};
type AreaSummary = {
  id: string;
  en: string;
  ar: string;
  section: Exclude<WorkspaceSection, "administration">;
  module: string;
};

const DEDICATED: WorkspaceItem[] = [
  {
    id: "implementation",
    ...implementationCenterCopy.title,
    section: "administration",
    kind: "dedicated",
  },
  {
    id: "configuration",
    en: "Configuration center",
    ar: "مركز التهيئة",
    section: "administration",
    kind: "dedicated",
  },
  {
    id: "financial-reports",
    en: "Financial reports",
    ar: "التقارير المالية",
    section: "financials",
    module: "gl",
    kind: "dedicated",
  },
  {
    id: "journal",
    en: "Journal entries",
    ar: "القيود المحاسبية",
    section: "financials",
    module: "gl",
    kind: "dedicated",
  },
  {
    id: "ar",
    en: "Customer invoices",
    ar: "فواتير العملاء",
    section: "financials",
    module: "ar",
    kind: "dedicated",
  },
  {
    id: "ap",
    en: "Supplier invoices",
    ar: "فواتير الموردين",
    section: "financials",
    module: "ap",
    kind: "dedicated",
  },
  {
    id: "treasury",
    en: "Cash and payments",
    ar: "النقدية والمدفوعات",
    section: "financials",
    module: "treasury",
    kind: "dedicated",
  },
  {
    id: "inventory",
    en: "Stock movements",
    ar: "حركات المخزون",
    section: "commercial",
    module: "inventory",
    kind: "dedicated",
  },
  {
    id: "masterdata",
    en: "Master data",
    ar: "البيانات الرئيسية",
    section: "administration",
    kind: "dedicated",
  },
  {
    id: "partners",
    en: "Business partners",
    ar: "شركاء الأعمال",
    section: "administration",
    kind: "dedicated",
  },
  {
    id: "modules",
    en: "Module activation (group admins)",
    ar: "تفعيل الوحدات (مسؤولو المجموعة)",
    section: "administration",
    kind: "dedicated",
  },
];

/** Presentation only: the server must independently authorize every operation. */
export function workspaceItems(
  enabled: readonly string[] | null,
  areas: readonly AreaSummary[],
): WorkspaceItem[] {
  if (!enabled) return [];
  const modules = new Set(enabled);
  return [
    ...DEDICATED.filter((item) => !item.module || modules.has(item.module)),
    ...areas
      .filter((area) => modules.has(area.module))
      .map((area): WorkspaceItem => ({
        ...area,
        id: "area:" + area.id,
        kind: "generic",
      })),
  ];
}
