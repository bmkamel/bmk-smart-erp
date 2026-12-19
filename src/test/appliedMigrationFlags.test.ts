import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Guard: migrations through 0081 were applied live once via the
// owner-approved Lovable managed path (registry 86, verified 2026-12-19)
// and their RPCs are present in the live database. The client flags below
// must therefore stay enabled in .env (the published bundle) and
// .env.example; flipping one back to false silently disables a built,
// live-backed screen. 0082 is code-only and has no client flag.
// MFA enforcement (VITE_BMK_ADMIN_MFA_ENFORCED) is deliberately NOT in
// this list: it stays off until every admin has enrolled a TOTP factor.
const LIVE_APPLIED_FLAGS = [
  "VITE_BMK_RECURRING_TEMPLATE_0034_APPLIED",
  "VITE_BMK_FX_REVALUATION_0048_APPLIED",
  "VITE_BMK_PERIOD_CLOSE_0049_APPLIED",
  "VITE_BMK_YEAR_CLOSE_0051_APPLIED",
  "VITE_BMK_TRIAL_BALANCE_0052_APPLIED",
  "VITE_BMK_COMMERCIAL_QUANTITY_GUARDS_0054_APPLIED",
  "VITE_BMK_LEASE_POSTING_0056_APPLIED",
  "VITE_BMK_INVENTORY_TRANSFERS_0062_APPLIED",
  "VITE_BMK_GOVERNED_POSTING_0072_APPLIED",
  "VITE_BMK_BANK_RECONCILIATION_0074_APPLIED",
  "VITE_BMK_GOVERNED_GENERATION_0075_APPLIED",
  "VITE_BMK_CALCULATION_PERSISTENCE_0077_APPLIED",
  "VITE_BMK_ARAP_GOVERNED_0079_APPLIED",
] as const;

function flagValue(contents: string, flag: string): string | null {
  const match = contents.match(new RegExp(`^${flag}=(.*)$`, "m"));
  return match ? match[1]!.trim().replace(/^"|"$/g, "") : null;
}

describe("live-applied migration client flags", () => {
  for (const file of [".env", ".env.example"]) {
    it(`${file} keeps every live-applied flag enabled`, () => {
      const contents = readFileSync(join(process.cwd(), file), "utf8");
      for (const flag of LIVE_APPLIED_FLAGS) {
        expect(flagValue(contents, flag), `${flag} in ${file}`).toBe("true");
      }
    });
  }
});
