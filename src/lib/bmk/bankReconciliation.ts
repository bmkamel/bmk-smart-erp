export type BankStatementLineInput = {
  txn_date: string;
  description: string;
  reference: string;
  amount: string;
};

/** Split one CSV row honouring double-quoted fields and escaped quotes. */
export function splitCsvRow(row: string): string[] {
  const fields: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < row.length; i += 1) {
    const ch = row[i]!;
    if (quoted) {
      if (ch === '"' && row[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else current += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      fields.push(current.trim());
      current = "";
    } else current += ch;
  }
  if (quoted) throw new Error("Unclosed quoted field in statement line");
  fields.push(current.trim());
  return fields;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT = /^[+-]?\d+(\.\d{1,4})?$/;

/**
 * Parse pasted statement CSV: txn_date,description,reference,amount per row.
 * A header row naming txn_date/date is skipped. Amounts stay decimal strings
 * end to end; the server re-validates scope, account and exact match amount.
 */
export function parseBankStatementCsv(text: string): BankStatementLineInput[] {
  const rows = text
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);
  const lines: BankStatementLineInput[] = [];
  for (const [index, row] of rows.entries()) {
    const fields = splitCsvRow(row);
    if (index === 0 && /^(txn_date|date)$/i.test(fields[0] ?? "")) continue;
    if (fields.length !== 4)
      throw new Error(`Statement row ${index + 1} needs date, description, reference, amount`);
    const [txn_date, description, reference, amount] = fields as [string, string, string, string];
    if (!DATE.test(txn_date) || Number.isNaN(Date.parse(txn_date)))
      throw new Error(`Statement row ${index + 1} has an invalid date (YYYY-MM-DD)`);
    if (!AMOUNT.test(amount) || Number(amount) === 0)
      throw new Error(`Statement row ${index + 1} needs a non-zero amount`);
    lines.push({ txn_date, description, reference, amount });
  }
  if (lines.length === 0) throw new Error("No statement lines to import");
  if (lines.length > 500) throw new Error("At most 500 statement lines per import");
  return lines;
}

export function bankImportArgs(
  tenantId: string,
  companyId: string,
  cashAccountId: string,
  lines: BankStatementLineInput[],
) {
  return { t: tenantId, c: companyId, p_cash_account: cashAccountId, p_lines: lines };
}

export function bankMatchArgs(
  tenantId: string,
  companyId: string,
  lineId: string,
  journalId: string | null,
  lineNo: number | null,
) {
  return { t: tenantId, c: companyId, p_line: lineId, p_journal: journalId, p_line_no: lineNo };
}
