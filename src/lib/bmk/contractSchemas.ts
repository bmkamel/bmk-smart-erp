import { RPC_SIGNATURES, type RpcName } from "./contract";

// ---------------------------------------------------------------------------
// Executable RPC contract schemas for the Posting / Onboarding / Entitlements
// core (#299). Input fields are derived from RPC_SIGNATURES in ./contract so the
// schema can never drift from the registered signature; output kinds mirror
// the generated Database function return types. Migration-gated RPCs stay
// disabled (`enabled: false`) until their migration is applied through the
// owner-approved Lovable managed path and verified live — registering a
// contract here never claims live availability. RTM remains 0/106 accepted.
// ---------------------------------------------------------------------------

export type RpcArea = "posting" | "onboarding" | "entitlements";
export type RpcOutputKind = "json" | "boolean" | "number" | "string" | "void";

export type RpcAvailability =
  | { state: "registered"; enabled: true }
  | { state: "migration_gated"; migration: string; enabled: false };

export interface RpcFieldSchema {
  name: string;
  postgresType: string;
  /** The key must be present in the request object (scopedArgs fills nulls). */
  required: true;
  /** Scope arguments (t / c / b / p_tenant_id) must be non-null UUIDs. */
  scope: boolean;
}

export type RpcErrorCategory =
  "denied" | "conflict" | "validation" | "reference" | "business_rule" | "unknown";

export interface RpcErrorSchema {
  code: string;
  category: RpcErrorCategory;
  /** Authorization denial: surface it, never retry or bypass (see rpc.ts). */
  denied: boolean;
  /** Safe to retry unchanged (serialization / deadlock class only). */
  retryable: boolean;
}

/** Postgres / PostgREST error codes the core contracts can surface. */
export const RPC_ERROR_SCHEMAS: readonly RpcErrorSchema[] = [
  { code: "42501", category: "denied", denied: true, retryable: false },
  { code: "401", category: "denied", denied: true, retryable: false },
  { code: "403", category: "denied", denied: true, retryable: false },
  { code: "23505", category: "conflict", denied: false, retryable: false },
  { code: "40001", category: "conflict", denied: false, retryable: true },
  { code: "40P01", category: "conflict", denied: false, retryable: true },
  { code: "23514", category: "validation", denied: false, retryable: false },
  { code: "23502", category: "validation", denied: false, retryable: false },
  { code: "22P02", category: "validation", denied: false, retryable: false },
  { code: "22003", category: "validation", denied: false, retryable: false },
  { code: "23503", category: "reference", denied: false, retryable: false },
  { code: "P0001", category: "business_rule", denied: false, retryable: false },
] as const;

const CORE_ERROR_CODES: readonly string[] = RPC_ERROR_SCHEMAS.map((e) => e.code);

interface CoreRpcDefinition {
  area: RpcArea;
  output: RpcOutputKind;
  /** Migration that must be applied live before this RPC may be enabled. */
  gatedBy?: string;
}

const CORE_RPC_DEFINITIONS = {
  // Posting core. Governed/policy/generation RPCs are code-only until
  // migrations 0070-0075 are applied live with owner approval.
  bmk_create_journal: { area: "posting", output: "string" },
  bmk_transition_journal: { area: "posting", output: "string" },
  bmk_create_reversal: { area: "posting", output: "string" },
  bmk_journal_workspace: { area: "posting", output: "json" },
  bmk_governed_posting_workspace: { area: "posting", output: "json", gatedBy: "0072" },
  bmk_action_governed_posting: { area: "posting", output: "json", gatedBy: "0071" },
  bmk_request_governed_posting: { area: "posting", output: "json", gatedBy: "0071" },
  bmk_set_company_posting_policy: { area: "posting", output: "json", gatedBy: "0073" },
  bmk_generate_depreciation_request: { area: "posting", output: "json", gatedBy: "0075" },
  bmk_generate_recurring_request: { area: "posting", output: "json", gatedBy: "0075" },
  bmk_generate_ar_receipt_request: { area: "posting", output: "json", gatedBy: "0078" },
  bmk_generate_ap_payment_request: { area: "posting", output: "json", gatedBy: "0078" },
  // Onboarding core. Setup drafts are gated by migration 0064.
  bmk_provision_tenant: { area: "onboarding", output: "string" },
  bmk_signup_group: { area: "onboarding", output: "string" },
  bmk_signup_status: { area: "onboarding", output: "json" },
  bmk_public_signup_enabled: { area: "onboarding", output: "boolean" },
  bmk_claim_invite: { area: "onboarding", output: "number" },
  bmk_invite_admin: { area: "onboarding", output: "string" },
  bmk_group_create_company: { area: "onboarding", output: "string" },
  bmk_setup_fiscal_year: { area: "onboarding", output: "string" },
  bmk_setup_draft_get: { area: "onboarding", output: "json", gatedBy: "0064" },
  bmk_setup_draft_list: { area: "onboarding", output: "json", gatedBy: "0064" },
  bmk_setup_draft_save: { area: "onboarding", output: "json", gatedBy: "0064" },
  // Entitlements core.
  bmk_my_entitlements: { area: "entitlements", output: "json" },
  bmk_module_catalog: { area: "entitlements", output: "json" },
  bmk_set_company_modules: { area: "entitlements", output: "void" },
  bmk_set_tenant_modules: { area: "entitlements", output: "void" },
  bmk_group_add_trial_modules: { area: "entitlements", output: "void" },
  bmk_renew_subscription: { area: "entitlements", output: "string" },
  bmk_set_subscription_status: { area: "entitlements", output: "void" },
} as const satisfies Partial<Record<RpcName, CoreRpcDefinition>>;

export type CoreRpcName = keyof typeof CORE_RPC_DEFINITIONS;

