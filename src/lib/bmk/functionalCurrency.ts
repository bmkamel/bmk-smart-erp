/** The legacy posting RPCs accept transaction amounts as functional currency.
 * Until FX accounting is implemented and verified, never default to AED or
 * silently post a foreign currency amount as a functional currency amount.
 */
export function currencyCode(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value.trim().toUpperCase())) {
    throw new Error("Currency is required");
  }
  return value.trim().toUpperCase();
}

export function companyCurrency(payload: unknown, companyId: string): string {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("company_id" in payload) ||
    payload.company_id !== companyId ||
    !("base_currency" in payload)
  ) {
    throw new Error("Company currency not verified");
  }
  return currencyCode(payload.base_currency);
}

export function isFunctionalCurrency(value: unknown, functional: string | null): boolean {
  try {
    return functional !== null && currencyCode(value) === currencyCode(functional);
  } catch {
    return false;
  }
}

export function requireFunctionalCurrency(value: unknown, functional: string | null): string {
  if (!isFunctionalCurrency(value, functional))
    throw new Error("Foreign or unverified currency is not supported by this posting path");
  return currencyCode(value);
}

export function cashCurrency(
  accounts: readonly { id: string; currency: string | null }[],
  id: string,
  functional: string | null,
): string {
  const account = accounts.find((a) => a.id === id);
  return requireFunctionalCurrency(account?.currency, functional);
}
