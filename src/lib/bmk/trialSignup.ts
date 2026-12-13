export type TrialSignupProfile = {
  nameEn: string;
  nameAr: string;
  country: string;
  currency: string;
  email: string;
  phone: string;
};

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
