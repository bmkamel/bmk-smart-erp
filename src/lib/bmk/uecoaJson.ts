import { preflightUecoa, type UecoaRow } from "./uecoaPreflight";

export const UECOA_COLUMNS = [
  "code",
  "name_ar",
  "name_en",
  "parent_code",
  "level",
  "category",
  "normal_balance",
  "is_active",
  "is_postable",
  "legacy_only",
  "is_contra",
  "subledger_hint",
  "control_candidate",
  "intercompany_candidate",
  "statement_hint",
  "ifrs18_hint",
  "cashflow_policy",
  "reference_hint",
  "version",
  "template_account_id",
  "origin",
  "approval",
] as const;

export interface UecoaTemplateRow extends UecoaRow {
  subledger_hint: string;
  intercompany_candidate: boolean;
  statement_hint: string;
  ifrs18_hint: string;
  cashflow_policy: string;
  reference_hint: string;
  version: string;
  origin: string;
  approval: string;
}

const flags = new Set<string>([
  "is_active",
  "is_postable",
  "legacy_only",
  "is_contra",
  "control_candidate",
  "intercompany_candidate",
]);

// Strict JSON boundary. All metadata is retained as hints, never as authorization.
export function inspectUecoaJson(text: string, existingCodes: readonly string[] = []) {
  const errors: string[] = [];
  const rows: UecoaTemplateRow[] = [];
  const reject = () => ({ errors, rows: [] as UecoaTemplateRow[], readyForImport: false as const });
  if (text.length > 16_000_000) {
    errors.push("file_limit");
    return reject();
  }
  let input: unknown;
  try {
    input = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    errors.push("invalid_json");
    return reject();
  }
  if (!Array.isArray(input) || input.length < 1 || input.length > 10000) {
    errors.push("invalid_row_count");
    return reject();
  }
  input.forEach((value: unknown, index: number) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      errors.push(`row:${index + 1}:object`);
      return;
    }
    const raw = value as Record<string, unknown>;
    const before = errors.length;
    const clean: Record<string, unknown> = {};
    for (const key of Object.keys(raw)) {
      if (!UECOA_COLUMNS.some((c) => c === key)) errors.push(`row:${index + 1}:unknown:${key}`);
    }
    for (const key of UECOA_COLUMNS) {
      const v = raw[key];
      if (!Object.prototype.hasOwnProperty.call(raw, key)) {
        errors.push(`row:${index + 1}:missing:${key}`);
        continue;
      }
      if (
        key === "level"
          ? typeof v !== "number" || !Number.isInteger(v)
          : flags.has(key)
            ? typeof v !== "boolean"
            : typeof v !== "string" || v.length > 4096
      ) {
        errors.push(`row:${index + 1}:type:${key}`);
        continue;
      }
      clean[key] = v;
    }
    if (errors.length === before) rows.push(clean as unknown as UecoaTemplateRow);
  });
  if (errors.length) return reject();
  const checked = preflightUecoa(rows, existingCodes);
  errors.push(...checked.errors);
  if (errors.length) return reject();
  const byCode = new Map(rows.map((r) => [r.code, r]));
  return {
    errors,
    rows: checked.ordered.map((r) => ({
      ...byCode.get(r.code)!,
      normal_balance: r.normal_balance,
    })),
    // Even a valid preview cannot authorize a write; atomic scoped RPC is not yet available.
    readyForImport: false as const,
  };
}
