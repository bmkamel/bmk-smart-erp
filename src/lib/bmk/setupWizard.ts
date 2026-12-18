import { validateCompanySetupInput, type CompanySetupInput } from "./organizationSetup";

/** Setup Wizard: installer-style, resumable, group-first then per-company. */
export type WizardMode = "group" | "single";
/** Per-company posting policy: direct auto-post on save, or maker/checker/poster. */
export type PostingPolicy = "direct" | "maker_checker_poster";
export type CompanyProgress = "pending" | "created" | "chart" | "fiscal" | "done" | "failed";
export type WizardCompany = Omit<CompanySetupInput, "groupId"> & {
  framework: string;
  postingPolicy: PostingPolicy;
  progress: CompanyProgress;
  companyId: string | null;
  error: string | null;
};
export type SetupWizardState = {
  version: 1;
  mode: WizardMode | null;
  groupName: string;
  presentationCurrency: string;
  companies: WizardCompany[];
  step: number;
  finished: boolean;
  updatedAt: string;
};

export function blankCompany(year = new Date().getFullYear()): WizardCompany {
  return {
    companyCode: "",
    companyName: "",
    baseCurrency: "",
    branchCode: "MAIN",
    branchName: "Head Office",
    countryCode: "",
    taxRegime: "",
    fiscalCalendar: "",
    fiscalYearCode: String(year),
    startsOn: `${year}-01-01`,
    endsOn: `${year}-12-31`,
    framework: "ifrs",
    postingPolicy: "maker_checker_poster",
    progress: "pending",
    companyId: null,
    error: null,
  };
}
export function initialWizard(): SetupWizardState {
  return {
    version: 1,
    mode: null,
    groupName: "",
    presentationCurrency: "",
    companies: [blankCompany()],
    step: 0,
    finished: false,
    updatedAt: new Date().toISOString(),
  };
}
/** Steps: 0 mode, 1 group (group mode only), 2..2+n-1 companies, last review/apply. */
export function wizardSteps(s: SetupWizardState): string[] {
  const steps = ["mode"];
  if (s.mode === "group") steps.push("group");
  s.companies.forEach((_, i) => steps.push(`company:${i}`));
  steps.push("review");
  return steps;
}
export function setMode(s: SetupWizardState, mode: WizardMode): SetupWizardState {
  return {
    ...s,
    mode,
    companies: mode === "single" ? [s.companies[0] ?? blankCompany()] : s.companies,
  };
}
export function addCompany(s: SetupWizardState): SetupWizardState {
  return s.mode === "group" ? { ...s, companies: [...s.companies, blankCompany()] } : s;
}
export function validateWizardStep(s: SetupWizardState, existingCodes: string[] = []): string[] {
  const step = wizardSteps(s)[Math.min(s.step, wizardSteps(s).length - 1)];
  if (step === "mode") return s.mode ? [] : ["mode"];
  if (step === "group") return s.groupName.trim() ? [] : ["groupName"];
  if (step?.startsWith("company:")) {
    const i = Number(step.split(":")[1]);
    const c = s.companies[i];
    if (!c) return ["company"];
    const others = [
      ...existingCodes,
      ...s.companies.filter((_, j) => j !== i).map((x) => x.companyCode),
    ];
    return validateCompanySetupInput({ ...c, groupId: "wizard" }, others);
  }
  return s.companies.flatMap((c, i) =>
    validateCompanySetupInput({ ...c, groupId: "wizard" }, [
      ...existingCodes,
      ...s.companies.filter((_, j) => j !== i).map((x) => x.companyCode),
    ]),
  );
}
export function nextStep(s: SetupWizardState, existingCodes: string[] = []): SetupWizardState {
  if (validateWizardStep(s, existingCodes).length) return s;
  return { ...s, step: Math.min(s.step + 1, wizardSteps(s).length - 1) };
}
export function prevStep(s: SetupWizardState): SetupWizardState {
  return { ...s, step: Math.max(0, s.step - 1) };
}
export const wizardStorageKey = (tenantId: string) => `bmk-setup-wizard:${tenantId}`;
export function serializeWizard(s: SetupWizardState): string {
  return JSON.stringify({ ...s, updatedAt: new Date().toISOString() });
}
export function parseWizard(raw: string | null): SetupWizardState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as SetupWizardState;
    if (v.version !== 1 || !Array.isArray(v.companies) || !v.companies.length) return null;
    return {
      ...initialWizard(),
      ...v,
      companies: v.companies.map((c) => ({
        ...blankCompany(),
        ...c,
        postingPolicy: c.postingPolicy === "direct" ? "direct" : "maker_checker_poster",
      })),
    };
  } catch {
    return null;
  }
}
/** Ordered apply operations for one company; resume skips completed stages. */
export function applyPlan(c: WizardCompany): string[] {
  const all = ["create", "chart", "fiscal", "settings"];
  const done = { pending: 0, created: 1, chart: 2, fiscal: 3, done: 4, failed: 0 }[c.progress];
  return c.progress === "failed" && c.companyId ? all.slice(1) : all.slice(done);
}
