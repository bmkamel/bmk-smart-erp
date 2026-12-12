export type FxRevaluationAction = "approve" | "post" | "cancel";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireUuid(value: string, field: string) {
  const normalized = value.trim();
  if (!UUID.test(normalized)) throw new Error(`Valid ${field} is required`);
  return normalized;
}

function requireDate(value: string) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value))
    throw new Error("Valid reporting date is required");
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.valueOf()) ||
    parsed.toISOString().slice(0, 10) !== value
  )
    throw new Error("Valid reporting date is required");
  return value;
}

export function fxRevaluationMigrationEnabled(value: unknown): boolean {
  return value === "true";
}

export function fxPrepareArgs(input: {
  cashAccountId: string;
  asOf: string;
  gainAccountId: string;
  lossAccountId: string;
}) {
  const cash = requireUuid(
    input.cashAccountId,
    "foreign-currency cash account",
  );
  const gain = requireUuid(input.gainAccountId, "FX gain account");
  const loss = requireUuid(input.lossAccountId, "FX loss account");
  if (gain === loss)
    throw new Error("Gain and loss accounts must be different");
  return {
    p_cash_account: cash,
    p_as_of: requireDate(input.asOf),
    p_gain_account: gain,
    p_loss_account: loss,
  };
}

export function fxActionArgs(input: {
  runId: string;
  action: FxRevaluationAction;
  reason?: string;
}) {
  const reason = input.reason?.trim() ?? "";
  if (input.action === "cancel" && !reason)
    throw new Error("Cancellation reason is required");
  return {
    p_run: requireUuid(input.runId, "revaluation run"),
    p_action: input.action,
    p_reason: input.action === "cancel" ? reason : null,
  };
}
