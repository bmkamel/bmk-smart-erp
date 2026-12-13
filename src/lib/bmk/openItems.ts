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
