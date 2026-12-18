import { describe, expect, it } from "vitest";
import {
  RPC_CONTRACT_SCHEMAS,
  RPC_ERROR_SCHEMAS,
  isCoreRpcEnabled,
  isCoreRpcName,
  parseRpcError,
  validateRpcRequest,
  validateRpcResponse,
  type CoreRpcName,
} from "./contractSchemas";
import { RPC_SIGNATURES } from "./contract";

const UUID = "123e4567-e89b-42d3-a456-426614174000";
const UUID2 = "123e4567-e89b-42d3-a456-426614174001";

describe("RPC contract schemas (#299)", () => {
  it("covers posting, onboarding and entitlements core RPCs", () => {
    const areas = new Set(Object.values(RPC_CONTRACT_SCHEMAS).map((schema) => schema.area));
    expect(areas).toEqual(new Set(["posting", "onboarding", "entitlements"]));
    expect(Object.keys(RPC_CONTRACT_SCHEMAS).length).toBeGreaterThanOrEqual(25);
  });

  it("derives every input schema from the registered signature without drift", () => {
    for (const schema of Object.values(RPC_CONTRACT_SCHEMAS)) {
      expect(schema.input.map((field) => [field.name, field.postgresType])).toEqual(
        RPC_SIGNATURES[schema.name].map(([name, type]) => [name, type]),
      );
      expect(schema.errors).toEqual(RPC_ERROR_SCHEMAS.map((entry) => entry.code));
    }
  });

  it("keeps migration-gated RPCs disabled until applied live", () => {
    const gated: CoreRpcName[] = [
      "bmk_governed_posting_workspace",
      "bmk_action_governed_posting",
      "bmk_request_governed_posting",
      "bmk_set_company_posting_policy",
      "bmk_generate_depreciation_request",
      "bmk_generate_recurring_request",
      "bmk_setup_draft_save",
    ];
    for (const name of gated) {
      expect(isCoreRpcEnabled(name)).toBe(false);
      expect(RPC_CONTRACT_SCHEMAS[name].availability.state).toBe("migration_gated");
    }
    expect(isCoreRpcEnabled("bmk_create_journal")).toBe(true);
    expect(isCoreRpcEnabled("bmk_my_entitlements")).toBe(true);
    expect(isCoreRpcName("bmk_create_journal")).toBe(true);
    expect(isCoreRpcName("bmk_not_a_real_rpc")).toBe(false);
  });

  it("accepts a well-formed posting request and rejects contract violations", () => {
    const valid = {
      t: UUID,
      c: UUID2,
      b: null,
      period: UUID,
      entry_day: "2026-12-18",
      memo: "Opening",
      request_id: UUID2,
      lines: [{ account_id: UUID, debit: "100.00", credit: "0" }],
    };
    // Branch scope must be a UUID when the signature declares it.
    expect(validateRpcRequest("bmk_create_journal", valid)).toEqual([
      "b is a required scope argument",
    ]);
    expect(validateRpcRequest("bmk_create_journal", { ...valid, b: UUID })).toEqual([]);
    expect(validateRpcRequest("bmk_create_journal", { ...valid, b: UUID, surprise: 1 })).toEqual([
      "unknown argument surprise for bmk_create_journal",
    ]);
    const { memo: _memo, ...missing } = { ...valid, b: UUID };
    expect(validateRpcRequest("bmk_create_journal", missing)).toEqual([
      "missing argument memo for bmk_create_journal",
    ]);
    expect(
      validateRpcRequest("bmk_create_journal", {
        ...valid,
        b: UUID,
        entry_day: "2026-02-30",
        period: "not-a-uuid",
      }),
    ).toEqual(["period must be uuid", "entry_day must be date"]);
  });

  it("validates onboarding and entitlements argument types", () => {
    expect(
      validateRpcRequest("bmk_set_company_modules", {
        t: UUID,
        c: UUID2,
        p_enabled: ["finance", "sales"],
      }),
    ).toEqual([]);
    expect(
      validateRpcRequest("bmk_set_company_modules", {
        t: UUID,
        c: UUID2,
        p_enabled: "finance",
      }),
    ).toEqual(["p_enabled must be text[]"]);
    expect(validateRpcRequest("bmk_public_signup_enabled", {})).toEqual([]);
    expect(
      validateRpcRequest("bmk_renew_subscription", {
        p_tenant_id: null,
        p_starts_on: "2027-01-01",
        p_ends_on: "2027-12-31",
      }),
    ).toEqual(["p_tenant_id is a required scope argument"]);
  });

  it("validates response kinds", () => {
    expect(validateRpcResponse("bmk_public_signup_enabled", true)).toBe(true);
    expect(validateRpcResponse("bmk_public_signup_enabled", "yes")).toBe(false);
    expect(validateRpcResponse("bmk_claim_invite", 2)).toBe(true);
    expect(validateRpcResponse("bmk_my_entitlements", { modules: [] })).toBe(true);
    expect(validateRpcResponse("bmk_my_entitlements", undefined)).toBe(false);
  });

  it("classifies contract errors: denied never retries, serialization may", () => {
    expect(parseRpcError(403, { code: "42501", message: "denied" })).toMatchObject({
      category: "denied",
      denied: true,
      retryable: false,
    });
    expect(parseRpcError(401, null)).toMatchObject({ category: "denied", denied: true });
    expect(parseRpcError(409, { code: "40001", message: "retry" })).toMatchObject({
      category: "conflict",
      retryable: true,
    });
    expect(parseRpcError(409, { code: "23505", message: "duplicate" })).toMatchObject({
      category: "conflict",
      retryable: false,
    });
    expect(parseRpcError(400, { code: "P0001", message: "period closed" })).toMatchObject({
      category: "business_rule",
      denied: false,
    });
    expect(parseRpcError(500, { message: "boom" })).toMatchObject({
      category: "unknown",
      code: null,
    });
  });
});