export interface RpcContractSchema {
  name: CoreRpcName;
  area: RpcArea;
  availability: RpcAvailability;
  input: readonly RpcFieldSchema[];
  output: { kind: RpcOutputKind };
  errors: readonly string[];
}

const SCOPE_ARGS: ReadonlySet<string> = new Set(["t", "c", "b", "p_tenant_id"]);

function buildContractSchema(name: CoreRpcName): RpcContractSchema {
  const definition: CoreRpcDefinition = CORE_RPC_DEFINITIONS[name];
  return {
    name,
    area: definition.area,
    availability: definition.gatedBy
      ? { state: "migration_gated", migration: definition.gatedBy, enabled: false }
      : { state: "registered", enabled: true },
    input: RPC_SIGNATURES[name].map(([field, postgresType]) => ({
      name: field,
      postgresType,
      required: true as const,
      scope: SCOPE_ARGS.has(field),
    })),
    output: { kind: definition.output },
    errors: CORE_ERROR_CODES,
  };
}

export const RPC_CONTRACT_SCHEMAS: Readonly<Record<CoreRpcName, RpcContractSchema>> =
  Object.fromEntries(
    (Object.keys(CORE_RPC_DEFINITIONS) as CoreRpcName[]).map((name) => [
      name,
      buildContractSchema(name),
    ]),
  ) as Record<CoreRpcName, RpcContractSchema>;

export function isCoreRpcName(name: string): name is CoreRpcName {
  return Object.prototype.hasOwnProperty.call(CORE_RPC_DEFINITIONS, name);
}

/** Migration-gated core RPCs report false until applied live and verified. */
export function isCoreRpcEnabled(name: CoreRpcName): boolean {
  return RPC_CONTRACT_SCHEMAS[name].availability.enabled;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const TIME_PATTERN = /^\d{2}:\d{2}(?::\d{2})?$/;

function isValidDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

function fieldTypeError(field: RpcFieldSchema, value: unknown): string | null {
  if (value === null) {
    return field.scope ? `${field.name} is a required scope argument` : null;
  }
  const type = field.postgresType;
  const bad = `${field.name} must be ${type}`;
  if (type === "uuid") return typeof value === "string" && UUID_PATTERN.test(value) ? null : bad;
  if (type === "text") return typeof value === "string" ? null : bad;
  if (type === "date") return typeof value === "string" && isValidDate(value) ? null : bad;
  if (type === "time without time zone")
    return typeof value === "string" && TIME_PATTERN.test(value) ? null : bad;
  if (type === "numeric")
    return (typeof value === "string" && DECIMAL_PATTERN.test(value)) ||
      (typeof value === "number" && Number.isFinite(value))
      ? null
      : bad;
  if (type === "integer")
    return typeof value === "number" && Number.isSafeInteger(value) ? null : bad;
  if (type === "bigint") return typeof value === "string" && /^[+-]?\d+$/.test(value) ? null : bad;
  if (type === "boolean") return typeof value === "boolean" ? null : bad;
  if (type === "jsonb") return value === undefined ? bad : null;
  if (type === "uuid[]")
    return Array.isArray(value) &&
      value.every((item) => typeof item === "string" && UUID_PATTERN.test(item))
      ? null
      : bad;
  if (type.endsWith("[]"))
    return Array.isArray(value) && value.every((item) => typeof item === "string") ? null : bad;
  return null;
}

/**
 * Validate a request object against the core contract schema. Returns the
 * list of violations (empty when valid): unknown arguments, missing keys,
 * null scope arguments and per-type mismatches. Server-side authorization
 * and business rules remain authoritative; this only fails fast client-side.
 */
export function validateRpcRequest(name: CoreRpcName, args: Record<string, unknown>): string[] {
  const schema = RPC_CONTRACT_SCHEMAS[name];
  const errors: string[] = [];
  const known = new Set(schema.input.map((field) => field.name));
  for (const key of Object.keys(args)) {
    if (!known.has(key)) errors.push(`unknown argument ${key} for ${name}`);
  }
  for (const field of schema.input) {
    if (!Object.prototype.hasOwnProperty.call(args, field.name)) {
      errors.push(`missing argument ${field.name} for ${name}`);
      continue;
    }
    const error = fieldTypeError(field, args[field.name]);
    if (error) errors.push(error);
  }
  return errors;
}

/** Validate a response value against the contract's declared output kind. */
export function validateRpcResponse(name: CoreRpcName, value: unknown): boolean {
  const { kind } = RPC_CONTRACT_SCHEMAS[name].output;
  if (kind === "void") return value === null || value === undefined;
  if (kind === "boolean") return typeof value === "boolean";
  if (kind === "number") return typeof value === "number" && Number.isFinite(value);
  if (kind === "string") return typeof value === "string";
  return value !== undefined;
}

export interface ParsedRpcError {
  code: string | null;
  category: RpcErrorCategory;
  denied: boolean;
  retryable: boolean;
  message: string;
}

/** Classify a PostgREST error body against the contract error schemas. */
export function parseRpcError(status: number, body: unknown): ParsedRpcError {
  const record = body !== null && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const code = typeof record["code"] === "string" ? record["code"] : null;
  const message =
    typeof record["message"] === "string" ? record["message"] : `Request failed (${status})`;
  const schema =
    RPC_ERROR_SCHEMAS.find((entry) => entry.code === code) ??
    RPC_ERROR_SCHEMAS.find((entry) => entry.code === String(status));
  if (!schema) {
    return { code, category: "unknown", denied: false, retryable: false, message };
  }
  return {
    code: code ?? schema.code,
    category: schema.category,
    denied: schema.denied,
    retryable: schema.retryable,
    message,
  };
}
