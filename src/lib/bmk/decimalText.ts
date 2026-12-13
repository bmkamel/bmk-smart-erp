/**
 * Decimal text at the UI/RPC boundary. Never convert amounts to IEEE-754.
 * Precision/scale, currency and accounting rules are enforced by the server.
 */
export function decimalText(
  raw: unknown,
  mode: "signed" | "nonnegative" | "positive" = "signed",
): string {
  if (typeof raw !== "string") throw new Error("Expected decimal text");
  const value = raw.trim();
  if (value.length > 80 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) {
    throw new Error("Invalid decimal");
  }
  const zero = !/[1-9]/.test(value);
  if (mode === "positive" && (zero || value.startsWith("-")))
    throw new Error("Amount must be positive");
  if (mode === "nonnegative" && value.startsWith("-") && !zero)
    throw new Error("Amount must not be negative");
  return value;
}

/** Compare decimal strings exactly, without converting through IEEE-754. */
export function decimalTextCompare(a: string, b: string): -1 | 0 | 1 {
  const left = decimalText(a);
  const right = decimalText(b);
  const parts = (value: string) => {
    const negative = value.startsWith("-");
    const [whole = "0", fraction = ""] = value.replace(/^[+-]/, "").split(".");
    return { negative, whole: whole.replace(/^0+(?=\d)/, "") || "0", fraction };
  };
  const x = parts(left);
  const y = parts(right);
  const xZero = /^0*$/.test(x.whole) && /^0*$/.test(x.fraction);
  const yZero = /^0*$/.test(y.whole) && /^0*$/.test(y.fraction);
  if (xZero && yZero) return 0;
  if (x.negative !== y.negative) return x.negative ? -1 : 1;
  const scale = Math.max(x.fraction.length, y.fraction.length);
  const toUnits = (part: ReturnType<typeof parts>) => {
    const whole = BigInt(part.whole);
    const fraction = part.fraction.padEnd(scale, "0");
    const units = whole * 10n ** BigInt(scale) + BigInt(fraction || "0");
    return part.negative ? -units : units;
  };
  const aUnits = toUnits(x);
  const bUnits = toUnits(y);
  return aUnits === bUnits ? 0 : aUnits < bUnits ? -1 : 1;
}

export type InvoiceLineInput = { account_id: string; description: string; amount: string };

/** Ignore truly empty placeholders only. Never silently discard an incomplete line. */
export function invoiceLines(lines: readonly InvoiceLineInput[]): InvoiceLineInput[] {
  const result = lines
    .filter((line) => line.account_id.trim() || line.description.trim() || line.amount.trim())
    .map((line) => {
      if (!line.account_id.trim()) throw new Error("Account is required");
      return { ...line, amount: decimalText(line.amount, "positive") };
    });
  if (!result.length) throw new Error("At least one invoice line is required");
  return result;
}

/** Format server decimal strings without rounding or loss of fractional digits. */
export function displayDecimal(raw: string, minFractionDigits = 2): string {
  try {
    const value = decimalText(raw);
    const sign = value.startsWith("-") ? "-" : "";
    const [integer = "", fraction = ""] = value.replace(/^[+-]/, "").split(".");
    const grouped = (integer.replace(/^0+(?=\d)/, "") || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const digits = fraction.padEnd(minFractionDigits, "0");
    return sign + grouped + (digits ? "." + digits : "");
  } catch {
    return raw;
  }
}
