import { decimalText, decimalTextCompare } from "@/lib/bmk/decimalText";
import { decimalTextEqual, decimalTextSum, validDate } from "@/lib/bmk/financialWorkspace";

export type RecurringLineInput = {
  account_id: string;
  debit: string;
  credit: string;
};

export type RecurringFrequency = "MONTHLY" | "QUARTERLY" | "YEARLY";
const frequencies: readonly RecurringFrequency[] = ["MONTHLY", "QUARTERLY", "YEARLY"];

export function recurringTemplateArgs(input: {
  code: string;
  name: string;
  description: string;
  frequency: string;
  nextRun: string;
  lines: readonly RecurringLineInput[];
  accountIds: ReadonlySet<string>;
}) {
  const code = input.code.trim();
  const name = input.name.trim();
  const frequency = input.frequency;
  if (!code || !name) throw new Error("Code and name are required");
  if (!frequencies.includes(frequency as RecurringFrequency)) throw new Error("Invalid frequency");
  if (!validDate(input.nextRun)) throw new Error("Invalid next-run date");

  const lines = input.lines
    .filter((line) => line.account_id.trim() || line.debit.trim() || line.credit.trim())
    .map((line) => {
      const accountId = line.account_id.trim();
      if (!accountId || !input.accountIds.has(accountId))
        throw new Error("Choose an available leaf account");
      const debit = decimalText(line.debit.trim() || "0", "nonnegative");
      const credit = decimalText(line.credit.trim() || "0", "nonnegative");
      const hasDebit = decimalTextCompare(debit, "0") > 0;
      const hasCredit = decimalTextCompare(credit, "0") > 0;
      if (hasDebit === hasCredit) throw new Error("Each line needs either a debit or a credit");
      return { account_id: accountId, debit, credit };
    });

  if (lines.length < 2) throw new Error("At least two journal lines are required");
  const debits = decimalTextSum(lines.map((line) => line.debit));
  const credits = decimalTextSum(lines.map((line) => line.credit));
  if (!decimalTextEqual(debits, credits) || decimalTextCompare(debits, "0") <= 0)
    throw new Error("Template debits and credits must balance");

  return {
    p_code: code,
    p_name: name,
    p_desc: input.description.trim() || null,
    p_frequency: frequency as RecurringFrequency,
    p_next_run: input.nextRun,
    p_template: lines,
    p_active: true,
  };
}
