import { describe, expect, it } from "vitest";
import { RpcError, resolveRpcConfiguration } from "@/lib/bmk/rpc";

describe("RPC transport configuration", () => {
  const publishableKey = "sb_publishable_test";

  it("uses the HTTPS project origin and discards URL paths", () => {
    expect(
      resolveRpcConfiguration("https://project.supabase.co/rest/v1?ignored=1", publishableKey),
    ).toEqual({
      origin: "https://project.supabase.co",
      publishableKey,
    });
  });

  it.each(["http://project.supabase.co", "ftp://project.supabase.co", "not-a-url"])(
    "rejects non-HTTPS or malformed project URL %s",
    (projectUrl) => {
      expect(() => resolveRpcConfiguration(projectUrl, publishableKey)).toThrow(RpcError);
    },
  );

  it("rejects project URLs containing embedded credentials", () => {
    expect(() =>
      resolveRpcConfiguration("https://user:password@project.supabase.co", publishableKey),
    ).toThrow(RpcError);
  });

  const invalidKeys = [
    undefined,
    "",
    "sb_secret_test",
    "eyJhbGciOiJub25lIn0.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig",
  ];

  it.each(invalidKeys)("rejects missing or non-publishable browser keys", (key) => {
    expect(() => resolveRpcConfiguration("https://project.supabase.co", key)).toThrow(RpcError);
  });
});
