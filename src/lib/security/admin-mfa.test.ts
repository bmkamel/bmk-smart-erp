import { describe, expect, it, vi } from "vitest";
import {
  AdminMfaRequiredError,
  checkAdminMfaGate,
  enrollAdminTotp,
  evaluateAdminMfaGate,
  listVerifiedTotpFactors,
  requiresAdminMfa,
  verifyAdminTotpCode,
  type MfaAuthApi,
} from "./admin-mfa";

describe("requiresAdminMfa", () => {
  it("requires MFA for every admin role", () => {
    for (const role of ["system_admin", "group_admin", "company_admin"]) {
      expect(requiresAdminMfa(role)).toBe(true);
    }
  });

  it("requires MFA for admin permission codes even without an admin role", () => {
    expect(requiresAdminMfa("accountant", ["accounting.journals.read", "system.admin"])).toBe(true);
    expect(requiresAdminMfa(null, ["admin"])).toBe(true);
  });

  it("does not require MFA for non-admin roles or lookalike permissions", () => {
    expect(requiresAdminMfa("accountant", ["accounting.journals.post"])).toBe(false);
    expect(requiresAdminMfa(null, ["administration.read"])).toBe(false);
    expect(requiresAdminMfa(undefined)).toBe(false);
  });
});

describe("evaluateAdminMfaGate", () => {
  const admin = { role: "company_admin" };

  it("allows non-admin sessions regardless of assurance level", () => {
    expect(
      evaluateAdminMfaGate({
        role: "accountant",
        currentLevel: "aal1",
        nextLevel: "aal1",
        verifiedFactorCount: 0,
      }),
    ).toMatchObject({ action: "allow", required: false });
  });

  it("allows an admin already at AAL2", () => {
    expect(
      evaluateAdminMfaGate({
        ...admin,
        currentLevel: "aal2",
        nextLevel: "aal2",
        verifiedFactorCount: 1,
      }),
    ).toMatchObject({ action: "allow", required: true });
  });

  it("challenges an admin below AAL2 who has a verified factor", () => {
    expect(
      evaluateAdminMfaGate({
        ...admin,
        currentLevel: "aal1",
        nextLevel: "aal2",
        verifiedFactorCount: 1,
      }),
    ).toMatchObject({ action: "challenge", required: true });
  });

  it("routes an admin without a verified factor to enrollment", () => {
    expect(
      evaluateAdminMfaGate({
        ...admin,
        currentLevel: "aal1",
        nextLevel: "aal1",
        verifiedFactorCount: 0,
      }),
    ).toMatchObject({ action: "enroll", required: true });
  });

  it("fails closed on missing assurance data for an admin", () => {
    expect(
      evaluateAdminMfaGate({
        ...admin,
        currentLevel: null,
        nextLevel: null,
        verifiedFactorCount: 0,
      }),
    ).toMatchObject({ action: "enroll" });
    expect(
      evaluateAdminMfaGate({
        ...admin,
        currentLevel: undefined,
        nextLevel: undefined,
        verifiedFactorCount: 2,
      }),
    ).toMatchObject({ action: "challenge" });
  });
});

function fakeMfa(overrides: Partial<MfaAuthApi> = {}): MfaAuthApi {
  return {
    getAuthenticatorAssuranceLevel: vi.fn(async () => ({
      data: { currentLevel: "aal1", nextLevel: "aal2" },
      error: null,
    })),
    listFactors: vi.fn(async () => ({
      data: {
        totp: [
          { id: "f1", factor_type: "totp", status: "verified" },
          { id: "f2", factor_type: "totp", status: "unverified" },
        ],
        all: [],
      },
      error: null,
    })),
    enroll: vi.fn(async () => ({
      data: { id: "f3", totp: { qr_code: "qr", secret: "s", uri: "otpauth://x" } },
      error: null,
    })),
    challenge: vi.fn(async () => ({ data: { id: "c1" }, error: null })),
    verify: vi.fn(async () => ({ data: { access_token: "tok" }, error: null })),
    unenroll: vi.fn(async () => ({ data: { id: "f1" }, error: null })),
    ...overrides,
  };
}

describe("MFA client adapter", () => {
  it("counts verified TOTP factors only", async () => {
    const factors = await listVerifiedTotpFactors(fakeMfa());
    expect(factors.map((f) => f.id)).toEqual(["f1"]);
  });

  it("checkAdminMfaGate challenges an AAL1 admin with a verified factor", async () => {
    await expect(checkAdminMfaGate(fakeMfa(), { role: "system_admin" })).resolves.toMatchObject({
      action: "challenge",
    });
  });

  it("checkAdminMfaGate allows non-admins without calling the MFA API", async () => {
    const mfa = fakeMfa();
    await expect(checkAdminMfaGate(mfa, { role: "accountant" })).resolves.toMatchObject({
      action: "allow",
    });
    expect(mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  });

  it("checkAdminMfaGate fails closed when the MFA API errors", async () => {
    const mfa = fakeMfa({
      getAuthenticatorAssuranceLevel: vi.fn(async () => ({
        data: null,
        error: { message: "boom" },
      })),
    });
    await expect(checkAdminMfaGate(mfa, { role: "group_admin" })).resolves.toMatchObject({
      action: "challenge",
      required: true,
    });
  });

  it("enrolls TOTP and surfaces API errors", async () => {
    await expect(enrollAdminTotp(fakeMfa())).resolves.toMatchObject({ id: "f3" });
    const failing = fakeMfa({
      enroll: vi.fn(async () => ({ data: null, error: { message: "disabled" } })),
    });
    await expect(enrollAdminTotp(failing)).rejects.toThrow(/enroll failed: disabled/);
  });

  it("verifies a 6-digit code via challenge + verify", async () => {
    const mfa = fakeMfa();
    await verifyAdminTotpCode(mfa, "f1", " 123456 ");
    expect(mfa.challenge).toHaveBeenCalledWith({ factorId: "f1" });
    expect(mfa.verify).toHaveBeenCalledWith({ factorId: "f1", challengeId: "c1", code: "123456" });
  });

  it("rejects malformed codes before calling the API", async () => {
    const mfa = fakeMfa();
    await expect(verifyAdminTotpCode(mfa, "f1", "12345")).rejects.toThrow(/6 digits/);
    await expect(verifyAdminTotpCode(mfa, "f1", "abcdef")).rejects.toThrow(/6 digits/);
    expect(mfa.challenge).not.toHaveBeenCalled();
  });

  it("AdminMfaRequiredError carries the required action", () => {
    const err = new AdminMfaRequiredError("enroll", "enrollment required");
    expect(err.action).toBe("enroll");
    expect(err.message).toContain("enrollment required");
  });
});
