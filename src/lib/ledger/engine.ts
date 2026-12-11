// Pure double-entry ledger rules. Mirrors the database posting guard (balanced, >=2 lines, postable accounts).
export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
export interface Account {
  code: string;
  name: { en: string; ar: string };
  type: AccountType;
}
export interface Line {
  account: string;
  debit: number;
  credit: number;
}
export interface Entry {
  no: number;
  date: string;
  memo: string;
  lines: Line[];
}

const cents = (n: number) => Math.round(n * 100);

export function validateEntry(lines: Line[], accounts: Account[]): string | null {
  const codes = new Set(accounts.map((a) => a.code));
  const used = lines.filter((l) => l.debit || l.credit);
  if (used.length < 2) return "minLines";
  for (const l of used) {
    if (!codes.has(l.account)) return "badAccount";
    if (l.debit < 0 || l.credit < 0 || (l.debit > 0 && l.credit > 0)) return "badAmount";
  }
  const d = used.reduce((s, l) => s + cents(l.debit), 0);
  const c = used.reduce((s, l) => s + cents(l.credit), 0);
  return d === c ? null : "unbalanced";
}

export interface TbRow {
  code: string;
  debit: number;
  credit: number;
  balance: number;
}
/** Trial balance; balance is natural-sign (debit-normal for assets/expenses). */
export function trialBalance(entries: Entry[], accounts: Account[]): TbRow[] {
  return accounts.map((a) => {
    let d = 0,
      c = 0;
    for (const e of entries)
      for (const l of e.lines)
        if (l.account === a.code) {
          d += cents(l.debit);
          c += cents(l.credit);
        }
    const debitNormal = a.type === "asset" || a.type === "expense";
    return {
      code: a.code,
      debit: d / 100,
      credit: c / 100,
      balance: (debitNormal ? d - c : c - d) / 100,
    };
  });
}

export function statements(entries: Entry[], accounts: Account[]) {
  const tb = trialBalance(entries, accounts);
  const sum = (t: AccountType) =>
    tb
      .filter((r) => accounts.find((a) => a.code === r.code)!.type === t)
      .reduce((s, r) => s + cents(r.balance), 0) / 100;
  const revenue = sum("revenue"),
    expenses = sum("expense"),
    netIncome = (cents(revenue) - cents(expenses)) / 100;
  const assets = sum("asset"),
    liabilities = sum("liability"),
    equity = (cents(sum("equity")) + cents(netIncome)) / 100;
  return {
    revenue,
    expenses,
    netIncome,
    assets,
    liabilities,
    equity,
    balanced: cents(assets) === cents(liabilities) + cents(equity),
  };
}
