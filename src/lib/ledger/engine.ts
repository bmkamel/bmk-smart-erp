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

const MAX_SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);
const MONEY_TEXT = /^(-?)(\d+)(?:\.(\d+))?$/;

/** Convert a finite decimal number to exact cents without rounding excess precision. */
function parseCents(amount: number): bigint | null {
  if (!Number.isFinite(amount)) return null;
  const match = MONEY_TEXT.exec(amount.toString());
  if (!match) return null;

  const whole = match[2];
  if (whole === undefined) return null;
  const fraction = match[3] ?? "";
  if (fraction.length > 2) return null;

  let value = BigInt(whole) * 100n + BigInt((fraction + "00").slice(0, 2));
  if (match[1] === "-") value = -value;
  return value >= -MAX_SAFE_CENTS && value <= MAX_SAFE_CENTS ? value : null;
}

function requireCents(amount: number): bigint {
  const value = parseCents(amount);
  if (value === null) throw new RangeError("Amount cannot be represented as safe cents");
  return value;
}

function amountFromCents(cents: bigint): number {
  if (cents < -MAX_SAFE_CENTS || cents > MAX_SAFE_CENTS)
    throw new RangeError("Total cannot be represented as safe cents");
  return Number(cents) / 100;
}

export function validateEntry(lines: Line[], accounts: Account[]): string | null {
  const codes = new Set(accounts.map((a) => a.code));
  const used = lines.filter((l) => l.debit !== 0 || l.credit !== 0);
  if (used.length < 2) return "minLines";

  let debitTotal = 0n;
  let creditTotal = 0n;
  for (const line of used) {
    if (!codes.has(line.account)) return "badAccount";
    const debit = parseCents(line.debit);
    const credit = parseCents(line.credit);
    if (
      debit === null ||
      credit === null ||
      debit < 0n ||
      credit < 0n ||
      (debit > 0n && credit > 0n)
    )
      return "badAmount";
    debitTotal += debit;
    creditTotal += credit;
    if (
      debitTotal < -MAX_SAFE_CENTS ||
      debitTotal > MAX_SAFE_CENTS ||
      creditTotal < -MAX_SAFE_CENTS ||
      creditTotal > MAX_SAFE_CENTS
    )
      return "badAmount";
  }
  return debitTotal === creditTotal ? null : "unbalanced";
}

export interface TbRow {
  code: string;
  debit: number;
  credit: number;
  balance: number;
}
/** Trial balance; balance is natural-sign (debit-normal for assets/expenses). */
export function trialBalance(entries: Entry[], accounts: Account[]): TbRow[] {
  return accounts.map((account) => {
    let debitTotal = 0n;
    let creditTotal = 0n;
    for (const entry of entries) {
      for (const line of entry.lines) {
        if (line.account === account.code) {
          debitTotal += requireCents(line.debit);
          creditTotal += requireCents(line.credit);
        }
      }
    }
    const debitNormal = account.type === "asset" || account.type === "expense";
    const balance = debitNormal ? debitTotal - creditTotal : creditTotal - debitTotal;
    return {
      code: account.code,
      debit: amountFromCents(debitTotal),
      credit: amountFromCents(creditTotal),
      balance: amountFromCents(balance),
    };
  });
}

export function statements(entries: Entry[], accounts: Account[]) {
  const tb = trialBalance(entries, accounts);
  const accountTypes = new Map(accounts.map((account) => [account.code, account.type]));
  const sumCents = (type: AccountType) =>
    tb.reduce((sum, row) => {
      if (accountTypes.get(row.code) !== type) return sum;
      return sum + requireCents(row.balance);
    }, 0n);

  const revenue = sumCents("revenue");
  const expenses = sumCents("expense");
  const netIncome = revenue - expenses;
  const assets = sumCents("asset");
  const liabilities = sumCents("liability");
  const equity = sumCents("equity") + netIncome;
  return {
    revenue: amountFromCents(revenue),
    expenses: amountFromCents(expenses),
    netIncome: amountFromCents(netIncome),
    assets: amountFromCents(assets),
    liabilities: amountFromCents(liabilities),
    equity: amountFromCents(equity),
    balanced: assets === liabilities + equity,
  };
}
