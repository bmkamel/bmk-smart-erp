import { describe, expect, it, vi } from "vitest";
import { createMfaRestClient, tokenAssuranceLevel, type MfaTransport } from "./mfa-rest";

function fakeTransport(responses: Record<string, unknown>) {
  const calls: { path: string; method: string; body?: unknown }[] = [];
  const transport: MfaTransport = async (path, init) => {
    calls.push({ path, method: init.method, body: init.body });
    const key = `${init.method} ${path}`;
    if (!(key in responses)) throw new Error(`unexpected ${key}`);
    return responses[key];
  };
  return { transport, calls };
}

describe("mfa-rest client", () => {
  it("lists only TOTP factors from the user record", async () => {
    const { transport } = fakeTransport({
      "GET /auth/v1/user": {
        factors: [
          { id: "f1", factor_type: "totp", status: "verified", friendly_name: "Phone" },
          { id: "f2", factor_type: "phone", status: "verified" },
          { factor_type: "totp", status: "verified" },
        ],
      },
    });
    const factors = await createMfaRestClient(transport).listFactors();
    expect(factors).toEqual([
      {
        id: "f1",
        factorType: "totp",
        status: "verified",
        friendlyName: "Phone",
        createdAt: null,
      },
    ]);
  });

  it("enrolls and returns QR data URI, secret and uri", async () => {
    const { transport, calls } = fakeTransport({
      "POST /auth/v1/factors": {
        id: "f9",
        totp: { qr_code: "data:image/svg+xml;utf-8,<svg/>", secret: "ABC", uri: "otpauth://x" },
      },
    });
    const enrollment = await createMfaRestClient(transport).enroll();
    expect(enrollment.factorId).toBe("f9");
    expect(enrollment.secret).toBe("ABC");
    expect(calls[0]?.body).toEqual({ factor_type: "totp", friendly_name: "Nexus Cloud ERP" });
  });

  it("rejects a non-data-URI QR payload", async () => {
    const { transport } = fakeTransport({
      "POST /auth/v1/factors": {
        id: "f9",
        totp: { qr_code: "https://evil.example/qr", secret: "ABC", uri: "otpauth://x" },
      },
    });
    await expect(createMfaRestClient(transport).enroll()).rejects.toThrow(/QR/);
  });

  it("challenges then verifies with the 6-digit code", async () => {
    const { transport, calls } = fakeTransport({
      "POST /auth/v1/factors/f9/challenge": { id: "ch1" },
      "POST /auth/v1/factors/f9/verify": { access_token: "t" },
    });
    const session = await createMfaRestClient(transport).verifyCode("f9", " 123456 ");
    expect(session).toBeNull();
    expect(calls.map((c) => c.path)).toEqual([
      "/auth/v1/factors/f9/challenge",
      "/auth/v1/factors/f9/verify",
    ]);
    expect(calls[1]?.body).toEqual({ challenge_id: "ch1", code: "123456" });
  });

  it("returns the upgraded AAL2 session from a challenge verify", async () => {
    const { transport } = fakeTransport({
      "POST /auth/v1/factors/f9/challenge": { id: "ch1" },
      "POST /auth/v1/factors/f9/verify": { access_token: "aal2-token", expires_in: 3600 },
    });
    await expect(createMfaRestClient(transport).verifyCode("f9", "123456")).resolves.toEqual({
      accessToken: "aal2-token",
      expiresIn: 3600,
    });
  });

  it("refuses malformed codes before any request", async () => {
    const transport = vi.fn(async () => ({}));
    await expect(createMfaRestClient(transport).verifyCode("f9", "12345")).rejects.toThrow(
      /6 digits/,
    );
    await expect(createMfaRestClient(transport).verifyCode("f9", "abcdef")).rejects.toThrow(
      /6 digits/,
    );
    expect(transport).not.toHaveBeenCalled();
  });

  it("unenrolls by id", async () => {
    const { transport, calls } = fakeTransport({ "DELETE /auth/v1/factors/f9": null });
    await createMfaRestClient(transport).unenroll("f9");
    expect(calls).toEqual([{ path: "/auth/v1/factors/f9", method: "DELETE", body: undefined }]);
  });
});

describe("tokenAssuranceLevel", () => {
  const jwt = (claims: object) => `x.${btoa(JSON.stringify(claims)).replace(/=/g, "")}.y`;
  it("reads aal claims and rejects garbage", () => {
    expect(tokenAssuranceLevel(jwt({ aal: "aal2" }))).toBe("aal2");
    expect(tokenAssuranceLevel(jwt({ aal: "aal1" }))).toBe("aal1");
    expect(tokenAssuranceLevel(jwt({}))).toBeNull();
    expect(tokenAssuranceLevel("not-a-jwt")).toBeNull();
  });
});
