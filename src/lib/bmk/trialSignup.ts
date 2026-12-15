import { z } from "zod";

const trialSignupReferenceListsSchema = z.object({
  countries: z.array(
    z.object({
      code: z.string().min(2),
      name_en: z.string().trim().min(1),
      name_ar: z.string().trim().min(1).nullable(),
      default_currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .nullable(),
    }),
  ),
  currencies: z.array(
    z.object({
      code: z.string().regex(/^[A-Z]{3}$/),
      decimals: z.number().int().nonnegative(),
      name_en: z.string().trim().min(1).nullable(),
      name_ar: z.string().trim().min(1).nullable(),
    }),
  ),
  modules: z
    .array(
      z.object({
        code: z.string().regex(/^[a-z][a-z0-9_]*$/),
        name: z.string().trim().min(1),
        // Not present in the currently deployed reference RPC; accepted when a
        // future governed catalog response publishes complete prerequisites.
        dependencies: z
          .array(z.string().regex(/^[a-z][a-z0-9_]*$/))
          .optional()
          .superRefine((dependencies, context) => {
            if (!dependencies) return;
            if (new Set(dependencies).size !== dependencies.length) {
              context.addIssue({ code: "custom", message: "Duplicate module dependency" });
            }
          }),
      }),
    )
    .superRefine((modules, context) => {
      const seen = new Set<string>();
      modules.forEach((module, index) => {
        if (seen.has(module.code)) {
          context.addIssue({
            code: "custom",
            message: "Duplicate module code",
            path: [index, "code"],
          });
        }
        seen.add(module.code);
      });
    }),
});

export type TrialSignupReferenceLists = z.infer<typeof trialSignupReferenceListsSchema>;

export function parseTrialSignupReferenceLists(value: unknown): TrialSignupReferenceLists {
  return trialSignupReferenceListsSchema.parse(value);
}

const arabicTrialModuleNames: Record<string, string> = {
  gl: "دفتر الأستاذ العام",
  ar: "الذمم المدينة",
  ap: "الذمم الدائنة",
  treasury: "الخزينة والنقدية",
  fixed_assets: "الأصول الثابتة",
  tax: "الضرائب",
  consolidation: "التوحيد المالي",
  inventory: "المخزون",
  procurement: "المشتريات",
  sales: "المبيعات",
  crm: "إدارة علاقات العملاء",
  pos: "نقطة البيع",
  manufacturing: "التصنيع",
  projects: "إدارة المشاريع",
  hr_payroll: "الموارد البشرية والرواتب",
  education: "التعليم وحسابات الطلاب",
};

export function localizedTrialModuleName(code: string, name: string, arabic: boolean): string {
  return arabic ? (arabicTrialModuleNames[code] ?? name) : name;
}

export type TrialSignupProfile = {
  nameEn: string;
  nameAr: string;
  country: string;
  currency: string;
  email: string;
  phone: string;
};

/** Generate the existing five-character setup code without predictable time-based collisions. */
export function createTrialSignupSuffix(): string {
  const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(5));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export function hasTrialSignupName(nameEn: string, nameAr: string): boolean {
  return Boolean(nameEn.trim() || nameAr.trim());
}

/** Empty module arrays mean "all modules" to the existing signup RPC, so require an explicit choice. */
export function canContinueTrialSignup(
  availableModules: string[],
  pickedModules: Record<string, boolean>,
): boolean {
  return availableModules.length > 0 && availableModules.some((code) => pickedModules[code]);
}

/** Signup requires both selected codes to exist in the current active server catalog. */
export function hasActiveTrialSignupLocation(
  country: string,
  currency: string,
  countries: string[],
  currencies: string[],
): boolean {
  return Boolean(
    country && currency && countries.includes(country) && currencies.includes(currency),
  );
}

/** Use a country's default only when that currency is also present in the active catalog. */
export function defaultTrialSignupCurrency(
  country: string,
  countries: Array<{ code: string; default_currency: string | null }>,
  currencies: string[],
): string {
  const preferred = countries.find((item) => item.code === country)?.default_currency;
  return preferred && currencies.includes(preferred) ? preferred : "";
}

export function buildTrialSignupPayload(
  profile: TrialSignupProfile,
  suffix: string,
  selectedModules: string[],
) {
  if (selectedModules.length === 0) {
    throw new Error("Select at least one system before starting the trial");
  }
  const displayName = profile.nameEn.trim() || profile.nameAr.trim();
  return {
    p_tenant_code: `T-${suffix}`,
    p_tenant_name: displayName,
    p_group_code: `G-${suffix}`,
    p_group_name: displayName,
    p_name_ar: profile.nameAr.trim() || null,
    p_name_en: profile.nameEn.trim() || null,
    p_country: profile.country || null,
    p_currency: profile.currency || null,
    p_email: profile.email.trim(),
    p_phone: profile.phone.trim(),
    p_trial_days: 90,
    p_modules: selectedModules,
  };
}
