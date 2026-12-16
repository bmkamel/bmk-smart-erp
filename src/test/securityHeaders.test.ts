import { describe, expect, it } from "vitest";
import { applySecurityHeaders, CONTENT_SECURITY_POLICY } from "@/lib/security-headers";

describe("applySecurityHeaders", () => {
  it("sets hardening headers and report-only CSP on https", () => {
    const res = applySecurityHeaders(new Response("ok"), "https://bmknexus.com/");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(res.headers.get("content-security-policy-report-only")).toBe(CONTENT_SECURITY_POLICY);
    expect(res.headers.get("content-security-policy")).toBeNull();
  });

  it("omits HSTS on plain http and preserves status/body", async () => {
    const res = applySecurityHeaders(new Response("nope", { status: 404 }), "http://localhost/");
    expect(res.status).toBe(404);
    expect(res.headers.get("strict-transport-security")).toBeNull();
    expect(await res.text()).toBe("nope");
  });

  it("CSP blocks objects and framing by other origins", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'self'");
    expect(CONTENT_SECURITY_POLICY).not.toContain("'unsafe-eval'");
  });
});
