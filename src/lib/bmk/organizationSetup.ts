export type CompanySetupInput = {
  groupId: string;
  companyCode: string;
  companyName: string;
  baseCurrency: string;
  branchCode: string;
  branchName: string;
  countryCode: string;
  taxRegime: string;
  fiscalCalendar: string;
  fiscalYearCode: string;
  startsOn: string;
  endsOn: string;
};

export function defaultCompanyCurrency(
  countryCode: string,
  countries: readonly { code: string; default_currency: string | null }[],
  currencies: readonly { code: string }[],
): string {
  const country = countries.find(
    (item) => item.code.toUpperCase() === countryCode.trim().toUpperCase(),
  );
  const preferred = country?.default_currency?.toUpperCase();
  return preferred && currencies.some((item) => item.code.toUpperCase() === preferred)
    ? preferred
    : "";
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day!));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day
  );
}

export function validateCompanySetupInput(
  input: CompanySetupInput,
  existingCompanyCodes: string[],
): string[] {
  const issues: string[] = [];
  const code = input.companyCode.trim();
  if (!input.groupId) issues.push("group");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(code)) issues.push("companyCode");
  if (existingCompanyCodes.some((existing) => existing.trim().toLowerCase() === code.toLowerCase()))
    issues.push("companyCodeDuplicate");
  if (!input.companyName.trim() || input.companyName.trim().length > 160)
    issues.push("companyName");
  if (!/^[A-Za-z]{3}$/.test(input.baseCurrency.trim())) issues.push("baseCurrency");
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(input.branchCode.trim())) issues.push("branchCode");
  if (!input.branchName.trim() || input.branchName.trim().length > 160) issues.push("branchName");
  if (input.countryCode && !/^[A-Za-z]{2}$/.test(input.countryCode.trim()))
    issues.push("countryCode");
  if (!input.fiscalYearCode.trim() || input.fiscalYearCode.trim().length > 20)
    issues.push("fiscalYearCode");

  if (!validDate(input.startsOn) || !validDate(input.endsOn)) {
    issues.push("fiscalDates");
  } else {
    const [startYear, startMonth] = input.startsOn.split("-").map(Number);
    const [endYear, endMonth] = input.endsOn.split("-").map(Number);
    const monthSpan = (endYear! - startYear!) * 12 + endMonth! - startMonth! + 1;
    if (input.endsOn < input.startsOn || monthSpan < 1 || monthSpan > 12)
      issues.push("fiscalDates");
  }
  return issues;
}
