// Pure preflight for UECOA templates. No database writes or authority implied.
export interface UecoaRow {
  code: string;
  name_ar: string;
  name_en: string;
  parent_code: string;
  level: number;
  category: string;
  normal_balance: string;
  is_active: boolean;
  is_postable: boolean;
  legacy_only: boolean;
  is_contra: boolean;
  control_candidate: boolean;
  template_account_id: string;
}
const categories = new Set(["asset", "liability", "equity", "revenue", "expense"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function preflightUecoa(rows: readonly UecoaRow[], existingCodes: readonly string[] = []) {
  rows = rows.map((r) => ({
    ...r,
    normal_balance:
      r.normal_balance === "Debit" ? "D" : r.normal_balance === "Credit" ? "C" : r.normal_balance,
  }));
  const errors: string[] = [];
  const byCode = new Map<string, UecoaRow>();
  const ids = new Set<string>();
  const existing = new Set(existingCodes.map((c) => c.trim().toLowerCase()));
  const parents = new Set(rows.map((r) => r.parent_code).filter(Boolean));
  if (!rows.length || rows.length > 10000) errors.push("invalid_row_count");
  for (const r of rows) {
    const fail = (reason: string) => errors.push(r.code + ":" + reason);
    if (!/^[0-9]{9}$/.test(r.code)) fail("code");
    if (byCode.has(r.code) || existing.has(r.code)) fail("duplicate_code");
    byCode.set(r.code, r);
    if (!uuid.test(r.template_account_id) || ids.has(r.template_account_id.toLowerCase()))
      fail("template_id");
    ids.add(r.template_account_id.toLowerCase());
    if (!r.name_ar.trim() || !r.name_en.trim() || r.name_ar.length > 160 || r.name_en.length > 160)
      fail("name");
    if (!categories.has(r.category)) fail("category");
    if (!Number.isInteger(r.level) || r.level < 1 || r.level > 5) fail("level");
    for (const k of [
      "is_active",
      "is_postable",
      "legacy_only",
      "is_contra",
      "control_candidate",
    ] as const) {
      if (typeof r[k] !== "boolean") fail(k);
    }
    if (r.legacy_only && r.is_active) fail("legacy_active");
    if (r.is_postable && (!r.is_active || r.legacy_only || parents.has(r.code))) fail("posting");
    if (!parents.has(r.code) && !["D", "C"].includes(r.normal_balance)) fail("normal_side");
    if (parents.has(r.code) && !["D", "C", "N/A"].includes(r.normal_balance)) fail("normal_side");
  }
  for (const r of rows) {
    if (!r.parent_code) {
      if (r.level !== 1) errors.push(r.code + ":root_level");
      continue;
    }
    const p = byCode.get(r.parent_code);
    if (!p || p.level + 1 !== r.level || p.category !== r.category) errors.push(r.code + ":parent");
  }
  // Strictly increasing levels along each edge also rule out cycles.
  return {
    errors,
    ordered: errors.length
      ? []
      : [...rows].sort((a, b) => a.level - b.level || a.code.localeCompare(b.code)),
  };
}
