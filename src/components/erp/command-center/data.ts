import {
  LayoutDashboard,
  Landmark,
  Boxes,
  ShoppingCart,
  Factory,
  Handshake,
  Users,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";

export type Lang = "en" | "ar";
export type Text = { en: string; ar: string };
export type NavLeaf = { id: string } & Text;
export type NavGroup = { id: string; icon: LucideIcon; leaves: NavLeaf[] } & Text;

const leaf = (id: string, en: string, ar: string): NavLeaf => ({ id, en, ar });

export const NAV: NavGroup[] = [
  {
    id: "dash",
    icon: LayoutDashboard,
    en: "Dashboard",
    ar: "لوحة القيادة",
    leaves: [
      leaf("exec", "Executive Overview", "النظرة التنفيذية"),
      leaf("fin-analytics", "Financial Analytics", "التحليلات المالية"),
    ],
  },
  {
    id: "fin",
    icon: Landmark,
    en: "Finance & Accounting",
    ar: "المالية والمحاسبة",
    leaves: [
      leaf("gl", "General Ledger", "الأستاذ العام"),
      leaf("ar", "Accounts Receivable", "الذمم المدينة"),
      leaf("ap", "Accounts Payable", "الذمم الدائنة"),
      leaf("cash", "Cash & Bank", "النقدية والبنوك"),
      leaf("vat", "Tax / VAT", "الضريبة / القيمة المضافة"),
      leaf("fa", "Fixed Assets", "الأصول الثابتة"),
    ],
  },
  {
    id: "scm",
    icon: Boxes,
    en: "Supply Chain & Inventory",
    ar: "سلسلة الإمداد والمخزون",
    leaves: [
      leaf("wh", "Warehouses", "المستودعات"),
      leaf("moves", "Stock Movements", "حركات المخزون"),
      leaf("valuation", "Valuation", "تقييم المخزون"),
    ],
  },
  {
    id: "proc",
    icon: ShoppingCart,
    en: "Procurement",
    ar: "المشتريات",
    leaves: [
      leaf("vendors", "Vendors", "الموردون"),
      leaf("pr", "Purchase Requisitions", "طلبات الشراء"),
      leaf("po", "Purchase Orders", "أوامر الشراء"),
      leaf("rfq", "RFQs", "طلبات عروض الأسعار"),
    ],
  },
  {
    id: "mrp",
    icon: Factory,
    en: "Manufacturing & MRP",
    ar: "التصنيع وتخطيط المواد",
    leaves: [
      leaf("bom", "Bill of Materials", "قوائم المواد"),
      leaf("wo", "Work Orders", "أوامر العمل"),
      leaf("pp", "Production Planning", "تخطيط الإنتاج"),
    ],
  },
  {
    id: "crm",
    icon: Handshake,
    en: "Sales & CRM",
    ar: "المبيعات وإدارة العملاء",
    leaves: [
      leaf("customers", "Customers", "العملاء"),
      leaf("quotes", "Quotations", "عروض الأسعار"),
      leaf("so", "Sales Orders", "أوامر البيع"),
      leaf("invoicing", "Invoicing", "الفوترة"),
    ],
  },
  {
    id: "hcm",
    icon: Users,
    en: "Human Capital Management",
    ar: "إدارة رأس المال البشري",
    leaves: [
      leaf("employees", "Employees", "الموظفون"),
      leaf("payroll", "Payroll", "الرواتب"),
      leaf("attendance", "Attendance", "الحضور"),
    ],
  },
  {
    id: "admin",
    icon: ShieldCheck,
    en: "System Administration",
    ar: "إدارة النظام",
    leaves: [
      leaf("roles", "Roles & Permissions", "الأدوار والصلاحيات"),
      leaf("audit", "Audit Logs", "سجلات التدقيق"),
      leaf("workflows", "Workflows", "مسارات العمل"),
    ],
  },
];

export const ALL_LEAVES = NAV.flatMap((g) => g.leaves.map((l) => ({ ...l, group: g })));

export const ENTITIES = [
  {
    id: "global",
    en: "BMK Global Holding",
    ar: "بي إم كي القابضة العالمية",
    currency: "SAR",
    branches: [
      { id: "ruh", en: "Riyadh HQ", ar: "المقر الرئيسي - الرياض" },
      { id: "dxb", en: "Dubai Branch", ar: "فرع دبي" },
    ],
  },
  {
    id: "ksa",
    en: "BMK Saudi Trading",
    ar: "بي إم كي السعودية للتجارة",
    currency: "SAR",
    branches: [
      { id: "jed", en: "Jeddah", ar: "جدة" },
      { id: "dmm", en: "Dammam", ar: "الدمام" },
    ],
  },
  {
    id: "uae",
    en: "BMK Emirates FZ-LLC",
    ar: "بي إم كي الإمارات",
    currency: "AED",
    branches: [
      { id: "dxb2", en: "Dubai Silicon Oasis", ar: "واحة دبي للسيليكون" },
      { id: "auh", en: "Abu Dhabi", ar: "أبوظبي" },
    ],
  },
] as const;

export type Status = "posted" | "approved" | "paid" | "pending" | "draft" | "overdue" | "rejected";
export const STATUS: Record<Status, { tone: "ok" | "warn" | "bad" } & Text> = {
  posted: { tone: "ok", en: "Posted", ar: "مرحّل" },
  approved: { tone: "ok", en: "Approved", ar: "معتمد" },
  paid: { tone: "ok", en: "Paid", ar: "مدفوع" },
  pending: { tone: "warn", en: "Pending CFO sign-off", ar: "بانتظار اعتماد المدير المالي" },
  draft: { tone: "warn", en: "Draft", ar: "مسودة" },
  overdue: { tone: "bad", en: "Overdue", ar: "متأخر" },
  rejected: { tone: "bad", en: "Rejected", ar: "مرفوض" },
};

export type Row = {
  id: string;
  ref: string;
  date: string;
  type: Text;
  entity: string;
  amount: number;
  currency: string;
  status: Status;
};
const TYPES: Text[] = [
  { en: "Journal Voucher", ar: "قيد يومية" },
  { en: "Purchase Order", ar: "أمر شراء" },
  { en: "Vendor Invoice", ar: "فاتورة مورد" },
  { en: "Sales Invoice", ar: "فاتورة مبيعات" },
  { en: "Intercompany Elimination", ar: "استبعاد بين الشركات" },
];
const STATUSES: Status[] = [
  "posted",
  "pending",
  "approved",
  "draft",
  "overdue",
  "paid",
  "rejected",
  "pending",
];
const PREFIX = ["JV", "PO", "VI", "SI", "IC"];
// Deterministic synthetic rows (no randomness at module scope).
export const ROWS: Row[] = Array.from({ length: 42 }, (_, i) => {
  const t = i % 5;
  const ent = ENTITIES[i % 3] ?? ENTITIES[0];
  return {
    id: `r${i}`,
    ref: `${PREFIX[t] ?? "JV"}-${1042 + i * 7}`,
    date: `2026-${String(10 + (i % 3)).padStart(2, "0")}-${String(1 + ((i * 3) % 28)).padStart(2, "0")}`,
    type: TYPES[t] ?? TYPES[0]!,
    entity: ent.en,
    amount: (Math.round(((i * 7919) % 97000) * 13.37 + 4250) / 100) * 10,
    currency: ent.currency,
    status: STATUSES[i % STATUSES.length] ?? "draft",
  };
});

export const MONTHS: Text[] = [
  { en: "Jan", ar: "ينا" },
  { en: "Feb", ar: "فبر" },
  { en: "Mar", ar: "مار" },
  { en: "Apr", ar: "أبر" },
  { en: "May", ar: "ماي" },
  { en: "Jun", ar: "يون" },
  { en: "Jul", ar: "يول" },
  { en: "Aug", ar: "أغس" },
  { en: "Sep", ar: "سبت" },
  { en: "Oct", ar: "أكت" },
  { en: "Nov", ar: "نوف" },
  { en: "Dec", ar: "ديس" },
];
export const REGION_SERIES = MONTHS.map((m, i) => ({
  m,
  gcc: 38 + i * 2.6 + (i % 3) * 3,
  mena: 22 + i * 1.8 + (i % 4) * 2,
  expense: 41 + i * 2.1 + (i % 2) * 4,
}));
export const INVENTORY = [
  { en: "Riyadh DC", ar: "مركز الرياض", healthy: 82, low: 12, stockout: 6 },
  { en: "Jeddah Port", ar: "ميناء جدة", healthy: 74, low: 18, stockout: 8 },
  { en: "Jebel Ali", ar: "جبل علي", healthy: 88, low: 9, stockout: 3 },
  { en: "Dammam", ar: "الدمام", healthy: 69, low: 21, stockout: 10 },
  { en: "Abu Dhabi", ar: "أبوظبي", healthy: 79, low: 15, stockout: 6 },
];
export const SPARK = [31, 34, 33, 38, 41, 39, 45, 48, 47, 52, 55, 59].map((v) => ({ v }));
