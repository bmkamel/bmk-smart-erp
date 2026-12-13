import { decimalText } from "./decimalText";
import { validDate } from "./financialWorkspace";

export type JournalInput = { account_id: string; side: string; amount: string };
export type FiscalPeriod = {
  id: string;
  code: string;
  starts_on: string;
  ends_on: string;
  is_open: boolean;
};

/** Exact integer arithmetic at the existing journal's six-decimal scale. */
export function journalUnits(raw: string): bigint {
  const value = decimalText(raw, "nonnegative").replace(/^\+/, "");
  const [whole = "", fraction = ""] = value.split(".");
  if (fraction.length > 6 || value.startsWith("-")) throw new Error("Invalid journal precision");
  return BigInt(whole || "0") * 1000000n + BigInt(fraction.padEnd(6, "0"));
}
export function unitsText(n: bigint): string {
  const sign = n < 0n ? "-" : "",
    v = n < 0n ? -n : n;
  return sign + String(v / 1000000n) + "." + String(v % 1000000n).padStart(6, "0");
}
export function journalTotals(lines: readonly JournalInput[]) {
  let debit = 0n,
    credit = 0n;
  for (const row of lines) {
    if (row.side !== "debit" && row.side !== "credit") throw new Error("Invalid side");
    const n = journalUnits(row.amount);
    if (row.side === "debit") debit += n;
    else credit += n;
  }
  return {
    debit: unitsText(debit),
    credit: unitsText(credit),
    difference: unitsText(debit - credit),
    balanced: debit > 0n && debit === credit,
  };
}
export function checkedJournalLines(
  lines: readonly JournalInput[],
  accounts: readonly { id: string }[],
) {
  if (lines.length < 2 || lines.length > 500) throw new Error("Invalid line count");
  const ids = new Set(accounts.map((x) => x.id));
  const result = lines.map((row) => {
    if (!ids.has(row.account_id) || journalUnits(row.amount) <= 0n) throw new Error("Invalid line");
    return {
      account_id: row.account_id,
      debit: row.side === "debit" ? row.amount : "0",
      credit: row.side === "credit" ? row.amount : "0",
    };
  });
  if (!journalTotals(lines).balanced) throw new Error("Unbalanced journal");
  return result;
}
export function checkedJournalDate(periods: readonly FiscalPeriod[], id: string, date: string) {
  const p = periods.find((x) => x.id === id);
  if (!p?.is_open || !validDate(date) || date < p.starts_on || date > p.ends_on)
    throw new Error("Date outside open period");
  return { period: id, entry_day: date };
}
export function nextJournalCursor(
  entries: readonly { id: string; entry_date: string }[],
  hasMore: boolean,
) {
  if (!hasMore) return null;
  const last = entries[entries.length - 1];
  if (!last || !validDate(last.entry_date)) throw new Error("Invalid page cursor");
  return { after_date: last.entry_date, after_id: last.id };
}
