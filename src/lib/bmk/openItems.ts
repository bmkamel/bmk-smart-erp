import { z } from "zod";
import { decimalText } from "./decimalText";
import { decimalTextSum, reportCsv } from "./financialWorkspace";

const exactDecimal = z.string().refine((value) => {
  try {
    decimalText(value);
    return true;
  } catch {
    return false;
  }
});

export const openItemsWorkspaceSchema = z.object({
  oi_accounts: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  items: z.array(
    z.object({
      id: z.uuid(),
      account_id: z.uuid(),
      partner_type: z.string().nullable(),
      partner_id: z.uuid().nullable(),
      entry_date: z.string(),
      document_no: z.string().nullable(),
      amount: exactDecimal,
      currency: z.string().nullable(),
      open: z.boolean(),
    }),
  ),
});

export type OpenItemsWorkspaceData = z.infer<typeof openItemsWorkspaceSchema>;

/** Sum signed open-item amounts exactly, preserving a separate total per currency. */
export function openItemTotals(items: OpenItemsWorkspaceData["items"]) {
  const buckets = new Map<string, string[]>();
  for (const item of items) {
    const currency = item.currency || "—";
    buckets.set(currency, [...(buckets.get(currency) ?? []), item.amount]);
  }
  return [...buckets].map(([currency, amounts]) => ({
    currency,
    amount: decimalTextSum(amounts),
  }));
}

export function openItemsTable(
  items: OpenItemsWorkspaceData["items"],
  accounts: OpenItemsWorkspaceData["oi_accounts"],
  lang: "en" | "ar",
) {
  const accountById = new Map(
    accounts.map((account) => [account.id, `${account.code} · ${account.name}`]),
  );
  const partnerType = (value: string | null) => {
    if (value?.toLocaleLowerCase() === "customer") return lang === "ar" ? "عميل" : "Customer";
    if (value?.toLocaleLowerCase() === "supplier") return lang === "ar" ? "مورد" : "Supplier";
    return value ?? "";
  };
  const status = (open: boolean) =>
    open ? (lang === "ar" ? "مفتوح" : "Open") : lang === "ar" ? "مسوّى" : "Cleared";
  const headers =
    lang === "ar"
      ? ["تاريخ القيد", "المستند", "الحساب", "نوع الطرف", "العملة", "المبلغ", "الحالة"]
      : ["Entry date", "Document", "Account", "Partner type", "Currency", "Amount", "Status"];
  const rows = items.map((item) => [
    item.entry_date,
    item.document_no ?? "",
    accountById.get(item.account_id) ?? "",
    partnerType(item.partner_type),
    item.currency ?? "",
    item.amount,
    status(item.open),
  ]);
  return { headers, rows, numericColumns: [5] };
}

export function openItemsCsv(
  items: OpenItemsWorkspaceData["items"],
  accounts: OpenItemsWorkspaceData["oi_accounts"],
  lang: "en" | "ar",
) {
  const { headers, rows, numericColumns } = openItemsTable(items, accounts, lang);
  return reportCsv(headers, rows, numericColumns);
}

export type OpenItemAgingBucket = "current" | "days31To60" | "days61To90" | "over90";
export type OpenItemAgingRow = {
  partnerType: "customer" | "supplier" | "other";
  currency: string;
  buckets: Record<OpenItemAgingBucket, string>;
  bucketCounts: Record<OpenItemAgingBucket, number>;
  total: string;
  itemCount: number;
  /** Open items dated after the as-of date; counted in `current`, never hidden. */
  futureDatedCount: number;
};

