import { describe, expect, it } from "vitest";
import {
  aggregateAdminSignal,
  companyAdminProbeScopes,
  decideSignInMfa,
  isAdminMfaEnforced,
} from "./mfa-signin";

describe("decideSignInMfa", () => {
  it("allows a session already at AAL2 without a challenge", () => {
    expect(
      decideSignInMfa({
        aal: "aal2",
        verifiedFactorCount: 1,
        adminSignal: "admin",
        enforced: true,
      }).action,
    ).toBe("allow");
  });

  it("challenges any account with a verified factor, flag or not", () => {
    for (const enforced of [false, true]) {
      expect(
        decideSignInMfa({
          aal: "aal1",
          verifiedFactorCount: 1,
          adminSignal: "not_admin",
          enforced,
        }).action,
      ).toBe("challenge");
    }
  });

  it("challenges when the AAL claim is unknown but a factor exists", () => {
    expect(
      decideSignInMfa({
        aal: null,
        verifiedFactorCount: 2,
        adminSignal: "unknown",
        enforced: false,
      }).action,
    ).toBe("challenge");
  });

  it("allows accounts without a factor while enforcement is off", () => {
    expect(
      decideSignInMfa({
        aal: "aal1",
        verifiedFactorCount: 0,
        adminSignal: "admin",
        enforced: false,
      }).action,
    ).toBe("allow");
  });

  it("blocks an enforced admin without a factor until enrollment", () => {
    expect(
      decideSignInMfa({
        aal: "aal1",
        verifiedFactorCount: 0,
        adminSignal: "admin",
        enforced: true,
      }).action,
    ).toBe("block_enroll");
  });

  it("fails closed when the admin signal is unknown under enforcement", () => {
    expect(
      decideSignInMfa({
        aal: "aal1",
        verifiedFactorCount: 0,
        adminSignal: "unknown",
        enforced: true,
      }).action,
    ).toBe("block_unverified");
  });

  it("allows a proven non-admin under enforcement", () => {
    expect(
      decideSignInMfa({
        aal: "aal1",
        verifiedFactorCount: 0,
        adminSignal: "not_admin",
        enforced: true,
      }).action,
    ).toBe("allow");
  });
});

describe("aggregateAdminSignal", () => {
  it("any success proves admin", () => {
    expect(aggregateAdminSignal(["denied", "admin"])).toBe("admin");
  });

  it("only definitive denials prove not-admin", () => {
    expect(aggregateAdminSignal(["denied", "denied"])).toBe("not_admin");
    expect(aggregateAdminSignal(["denied", "error"])).toBe("unknown");
    expect(aggregateAdminSignal([])).toBe("unknown");
  });
});

describe("companyAdminProbeScopes", () => {
  it("dedupes branch repeats of one company, preserving order", () => {
    expect(
      companyAdminProbeScopes([
        { tenant_id: "t1", company_id: "c1" },
        { tenant_id: "t1", company_id: "c1" },
        { tenant_id: "t1", company_id: "c2" },
        { tenant_id: "t1", company_id: "c1" },
      ]),
    ).toEqual([
      { tenant_id: "t1", company_id: "c1" },
      { tenant_id: "t1", company_id: "c2" },
    ]);
  });

  it("keeps the same company id under another tenant distinct", () => {
    expect(
      companyAdminProbeScopes([
        { tenant_id: "t1", company_id: "c1" },
        { tenant_id: "t2", company_id: "c1" },
      ]),
    ).toHaveLength(2);
  });

  it("returns no probes for a user without scopes", () => {
    expect(companyAdminProbeScopes([])).toEqual([]);
  });
});

describe("isAdminMfaEnforced", () => {
  it('only the exact string "true" enables enforcement', () => {
    expect(isAdminMfaEnforced("true")).toBe(true);
    expect(isAdminMfaEnforced("false")).toBe(false);
    expect(isAdminMfaEnforced("TRUE")).toBe(false);
    expect(isAdminMfaEnforced(undefined)).toBe(false);
  });
});
