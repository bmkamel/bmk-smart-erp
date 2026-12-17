export type GovernedPostingKind =
  "depreciation" | "disposal" | "recurring" | "treasury_receipt" | "treasury_payment";
export interface GovernedLine {
  account_id: string;
  debit: number;
  credit: number;
}
export function validateGovernedLines(lines: GovernedLine[]): string | null {
  if (lines.length < 2) return "At least two journal lines required";
  let d = 0,
    c = 0;
  for (const l of lines) {
    if (!l.account_id || l.debit < 0 || l.credit < 0 || (l.debit === 0) === (l.credit === 0))
      return "Each line needs an account and exactly one positive side";
    d += l.debit;
    c += l.credit;
  }
  if (d <= 0 || Math.round(d * 100) !== Math.round(c * 100))
    return "Journal lines must balance exactly";
  return null;
}
export function governedPostingArgs(
  t: string,
  c: string,
  kind: GovernedPostingKind,
  periodId: string,
  date: string,
  description: string,
  lines: GovernedLine[],
) {
  const err = validateGovernedLines(lines);
  if (err) throw new Error(err);
  return {
    t,
    c,
    p_kind: kind,
    p_period_id: periodId,
    p_date: date,
    p_description: description,
    p_lines: lines,
  };
}
