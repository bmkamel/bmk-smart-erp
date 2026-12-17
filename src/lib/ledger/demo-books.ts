import type { Account, Entry } from "./engine";
export const demoAccounts: Account[] = [
  { code: "1100", name: { en: "Cash at bank", ar: "النقد في البنك" }, type: "asset" },
  { code: "1200", name: { en: "Accounts receivable", ar: "الذمم المدينة" }, type: "asset" },
  { code: "1500", name: { en: "Equipment", ar: "المعدات" }, type: "asset" },
  { code: "2100", name: { en: "Accounts payable", ar: "الذمم الدائنة" }, type: "liability" },
  {
    code: "2200",
    name: { en: "VAT payable", ar: "ضريبة القيمة المضافة المستحقة" },
    type: "liability",
  },
  { code: "3100", name: { en: "Share capital", ar: "رأس المال" }, type: "equity" },
  { code: "4100", name: { en: "Sales revenue", ar: "إيرادات المبيعات" }, type: "revenue" },
  { code: "5100", name: { en: "Salaries expense", ar: "مصروف الرواتب" }, type: "expense" },
  { code: "5200", name: { en: "Rent expense", ar: "مصروف الإيجار" }, type: "expense" },
];
export const demoEntries: Entry[] = [
  {
    no: 1,
    date: "2026-01-01",
    memo: "Capital injection",
    lines: [
      { account: "1100", debit: "500000", credit: "0" },
      { account: "3100", debit: "0", credit: "500000" },
    ],
  },
  {
    no: 2,
    date: "2026-01-05",
    memo: "Equipment on credit",
    lines: [
      { account: "1500", debit: "120000", credit: "0" },
      { account: "2100", debit: "0", credit: "120000" },
    ],
  },
  {
    no: 3,
    date: "2026-01-20",
    memo: "Invoice INV-001 + 5% VAT",
    lines: [
      { account: "1200", debit: "210000", credit: "0" },
      { account: "4100", debit: "0", credit: "200000" },
      { account: "2200", debit: "0", credit: "10000" },
    ],
  },
  {
    no: 4,
    date: "2026-01-31",
    memo: "January payroll and rent",
    lines: [
      { account: "5100", debit: "85000", credit: "0" },
      { account: "5200", debit: "25000", credit: "0" },
      { account: "1100", debit: "0", credit: "110000" },
    ],
  },
];
