import { describe, expect, it } from "vitest";
import {
  fxActionArgs,
  fxPrepareArgs,
  fxRevaluationMigrationEnabled,
} from "@/lib/bmk/fxRevaluation";

const ids = {
  cashAccountId: "00000000-0000-4000-8000-000000000001",
  gainAccountId: "00000000-0000-4000-8000-000000000002",
  lossAccountId: "00000000-0000-4000-8000-000000000003",
};

describe("FX revaluation request guards", () => {
  it("keeps the 0048 workspace disabled unless deployment explicitly confirms it", () => {
    expect(fxRevaluationMigrationEnabled(undefined)).toBe(false);
    expect(fxRevaluationMigrationEnabled("TRUE")).toBe(false);
    expect(fxRevaluationMigrationEnabled("true")).toBe(true);
  });

  it("builds exact UUID and date arguments without numeric conversion", () => {
    expect(fxPrepareArgs({ ...ids, asOf: "2026-12-31" })).toEqual({
      p_cash_account: ids.cashAccountId,
      p_as_of: "2026-12-31",
      p_gain_account: ids.gainAccountId,
      p_loss_account: ids.lossAccountId,
    });
  });

  it("rejects malformed IDs, impossible dates, and duplicate gain/loss accounts", () => {
    expect(() =>
      fxPrepareArgs({ ...ids, cashAccountId: "x", asOf: "2026-12-31" }),
    ).toThrow();
    expect(() => fxPrepareArgs({ ...ids, asOf: "2026-02-30" })).toThrow();
    expect(() =>
      fxPrepareArgs({
        ...ids,
        lossAccountId: ids.gainAccountId,
        asOf: "2026-12-31",
      }),
    ).toThrow(/different/);
  });

  it("requires a reason for cancellation and omits it from other actions", () => {
    expect(() =>
      fxActionArgs({
        runId: ids.cashAccountId,
        action: "cancel",
        reason: " ",
      }),
    ).toThrow(/reason/);
    expect(
      fxActionArgs({ runId: ids.cashAccountId, action: "approve" }),
    ).toEqual({
      p_run: ids.cashAccountId,
      p_action: "approve",
      p_reason: null,
    });
    expect(
      fxActionArgs({
        runId: ids.cashAccountId,
        action: "cancel",
        reason: "  stale rate ",
      }),
    ).toEqual({
      p_run: ids.cashAccountId,
      p_action: "cancel",
      p_reason: "stale rate",
    });
  });
});