function agingDateUtc(value: string, field: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Invalid ${field} date`);
  const time = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value)
    throw new Error(`Invalid ${field} date`);
  return time;
}

/**
 * AR/AP aging of OPEN items only, grouped by partner type and currency.
 * Age is whole days from entry_date to the user-chosen as-of date:
 * current = up to 30 days (future-dated items land here and are counted
 * separately as a warning), then 31-60, 61-90 and over 90 days.
 * Amounts are summed exactly as decimal text; never through float.
 */
export function openItemsAging(
  items: OpenItemsWorkspaceData["items"],
  asOf: string,
): OpenItemAgingRow[] {
  const asOfTime = agingDateUtc(asOf, "as-of");
  type Group = {
    partnerType: OpenItemAgingRow["partnerType"];
    currency: string;
    amounts: Record<OpenItemAgingBucket, string[]>;
    bucketCounts: Record<OpenItemAgingBucket, number>;
    itemCount: number;
    futureDatedCount: number;
  };
  const groups = new Map<string, Group>();
  for (const item of items) {
    if (!item.open) continue;
    const rawType = item.partner_type?.toLocaleLowerCase();
    const partnerType = rawType === "customer" || rawType === "supplier" ? rawType : "other";
    const currency = item.currency || "—";
    const ageDays = Math.floor((asOfTime - agingDateUtc(item.entry_date, "entry")) / 86_400_000);
    const bucket: OpenItemAgingBucket =
      ageDays <= 30
        ? "current"
        : ageDays <= 60
          ? "days31To60"
          : ageDays <= 90
            ? "days61To90"
            : "over90";
    const key = `${partnerType}\u0000${currency}`;
    const group = groups.get(key) ?? {
      partnerType,
      currency,
      amounts: { current: [], days31To60: [], days61To90: [], over90: [] },
      bucketCounts: { current: 0, days31To60: 0, days61To90: 0, over90: 0 },
      itemCount: 0,
      futureDatedCount: 0,
    };
    group.amounts[bucket].push(decimalText(item.amount));
    group.bucketCounts[bucket] += 1;
    group.itemCount += 1;
    if (ageDays < 0) group.futureDatedCount += 1;
    groups.set(key, group);
  }
  const order = { customer: 0, supplier: 1, other: 2 } as const;
  return [...groups.values()]
    .sort(
      (a, b) => order[a.partnerType] - order[b.partnerType] || a.currency.localeCompare(b.currency),
    )
    .map((group) => ({
      partnerType: group.partnerType,
      currency: group.currency,
      buckets: {
        current: decimalTextSum(group.amounts.current),
        days31To60: decimalTextSum(group.amounts.days31To60),
        days61To90: decimalTextSum(group.amounts.days61To90),
        over90: decimalTextSum(group.amounts.over90),
      },
      bucketCounts: group.bucketCounts,
      total: decimalTextSum([
        ...group.amounts.current,
        ...group.amounts.days31To60,
        ...group.amounts.days61To90,
        ...group.amounts.over90,
      ]),
      itemCount: group.itemCount,
      futureDatedCount: group.futureDatedCount,
    }));
}

export function openItemsAgingTable(rows: OpenItemAgingRow[], asOf: string, lang: "en" | "ar") {
  agingDateUtc(asOf, "as-of");
  const partner = (value: OpenItemAgingRow["partnerType"]) =>
    value === "customer"
      ? lang === "ar"
        ? "عميل"
        : "Customer"
      : value === "supplier"
        ? lang === "ar"
          ? "مورد"
          : "Supplier"
        : lang === "ar"
          ? "أخرى"
          : "Other";
  const headers =
    lang === "ar"
      ? [
          "حتى تاريخ",
          "نوع الطرف",
          "العملة",
          "جارٍ (حتى 30 يوماً)",
          "31–60 يوماً",
          "61–90 يوماً",
          "أكثر من 90 يوماً",
          "الإجمالي",
          "عدد البنود",
          "بنود مستقبلية التاريخ (تنبيه)",
        ]
      : [
          "As of",
          "Partner type",
          "Currency",
          "Current (up to 30 days)",
          "31–60 days",
          "61–90 days",
          "Over 90 days",
          "Total",
          "Item count",
          "Future-dated items (warning)",
        ];
  return {
    headers,
    rows: rows.map((row) => [
      asOf,
      partner(row.partnerType),
      row.currency,
      row.buckets.current,
      row.buckets.days31To60,
      row.buckets.days61To90,
      row.buckets.over90,
      row.total,
      String(row.itemCount),
      String(row.futureDatedCount),
    ]),
    numericColumns: [3, 4, 5, 6, 7, 8, 9],
  };
}

export function openItemsAgingCsv(rows: OpenItemAgingRow[], asOf: string, lang: "en" | "ar") {
  const { headers, rows: tableRows, numericColumns } = openItemsAgingTable(rows, asOf, lang);
  return reportCsv(headers, tableRows, numericColumns);
}
