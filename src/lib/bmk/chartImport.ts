export type ChartImportRow = {
  line: number;
  code: string;
  name: string;
  parentCode: string;
  category: string;
  active: boolean;
};

export type ExistingChartAccount = {
  code: string;
  category: string | null;
  /** Existing server-supplied hierarchy level; omitted legacy callers are treated as root-level. */
  depth?: number;
};

export type PlannedChartImportRow = ChartImportRow & { depth: number };

const categories = new Set(["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"]);

function recordsFromCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === ",") {
      fields.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      fields.push(field);
      if (fields.some((value) => value.trim() !== "")) rows.push(fields);
      fields = [];
      field = "";
    } else field += char;
  }
  if (quoted) throw new Error("csv_quote");
  fields.push(field);
  if (fields.some((value) => value.trim() !== "")) rows.push(fields);
  return rows;
}

export function planChartCsvImport(
  text: string,
  existing: ExistingChartAccount[],
): PlannedChartImportRow[] {
  const records = recordsFromCsv(text);
  if (records.length < 2) throw new Error("csv_empty");
  const headers = records[0]!.map((value) => value.trim().toLowerCase());
  const required = ["code", "name", "parent_code", "category", "active"];
  if (required.some((name) => !headers.includes(name))) throw new Error("csv_headers");
  const indexes = Object.fromEntries(headers.map((name, index) => [name, index]));
  const rows = records.slice(1).map((record, index): ChartImportRow => {
    const get = (name: string) => record[indexes[name] ?? -1]?.trim() ?? "";
    const active = get("active").toLowerCase();
    if (!(["true", "false", "1", "0", "yes", "no"] as string[]).includes(active))
      throw new Error(`csv_active:${index + 2}`);
    return {
      line: index + 2,
      code: get("code"),
      name: get("name"),
      parentCode: get("parent_code"),
      category: get("category").toUpperCase(),
      active: active === "true" || active === "1" || active === "yes",
    };
  });
  if (rows.length > 100) throw new Error("csv_limit");

  const existingByCode = new Map(
    existing.map((account) => [account.code.trim().toLowerCase(), account]),
  );
  const stagedByCode = new Map<string, ChartImportRow>();
  for (const row of rows) {
    const key = row.code.toLowerCase();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(row.code))
      throw new Error(`csv_code:${row.line}`);
    if (!row.name || row.name.length > 160) throw new Error(`csv_name:${row.line}`);
    if (existingByCode.has(key) || stagedByCode.has(key))
      throw new Error(`csv_duplicate:${row.line}`);
    if (!categories.has(row.category)) throw new Error(`csv_category:${row.line}`);
    stagedByCode.set(key, row);
  }

  const depthByCode = new Map<string, number>();
  const visiting = new Set<string>();
  function depth(row: ChartImportRow): number {
    const key = row.code.toLowerCase();
    const known = depthByCode.get(key);
    if (known !== undefined) return known;
    if (visiting.has(key)) throw new Error(`csv_cycle:${row.line}`);
    visiting.add(key);
    let value = 1;
    if (row.parentCode) {
      const parentKey = row.parentCode.toLowerCase();
      const parentRow = stagedByCode.get(parentKey);
      const parentExisting = existingByCode.get(parentKey);
      if (!parentRow && !parentExisting) throw new Error(`csv_parent:${row.line}`);
      const parentCategory = parentRow?.category ?? parentExisting?.category;
      if (parentCategory !== row.category) throw new Error(`csv_parent_category:${row.line}`);
      if (parentRow) {
        value = depth(parentRow) + 1;
      } else {
        if (!parentExisting) throw new Error(`csv_parent:${row.line}`);
        const parentDepth = parentExisting.depth ?? 1;
        if (!Number.isInteger(parentDepth) || parentDepth < 1)
          throw new Error(`csv_parent_depth:${row.line}`);
        value = parentDepth + 1;
      }
    }
    visiting.delete(key);
    depthByCode.set(key, value);
    return value;
  }
  for (const row of rows) depth(row);
  return rows
    .map((row) => ({ ...row, depth: depthByCode.get(row.code.toLowerCase())! }))
    .sort((a, b) => a.depth - b.depth || a.line - b.line);
}

export const CHART_CSV_TEMPLATE = ["code,name,parent_code,category,active"].join("\r\n") + "\r\n";
