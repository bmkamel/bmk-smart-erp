import { describe, expect, it } from "vitest";
import {
  PERIOD_CLOSE_TASKS,
  attestPeriodCloseArgs,
  periodCloseMigrationEnabled,
  periodCloseReadyForReview,
  periodCloseWorkspaceArgs,
  reviewPeriodCloseArgs,
  startPeriodCloseArgs,
} from "@/lib/bmk/periodClose";

const periodId = "00000000-0000-4000-8000-000000000001";
const caseId = "00000000-0000-4000-8000-000000000002";
const tasks = PERIOD_CLOSE_TASKS.map((code, index) => ({
  code,
  evidence: `evidence ${index + 1}`,
  attested_by: `00000000-0000-4000-8000-${String(index + 10).padStart(12, "0")}`,
}));

describe("period-close readiness guards", () => {
  it("fails closed until managed migration 0049 is explicitly confirmed", () => {
    expect(periodCloseMigrationEnabled("true")).toBe(true);
    expect(periodCloseMigrationEnabled("TRUE")).toBe(false);
    expect(periodCloseMigrationEnabled(undefined)).toBe(false);
  });

  it("keeps period and case identifiers scoped as UUID strings", () => {
    expect(periodCloseWorkspaceArgs(periodId)).toEqual({ p_period: periodId });
    expect(startPeriodCloseArgs(periodId)).toEqual({ p_period: periodId });
    expect(reviewPeriodCloseArgs(caseId)).toEqual({ p_case: caseId });
    expect(() => periodCloseWorkspaceArgs("period-1")).toThrow();
  });

  it("accepts only a known checklist task and bounded evidence text", () => {
    expect(
      attestPeriodCloseArgs({ caseId, task: "BANK_RECONCILIATION", evidence: " bank statement " }),
    ).toEqual({
      p_case: caseId,
      p_task: "BANK_RECONCILIATION",
      p_evidence: "bank statement",
    });
    expect(() => attestPeriodCloseArgs({ caseId, task: "OTHER", evidence: "reference" })).toThrow(
      /Unknown/,
    );
    expect(() =>
      attestPeriodCloseArgs({ caseId, task: "BANK_RECONCILIATION", evidence: " " }),
    ).toThrow(/Evidence/);
    expect(() =>
      attestPeriodCloseArgs({ caseId, task: "BANK_RECONCILIATION", evidence: "x".repeat(4001) }),
    ).toThrow(/4000/);
  });

  it("requires all ten task attestations and clean automated checks before review", () => {
    expect(periodCloseReadyForReview({ automated_checks_pass: true }, tasks)).toBe(true);
    expect(periodCloseReadyForReview({ automated_checks_pass: false }, tasks)).toBe(false);
    expect(periodCloseReadyForReview({ automated_checks_pass: true }, tasks.slice(1))).toBe(false);
    expect(
      periodCloseReadyForReview(
        { automated_checks_pass: true },
        tasks.map((task, index) => (index === 3 ? { ...task, attested_by: null } : task)),
      ),
    ).toBe(false);
  });
});
