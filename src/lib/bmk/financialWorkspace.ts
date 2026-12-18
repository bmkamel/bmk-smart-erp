import { z } from "zod";
import { decimalText } from "./decimalText";

export const settingsSchema = z.object({
  company_id: z.string(),
  base_currency: z.string().min(1),
  country_code: z.string().nullable(),
  tax_regime: z.string().nullable(),
  fiscal_calendar: z.string().nullable(),
  posting_policy: z
    .enum(["direct", "maker_checker_poster"])
    .optional()
    .default("maker_checker_poster"),
  group_default_country: z.string().nullable(),
  group_presentation_currency: z.string().nullable(),
});
export const referenceSchema = z.object({
  countries: z.array(
    z.object({
      code: z.string(),
      name_en: z.string(),
      name_ar: z.string(),
      default_currency: z.string().nullable(),
    }),
  ),
  currencies: z.array(
    z.object({
      code: z.string(),
      name_en: z.string(),
      name_ar: z.string(),
      decimals: z.number().int(),
    }),
  ),
});
export const numberingSchema = z.object({
  schemes: z.array(
    z.object({
      id: z.string(),
      company_id: z.string().nullable(),
      entity_type: z.string(),
      prefix: z.string(),
      suffix: z.string(),
      separator: z.string(),
      pad: z.number().int(),
      seq_next: z.union([z.string(), z.number()]),
      active: z.boolean(),
    }),
  ),
});
const amount = z.string().refine((v) => {
  try {
    decimalText(v);
    return true;
  } catch {
    return false;
  }
});
const dates = { from: z.string(), to: z.string() };
const account = {
  code: z.string(),
  name: z.string(),
  name_ar: z.string().nullable().optional(),
  name_en: z.string().nullable().optional(),
  category: z.string().nullable(),
};
export const statementSchema = z.object({
  ...dates,
  income_statement: z.object({
    revenue: amount,
    expense: amount,
    net_income: amount,
    lines: z.array(z.object({ ...account, amount })),
  }),
  balance_sheet: z.object({
    assets: amount,
    liabilities: amount,
    equity_contributed: amount,
    retained_earnings: amount,
    equity_total: amount,
    balanced: z.boolean(),
    as_of: z.string(),
    lines: z.array(z.object({ ...account, balance: amount })),
  }),
});
export const cashFlowSchema = z.object({
  ...dates,
  operating: amount,
  investing: amount,
  financing: amount,
  net_change: amount,
  opening_cash: amount,
  closing_cash: amount,
  reconciles: z.boolean(),
  lines: z.array(
    z.object({
      section: z.string(),
      code: z.string(),
      name: z.string(),
      name_ar: z.string().nullable().optional(),
      name_en: z.string().nullable().optional(),
      amount,
    }),
  ),
});
export const trialBalanceSchema = z.object({
  ...dates,
  total_debit: amount,
  total_credit: amount,
  balanced: z.boolean(),
  lines: z.array(z.object({ ...account, debit: amount, credit: amount, balance: amount })),
});
function formatDecimal(sum: bigint, scale: number): string {
  const negative = sum < 0n,
    digits = (negative ? -sum : sum).toString().padStart(scale + 1, "0");
  const whole = scale ? digits.slice(0, -scale) : digits;
  const fraction = scale ? digits.slice(-scale).replace(/0+$/, "") : "";
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}
function decimalUnits(values: string[]): { units: bigint[]; scale: number } {
  const parts = values.map((value) => {
    decimalText(value);
    const [whole = "0", fraction = ""] = value.replace(/^[+-]/, "").split(".");
    return { whole: whole || "0", fraction, negative: value.startsWith("-") };
  });
  const scale = Math.max(0, ...parts.map((p) => p.fraction.length));
  const units = parts.map((p) => {
    const value = BigInt(p.whole + p.fraction.padEnd(scale, "0"));
    return p.negative ? -value : value;
  });
  return { units, scale };
}
export function decimalTextSum(values: string[]): string {
  const { units, scale } = decimalUnits(values);
  return formatDecimal(
    units.reduce((a, b) => a + b, 0n),
    scale,
  );
}
export function decimalTextSubtract(a: string, b: string): string {
  const { units, scale } = decimalUnits([a, b]);
  return formatDecimal(units[0]! - units[1]!, scale);
}
export function decimalTextEqual(a: string, b: string): boolean {
  const { units } = decimalUnits([a, b]);
  return units[0] === units[1];
}
export const dimensions = [
  "cost_center",
  "profit_center",
  "department",
  "segment",
  "functional_area",
] as const;
export const dimensionSchema = z.object({
  ...dates,
  dimension: z.enum(dimensions),
  rows: z.array(
    z.object({ key: z.string().nullable(), debit: amount, credit: amount, balance: amount }),
  ),
});
export function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const d = new Date(value + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
export function validateRange(from: string, to: string) {
  if (!validDate(from) || !validDate(to) || from > to) throw new Error("Invalid date range");
  return { p_from: from, p_to: to };
}
export function verifiedPeriod<T extends { from: string; to: string }>(
  data: T,
  from: string,
  to: string,
): T {
  if (data.from !== from || data.to !== to) throw new Error("Unexpected report period");
  return data;
}
export function sequenceValue(value: string | number): string | null {
  if (typeof value === "number" && !Number.isSafeInteger(value)) return null;
  const s = String(value);
  return /^\d+$/.test(s) && BigInt(s) > 0n && BigInt(s) <= 9223372036854775807n ? s : null;
}
export function numberingArgs(input: {
  entity_type: string;
  prefix: string;
  suffix: string;
  separator: string;
  pad: string;
  next: string;
}) {
  const pad = Number(input.pad),
    next = sequenceValue(input.next);
  if (
    !input.entity_type ||
    !/^\d+$/.test(input.pad) ||
    !Number.isInteger(pad) ||
    pad < 1 ||
    pad > 12 ||
    next === null
  )
    throw new Error("Invalid numbering");
  return {
    p_entity_type: input.entity_type,
    p_prefix: input.prefix,
    p_suffix: input.suffix,
    p_separator: input.separator,
    p_pad: pad,
    p_seq_start: next,
  };
}
/** Preserve decimal strings. Protect text cells from spreadsheet formula injection. */
export function csvCell(value: string, numeric = false) {
  if (numeric) decimalText(value);
  const safe = !numeric && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}
export function reportCsv(headers: string[], rows: string[][], numericColumns: number[]) {
  return (
    "\uFEFF" +
    [
      headers.map((v) => csvCell(v)).join(","),
      ...rows.map((row) => {
        if (row.length !== headers.length) throw new Error("Invalid report row");
        return row.map((v, i) => csvCell(v, numericColumns.includes(i))).join(",");
      }),
    ].join("\r\n")
  );
}
