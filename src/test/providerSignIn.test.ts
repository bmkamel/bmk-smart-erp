import { describe, expect, it, vi } from "vitest";
import { completeProviderSignIn } from "@/lib/bmk/providerSignIn";

describe("OAuth provider sign-in", () => {
  it("passes the provider and current-origin redirect through to the auth client", async () => {
    const signIn = vi.fn().mockResolvedValue({ error: null });

    await expect(completeProviderSignIn("google", "https://nexus.example", signIn)).resolves.toBe(
      true,
    );
    expect(signIn).toHaveBeenCalledWith("google", {
      redirect_uri: "https://nexus.example",
    });
  });

  it("returns a handled failure when the provider returns an error", async () => {
    const signIn = vi.fn().mockResolvedValue({ error: new Error("provider unavailable") });

    await expect(
      completeProviderSignIn("microsoft", "https://nexus.example", signIn),
    ).resolves.toBe(false);
  });

  it("returns a handled failure when the auth request rejects or has no result", async () => {
    const rejected = vi.fn().mockRejectedValue(new Error("network unavailable"));
    const missing = vi.fn().mockResolvedValue(null);

    await expect(
      completeProviderSignIn("google", "https://nexus.example", rejected),
    ).resolves.toBe(false);
    await expect(
      completeProviderSignIn("microsoft", "https://nexus.example", missing),
    ).resolves.toBe(false);
  });
});
