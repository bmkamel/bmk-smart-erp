import { describe, expect, it } from "vitest";
import {
  addCompany,
  applyPlan,
  blankCompany,
  initialWizard,
  nextStep,
  parseWizard,
  serializeWizard,
  setMode,
  wizardSteps,
} from "./setupWizard";

const filled = () => ({
  ...blankCompany(2026),
  companyCode: "EG1",
  companyName: "Egypt Co",
  baseCurrency: "EGP",
  countryCode: "EG",
});

describe("setup wizard", () => {
  it("asks group vs single first, group adds group step and repeatable companies", () => {
    let s = initialWizard();
    expect(wizardSteps(s)[0]).toBe("mode");
    expect(nextStep(s).step).toBe(0);
    s = setMode(s, "group");
    expect(wizardSteps(s)).toEqual(["mode", "group", "company:0", "review"]);
    s = addCompany(s);
    expect(wizardSteps(s)).toContain("company:1");
    expect(setMode(s, "single").companies).toHaveLength(1);
  });
  it("validates each company and duplicate codes", () => {
    let s = {
      ...setMode(initialWizard(), "group"),
      groupName: "BMK",
      companies: [filled(), filled()],
      step: 2,
    };
    expect(nextStep(s).step).toBe(2);
    s = { ...s, companies: [filled(), { ...filled(), companyCode: "SA1" }] };
    expect(nextStep(s).step).toBe(3);
  });
  it("persists and resumes progress", () => {
    const s = {
      ...setMode(initialWizard(), "single"),
      companies: [{ ...filled(), progress: "chart" as const, companyId: "x" }],
      step: 2,
    };
    const back = parseWizard(serializeWizard(s));
    expect(back?.step).toBe(2);
    expect(back?.companies[0]?.progress).toBe("chart");
    expect(parseWizard("junk")).toBeNull();
  });
  it("defaults each company to maker/checker/poster and persists direct choice per company", () => {
    expect(blankCompany(2026).postingPolicy).toBe("maker_checker_poster");
    const s = {
      ...setMode(initialWizard(), "group"),
      groupName: "BMK",
      companies: [
        { ...filled(), postingPolicy: "direct" as const },
        { ...filled(), companyCode: "SA1" },
      ],
      step: 2,
    };
    const back = parseWizard(serializeWizard(s));
    expect(back?.companies.map((c) => c.postingPolicy)).toEqual(["direct", "maker_checker_poster"]);
    const legacy = parseWizard(
      JSON.stringify({ ...s, companies: [{ ...filled(), postingPolicy: "bogus" }] }),
    );
    expect(legacy?.companies[0]?.postingPolicy).toBe("maker_checker_poster");
  });
  it("apply plan resumes from completed stage", () => {
    expect(applyPlan(filled())).toEqual(["create", "chart", "fiscal", "settings"]);
    expect(applyPlan({ ...filled(), progress: "fiscal", companyId: "x" })).toEqual(["settings"]);
    expect(applyPlan({ ...filled(), progress: "done", companyId: "x" })).toEqual([]);
  });
});
