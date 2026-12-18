import { describe, expect, it } from "vitest";
import { applySecurityHeaders, CONTENT_SECURITY_POLICY } from "@/lib/security-headers";

const ENFORCED_CONTENT_SECURITY_POLICY =
  "object-src 'none'; base-uri 'self'; frame-ancestors 'self'";

describe("applySecurityHeaders", () => {
  it("sets hardening headers and both CSP policies on https", () => {
    const res = applySecurityHeaders(new Response("ok"), "https://bmknexus.com/");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=31536000");
    expect(res.headers.get("content-security-policy")).toBe(ENFORCED_CONTENT_SECURITY_POLICY);
    expect(res.headers.get("content-security-policy-report-only")).toBe(CONTENT_SECURITY_POLICY);
  });

  it("enforces the narrow CSP on plain http and preserves status/body", async () => {
    const res = applySecurityHeaders(new Response("nope", { status: 404 }), "http://localhost/");
    expect(res.status).toBe(404);
    expect(res.headers.get("strict-transport-security")).toBeNull();
    expect(res.headers.get("content-security-policy")).toBe(ENFORCED_CONTENT_SECURITY_POLICY);
    expect(res.headers.get("content-security-policy-report-only")).toBe(CONTENT_SECURITY_POLICY);
    expect(await res.text()).toBe("nope");
  });

  it("keeps broad source directives report-only while enforcing safe restrictions", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("object-src 'none'");
    expect(CONTENT_SECURITY_POLICY).toContain("base-uri 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-ancestors 'self'");
    expect(CONTENT_SECURITY_POLICY).not.toContain("'unsafe-eval'");
  });

  it("restricts workers, manifests, media and frames in the report-only policy", () => {
    expect(CONTENT_SECURITY_POLICY).toContain("worker-src 'self' blob:");
    expect(CONTENT_SECURITY_POLICY).toContain("manifest-src 'self'");
    expect(CONTENT_SECURITY_POLICY).toContain("media-src 'self' data: blob:");
    expect(CONTENT_SECURITY_POLICY).toContain("frame-src 'self'");
    expect(CONTENT_SECURITY_POLICY).not.toContain("worker-src *");
    expect(CONTENT_SECURITY_POLICY).not.toContain("frame-src *");
  });
});
