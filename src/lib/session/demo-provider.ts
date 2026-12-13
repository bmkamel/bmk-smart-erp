import type { Persona, Session, SessionProvider, Tenant } from "./types";

// SYNTHETIC DEMO DATA — fictional organizations, no real people or credentials.
const tenant: Tenant = {
  id: "t-demo",
  code: "DEMO-TNT",
  name: { en: "Demo Tenant", ar: "المستأجر التجريبي" },
  groups: [
    {
      id: "g-nile",
      code: "GRP-NILE",
      name: { en: "Nile Demo Holding", ar: "مجموعة النيل التجريبية" },
      companies: [
        {
          id: "c-nt",
          code: "CO-NT01",
          name: { en: "Nile Trading Co.", ar: "شركة النيل للتجارة" },
          branches: [
            {
              id: "b-cai",
              code: "BR-CAI",
              name: { en: "Cairo HQ", ar: "المقر الرئيسي - القاهرة" },
            },
            { id: "b-alx", code: "BR-ALX", name: { en: "Alexandria", ar: "الإسكندرية" } },
            { id: "b-asw", code: "BR-ASW", name: { en: "Aswan", ar: "أسوان" } },
          ],
        },
        {
          id: "c-nl",
          code: "CO-NL02",
          name: { en: "Nile Logistics LLC", ar: "النيل للخدمات اللوجستية" },
          branches: [
            { id: "b-gzh", code: "BR-GZH", name: { en: "Giza Hub", ar: "مركز الجيزة" } },
            { id: "b-sue", code: "BR-SUE", name: { en: "Suez Port", ar: "ميناء السويس" } },
          ],
        },
      ],
    },
    {
      id: "g-gulf",
      code: "GRP-GULF",
      name: { en: "Gulf Demo Ventures", ar: "مشاريع الخليج التجريبية" },
      companies: [
        {
          id: "c-gi",
          code: "CO-GI03",
          name: { en: "Gulf Industries", ar: "صناعات الخليج" },
          branches: [
            { id: "b-ruh", code: "BR-RUH", name: { en: "Riyadh Plant", ar: "مصنع الرياض" } },
            { id: "b-dxb", code: "BR-DXB", name: { en: "Dubai Office", ar: "مكتب دبي" } },
          ],
        },
      ],
    },
  ],
};

const personas: Persona[] = [
  {
    id: "sys",
    note: { en: "All companies and branches", ar: "جميع الشركات والفروع" },
    session: {
      userId: "demo-sys",
      displayName: { en: "Demo System Admin", ar: "مدير النظام (تجريبي)" },
      role: "system_admin",
      tenantId: tenant.id,
      isDemo: true,
      assignments: [
        { companyId: "c-nt", branchIds: ["b-cai", "b-alx", "b-asw"] },
        { companyId: "c-nl", branchIds: ["b-gzh", "b-sue"] },
        { companyId: "c-gi", branchIds: ["b-ruh", "b-dxb"] },
      ],
    },
  },
  {
    id: "grp",
    note: { en: "Nile group only, limited branches", ar: "مجموعة النيل فقط بفروع محددة" },
    session: {
      userId: "demo-grp",
      displayName: { en: "Demo Group Admin", ar: "مدير المجموعة (تجريبي)" },
      role: "group_admin",
      tenantId: tenant.id,
      isDemo: true,
      assignments: [
        { companyId: "c-nt", branchIds: ["b-cai", "b-alx"] },
        { companyId: "c-nl", branchIds: ["b-sue"] },
      ],
    },
  },
  {
    id: "co",
    note: { en: "One company, one branch", ar: "شركة واحدة وفرع واحد" },
    session: {
      userId: "demo-co",
      displayName: { en: "Demo Company Admin", ar: "مدير الشركة (تجريبي)" },
      role: "company_admin",
      tenantId: tenant.id,
      isDemo: true,
      assignments: [{ companyId: "c-gi", branchIds: ["b-dxb"] }],
    },
  },
  {
    id: "none",
    note: { en: "No assignments — empty access", ar: "بدون صلاحيات — وصول فارغ" },
    session: {
      userId: "demo-none",
      displayName: { en: "Demo Unassigned User", ar: "مستخدم بدون تعيين (تجريبي)" },
      role: "company_admin",
      tenantId: tenant.id,
      isDemo: true,
      assignments: [],
    },
  },
];

const KEY = "bmk-demo-session";
const TTL_MS = 30 * 60 * 1000;

function store(s: Session | null) {
  if (typeof window === "undefined") return;
  if (s) window.sessionStorage.setItem(KEY, JSON.stringify(s));
  else window.sessionStorage.removeItem(KEY);
}

export const demoSessionProvider: SessionProvider = {
  kind: "demo",
  listPersonas: () => personas,
  getTenant: (id) => (id === tenant.id ? tenant : undefined),
  signIn(personaId, now) {
    const p = personas.find((x) => x.id === personaId);
    if (!p) throw new Error("Unknown demo persona");
    const s: Session = { ...p.session, expiresAt: now + TTL_MS };
    store(s);
    return s;
  },
  restore() {
    if (typeof window === "undefined") return null;
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Session;
    } catch {
      return null;
    }
  },
  signOut: () => store(null),
  expireNow() {
    const s = demoSessionProvider.restore(0);
    if (!s) return null;
    const e = { ...s, expiresAt: 0 };
    store(e);
    return e;
  },
};
