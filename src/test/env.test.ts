import { describe, expect, it } from "vitest";
import {
  assertPublishableKey,
  isBmkConfigured,
  isRealAuthConfigured,
  isWorkerConfigured,
  looksLikeServiceRoleKey,
} from "@/lib/config/env";

// Builds a JWT-shaped string (header.payload.signature) with the given payload.
function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.sig`;
}

describe("service_role key detection", () => {
  it("flags new-style secret keys", () => {
    expect(looksLikeServiceRoleKey("sb_secret_abc123")).toBe(true);
  });

  it("flags legacy service_role JWTs", () => {
    expect(looksLikeServiceRoleKey(jwt({ role: "service_role" }))).toBe(true);
  });

  it("accepts publishable (anon) keys", () => {
    expect(looksLikeServiceRoleKey("sb_publishable_abc123")).toBe(false);
    expect(looksLikeServiceRoleKey(jwt({ role: "anon" }))).toBe(false);
  });

  it("treats empty/undefined as not-service-role", () => {
    expect(looksLikeServiceRoleKey(undefined)).toBe(false);
    expect(looksLikeServiceRoleKey("")).toBe(false);
  });
});

describe("assertPublishableKey", () => {
  it("throws for a service_role key", () => {
    expect(() => assertPublishableKey("sb_secret_abc")).toThrow();
    expect(() => assertPublishableKey(jwt({ role: "service_role" }))).toThrow();
  });

  it("passes for a publishable key", () => {
    expect(() => assertPublishableKey("sb_publishable_abc")).not.toThrow();
  });
});

describe("configuration flags (unset in test env)", () => {
  it("reports bmk / worker / real-auth as not configured", () => {
    expect(isBmkConfigured()).toBe(false);
    expect(isWorkerConfigured()).toBe(false);
    expect(isRealAuthConfigured()).toBe(false);
  });
});
