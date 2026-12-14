import { describe, expect, it, vi } from "vitest";
import { RpcError, callRpc, resolveRpcConfiguration } from "@/lib/bmk/rpc";
import {
  LEGACY_AUTOMATIC_POSTING_RPCS,
  LEGACY_UNSAFE_PROVISIONING_RPCS,
} from "@/lib/bmk/legacyPostingPolicy";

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

  it.each([...LEGACY_AUTOMATIC_POSTING_RPCS, ...LEGACY_UNSAFE_PROVISIONING_RPCS])(
    "blocks legacy privileged RPC %s before network transmission",
    async (rpcName) => {
      const fetch = vi.fn();
      vi.stubGlobal("fetch", fetch);
      try {
        const error = await callRpc(rpcName, {}, "token").then(
          () => undefined,
          (cause: unknown) => cause,
        );
        expect(error).toBeInstanceOf(RpcError);
        expect(error).toMatchObject({ status: 403, code: "42501" });
        expect((error as RpcError).denied).toBe(true);
        expect(fetch).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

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
