export const PERIOD_CLOSE_TASKS = [
  "BANK_RECONCILIATION",
  "AR_AP_RECONCILIATION",
  "INVENTORY_VALUATION",
  "FIXED_ASSETS_LEASES",
  "FX_REVALUATION",
  "ACCRUALS_PREPAYMENTS",
  "TAX_RECONCILIATION",
  "INTERCOMPANY_RECONCILIATION",
  "LEDGER_AND_REPORT_REVIEW",
  "POSTING_CUTOFF",
] as const;

export type PeriodCloseTaskCode = (typeof PERIOD_CLOSE_TASKS)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function requireUuid(value: string, field: string) {
  const normalized = value.trim();
  if (!UUID.test(normalized)) throw new Error(`Valid ${field} is required`);
  return normalized;
}

export function periodCloseMigrationEnabled(value: unknown): boolean {
  return value === "true";
}

export function periodCloseWorkspaceArgs(periodId: string) {
  return { p_period: requireUuid(periodId, "fiscal period") };
}

export function startPeriodCloseArgs(periodId: string) {
  return periodCloseWorkspaceArgs(periodId);
}

export function attestPeriodCloseArgs(input: { caseId: string; task: string; evidence: string }) {
  const task = input.task.trim();
  if (!PERIOD_CLOSE_TASKS.includes(task as PeriodCloseTaskCode))
    throw new Error("Unknown period-close checklist task");
  const evidence = input.evidence.trim();
  if (!evidence || evidence.length > 4000)
    throw new Error(
      "Evidence or a justified not-applicable statement is required (max 4000 characters)",
    );
  return {
    p_case: requireUuid(input.caseId, "close case"),
    p_task: task,
    p_evidence: evidence,
  };
}

export function reviewPeriodCloseArgs(caseId: string) {
  return { p_case: requireUuid(caseId, "close case") };
}

export function periodCloseReadyForReview(
  snapshot: { automated_checks_pass: boolean } | null,
  tasks: readonly { code: string; evidence: string | null; attested_by: string | null }[],
): boolean {
  return (
    snapshot?.automated_checks_pass === true &&
    tasks.length === PERIOD_CLOSE_TASKS.length &&
    PERIOD_CLOSE_TASKS.every((code) =>
      tasks.some((task) => task.code === code && !!task.attested_by && !!task.evidence?.trim()),
    )
  );
}
