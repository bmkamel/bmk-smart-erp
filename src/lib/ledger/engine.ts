// Pure double-entry ledger rules for the local demo. Money stays as decimal text
// at the UI boundary and is aggregated as exact integer minor units.
export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
export type CurrencyScale = 0 | 2 | 3;
export interface Account {
  code: string;
  name: { en: string; ar: string };
  type: AccountType;
}
export interface Line {
  account: string;
  debit: string;
  credit: string;
}
export interface Entry {
  no: number;
  date: string;
  memo: string;
  lines: Line[];
}

const MONEY_TEXT = /^(-?)(\d+)(?:\.(\d+))?$/;
const MAX_INPUT_DIGITS = 38;

function isCurrencyScale(decimals: number): decimals is CurrencyScale {
  return decimals === 0 || decimals === 2 || decimals === 3;
}

/** Parse a decimal string without rounding; blank form fields represent zero. */
function parseMinorUnits(amount: string, decimals: number): bigint | null {
  if (!isCurrencyScale(decimals) || amount === undefined || amount === null) return null;
  if (amount === "") return 0n;

  const match = MONEY_TEXT.exec(amount);
  if (!match || match[0] !== amount) return null;

  const whole = match[2];
  if (whole === undefined) return null;
  const fraction = match[3] ?? "";
  if (
    whole.length + fraction.length > MAX_INPUT_DIGITS ||
    fraction.length > decimals
  )
    return null;

  const scale = 10n ** BigInt(decimals);
  const fractionalUnits =
    decimals === 0 ? 0n : BigInt(fraction.padEnd(decimals, "0") || "0");
  const magnitude = BigInt(whole) * scale + fractionalUnits;
  return match[1] === "-" ? -magnitude : magnitude;
}

function amountFromMinorUnits(amount: bigint, decimals: CurrencyScale): string {
  const negative = amount < 0n;
  const magnitude = negative ? -amount : amount;
  const scale = 10n ** BigInt(decimals);
  const whole = magnitude / scale;
  const sign = negative ? "-" : "";

  if (decimals === 0) return `${sign}${whole}`;
  const fraction = String(magnitude % scale).padStart(decimals, "0");
  return `${sign}${whole}.${fraction}`;
}

/** Sum exact decimal strings, returning null if any input is invalid for this scale. */
export function sumMoney(amounts: readonly string[], decimals: CurrencyScale = 2): string | null {
  let total = 0n;
  for (const amount of amounts) {
    const parsed = parseMinorUnits(amount, decimals);
    if (parsed === null) return null;
    total += parsed;
  }
  return amountFromMinorUnits(total, decimals);
}

/** True for nonzero or malformed input, so validation does not silently drop bad text. */
export function hasNonZeroAmount(amount: string, decimals: CurrencyScale = 2): boolean {
  const parsed = parseMinorUnits(amount, decimals);
  return parsed === null || parsed !== 0n;
}

export function validateEntry(
  lines: Line[],
  accounts: Account[],
  decimals: CurrencyScale = 2,
): string | null {
  const codes = new Set(accounts.map((account) => account.code));
  const used = lines.filter(
    (line) =>
      hasNonZeroAmount(line.debit, decimals) || hasNonZeroAmount(line.credit, decimals),
  );
  if (used.length < 2) return "minLines";

  let debitTotal = 0n;
  let creditTotal = 0n;
  for (const line of used) {
    if (!codes.has(line.account)) return "badAccount";
    const debit = parseMinorUnits(line.debit, decimals);
    const credit = parseMinorUnits(line.credit, decimals);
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
  }
  return debitTotal === creditTotal ? null : "unbalanced";
}

export interface TbRow {
  code: string;
  debit: string;
  credit: string;
  balance: string;
}
/** Trial balance; balance is natural-sign (debit-normal for assets/expenses). */
export function trialBalance(
  entries: Entry[],
  accounts: Account[],
  decimals: CurrencyScale = 2,
): TbRow[] {
  return accounts.map((account) => {
    let debitTotal = 0n;
    let creditTotal = 0n;
    for (const entry of entries) {
      for (const line of entry.lines) {
        if (line.account === account.code) {
          const debit = parseMinorUnits(line.debit, decimals);
          const credit = parseMinorUnits(line.credit, decimals);
          if (debit === null || credit === null)
            throw new RangeError("Amount cannot be represented at the currency precision");
          debitTotal += debit;
          creditTotal += credit;
        }
      }
    }
    const debitNormal = account.type === "asset" || account.type === "expense";
    const balance = debitNormal ? debitTotal - creditTotal : creditTotal - debitTotal;
    return {
      code: account.code,
      debit: amountFromMinorUnits(debitTotal, decimals),
      credit: amountFromMinorUnits(creditTotal, decimals),
      balance: amountFromMinorUnits(balance, decimals),
    };
  });
}

export function statements(
  entries: Entry[],
  accounts: Account[],
  decimals: CurrencyScale = 2,
) {
  const tb = trialBalance(entries, accounts, decimals);
  const accountTypes = new Map(accounts.map((account) => [account.code, account.type]));
  const sumCents = (type: AccountType) =>
    tb.reduce((sum, row) => {
      if (accountTypes.get(row.code) !== type) return sum;
      const parsed = parseMinorUnits(row.balance, decimals);
      if (parsed === null)
        throw new RangeError("Balance cannot be represented at the currency precision");
      return sum + parsed;
    }, 0n);

  const revenue = sumCents("revenue");
  const expenses = sumCents("expense");
  const netIncome = revenue - expenses;
  const assets = sumCents("asset");
  const liabilities = sumCents("liability");
  const equity = sumCents("equity") + netIncome;
  return {
    revenue: amountFromMinorUnits(revenue, decimals),
    expenses: amountFromMinorUnits(expenses, decimals),
    netIncome: amountFromMinorUnits(netIncome, decimals),
    assets: amountFromMinorUnits(assets, decimals),
    liabilities: amountFromMinorUnits(liabilities, decimals),
    equity: amountFromMinorUnits(equity, decimals),
    balanced: assets === liabilities + equity,
  };
}
