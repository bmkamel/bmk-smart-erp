/** Resolve translated master data without changing its identity or account code. */
export function localizedName(
  record: {
    name: string;
    name_ar?: string | null | undefined;
    name_en?: string | null | undefined;
  },
  arabic: boolean,
): string {
  return (arabic ? record.name_ar : record.name_en)?.trim() || record.name;
}
