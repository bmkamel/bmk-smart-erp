import { describe, expect, it } from "vitest";
import {
  CALCULATION_SUITES,
  SUITE_MODULE,
  canTransition,
  canonicalJson,
  envelopeHash,
  idempotencyKey,
  nextStatus,
  validateEnvelope,
} from "@/lib/bmk/calculationPersistence";
import { AREAS } from "@/lib/bmk/areas";

const envelope = () =>
  validateEnvelope({
    schema: "bmk.calculation-run/v1",
    suite: "payroll",
    title: " January payroll ",
    periodLabel: "2026-01",
    currency: "aed",
    payload: { b: 2, a: { d: 4, c: 3 } },
    result: { net: "10915.98" },
  });

describe("calculation persistence envelope", () => {
  it("covers every calculation suite with its module gate", () => {
    expect(CALCULATION_SUITES).toHaveLength(8);
    for (const suite of CALCULATION_SUITES) {
      const area = AREAS.find((a) => a.id === suite);
      expect(area, suite).toBeTruthy();
      expect(SUITE_MODULE[suite]).toBe(area?.module);
      expect(area?.views).toContain("bmk_calculation_runs_workspace");
      expect(area?.actions).toContain("bmk_save_calculation_run");
    }
  });

  it("canonicalises, hashes deterministically and builds a scoped idempotency key", async () => {
    const env = envelope();
    expect(env.title).toBe("January payroll");
    expect(env.currency).toBe("AED");
    expect(canonicalJson(env.payload)).toBe('{"a":{"c":3,"d":4},"b":2}');
    const hash = await envelopeHash(env);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await envelopeHash(envelope())).toBe(hash);
    const key = idempotencyKey(
      { tenant_id: "t", company_id: "c", branch_id: "b" },
      env,
      hash,
    );
    expect(key).toContain("payroll");
    expect(key).toContain(hash);
  });

  it("fails closed on unknown suites, bad currency and non-object payloads", () => {
    const base = {
      schema: "bmk.calculation-run/v1",
      suite: "payroll",
      title: "x",
      periodLabel: "",
      currency: "",
      payload: {},
      result: {},
    };
    expect(() => validateEnvelope({ ...base, suite: "unknown" })).toThrow();
    expect(() => validateEnvelope({ ...base, currency: "AEDX" })).toThrow();
    expect(() => validateEnvelope({ ...base, payload: [] })).toThrow();
    expect(() => validateEnvelope({ ...base, title: " " })).toThrow();
    expect(() => canonicalJson({ n: Number.NaN })).toThrow();
  });

  it("enforces lifecycle and maker/checker/approver separation", () => {
    expect(nextStatus("draft", "review")).toBe("reviewed");
    expect(nextStatus("reviewed", "approve")).toBe("approved");
    expect(() => nextStatus("draft", "approve")).toThrow();
    expect(() => nextStatus("archived", "archive")).toThrow();
    const draft = { status: "draft" as const, created_by: "maker", reviewed_by: null };
    expect(canTransition(draft, "review", "maker")).toBe(false);
    expect(canTransition(draft, "review", "checker")).toBe(true);
    const reviewed = {
      status: "reviewed" as const,
      created_by: "maker",
      reviewed_by: "checker",
    };
    expect(canTransition(reviewed, "approve", "checker")).toBe(false);
    expect(canTransition(reviewed, "approve", "approver")).toBe(true);
    expect(canTransition(reviewed, "approve", null)).toBe(false);
  });
});
