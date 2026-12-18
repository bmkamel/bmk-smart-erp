/**
 * Durable calculation persistence (migration 0077, code only until the
 * owner-approved Lovable managed path applies it and live verification
 * passes). One governed envelope for every calculation/proposal suite.
 * Saving a run never posts a journal; posting follows the per-company
 * posting policy through the governed posting flow.
 */

export const CALCULATION_SUITES = [
  "income-tax",
  "billing",
  "payroll",
  "consolidation",
  "parallel-ledgers",
  "financial-engines",
  "end-of-service",
  "inventory-costing",
] as const;

export type CalculationSuite = (typeof CALCULATION_SUITES)[number];

export const SUITE_MODULE: Record<CalculationSuite, string> = {
  "income-tax": "tax",
  billing: "gl",
  payroll: "hr_payroll",
  consolidation: "gl",
  "parallel-ledgers": "gl",
  "financial-engines": "gl",
  "end-of-service": "gl",
  "inventory-costing": "inventory",
};

export type CalculationRunStatus = "draft" | "reviewed" | "approved" | "archived";
export type CalculationRunAction = "review" | "approve" | "archive";

export interface CalculationRunSummary {
  id: string;
  branch_id: string | null;
  suite: CalculationSuite;
  title: string;
  period_label: string;
  currency: string;
  status: CalculationRunStatus;
  version: number;
  payload_hash: string;
  created_by: string;
  reviewed_by: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CalculationRunEnvelope {
  schema: "bmk.calculation-run/v1";
  suite: CalculationSuite;
  title: string;
  periodLabel: string;
  currency: string;
  payload: Record<string, unknown>;
  result: Record<string, unknown>;
}

const MAX_JSON_BYTES = 262_144;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Deterministic JSON: object keys sorted at every depth, no undefined. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    if (typeof value === "number" && !Number.isFinite(value))
      throw new Error("Non-finite numbers cannot be saved");
    return JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isPlainObject(value)) {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  throw new Error("Only JSON values can be saved");
}

export function validateEnvelope(input: unknown): CalculationRunEnvelope {
  if (!isPlainObject(input)) throw new Error("Calculation envelope must be an object");
  if (input["schema"] !== "bmk.calculation-run/v1")
    throw new Error("Unknown calculation envelope schema");
  const suite = input["suite"];
  if (typeof suite !== "string" || !(CALCULATION_SUITES as readonly string[]).includes(suite))
    throw new Error("Unknown calculation suite");
  const title = typeof input["title"] === "string" ? input["title"].trim() : "";
  if (title.length < 1 || title.length > 160) throw new Error("Title must be 1-160 characters");
  const periodLabel = typeof input["periodLabel"] === "string" ? input["periodLabel"] : "";
  if (periodLabel.length > 80) throw new Error("Period label is too long");
  const currency =
    typeof input["currency"] === "string" ? input["currency"].trim().toUpperCase() : "";
  if (currency !== "" && !/^[A-Z]{3}$/.test(currency))
    throw new Error("Currency must be a three-letter code");
  if (!isPlainObject(input["payload"]) || !isPlainObject(input["result"]))
    throw new Error("Payload and result must be objects");
  const envelope: CalculationRunEnvelope = {
    schema: "bmk.calculation-run/v1",
    suite: suite as CalculationSuite,
    title,
    periodLabel,
    currency,
    payload: input["payload"],
    result: input["result"],
  };
  const bytes = new TextEncoder().encode(canonicalJson(envelope)).length;
  if (bytes > MAX_JSON_BYTES) throw new Error("Calculation envelope exceeds the 256 KiB limit");
  return envelope;
}

export async function envelopeHash(envelope: CalculationRunEnvelope): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(canonicalJson(envelope)),
  );
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Same content in the same scope replays; different content never overwrites. */
export function idempotencyKey(
  scope: { tenant_id: string; company_id: string; branch_id: string },
  envelope: CalculationRunEnvelope,
  hash: string,
): string {
  return [
    "calc",
    scope.tenant_id,
    scope.company_id,
    scope.branch_id,
    envelope.suite,
    hash,
  ].join(":");
}

export function nextStatus(
  status: CalculationRunStatus,
  action: CalculationRunAction,
): CalculationRunStatus {
  if (action === "review" && status === "draft") return "reviewed";
  if (action === "approve" && status === "reviewed") return "approved";
  if (action === "archive" && status !== "archived") return "archived";
  throw new Error(`Cannot ${action} a ${status} calculation run`);
}

export function canTransition(
  run: Pick<CalculationRunSummary, "status" | "created_by" | "reviewed_by">,
  action: CalculationRunAction,
  actorId: string | null,
): boolean {
  if (!actorId) return false;
  try {
    nextStatus(run.status, action);
  } catch {
    return false;
  }
  if (action === "review") return actorId !== run.created_by;
  if (action === "approve") return actorId !== run.created_by && actorId !== run.reviewed_by;
  return true;
}
