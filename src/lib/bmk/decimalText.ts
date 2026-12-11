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
