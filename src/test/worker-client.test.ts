import { describe, expect, it } from "vitest";
import {
  bootstrapSession,
  joinUrl,
  postRpc,
  WorkerConfigError,
  WorkerWriteNotEnabledError,
} from "@/lib/api/worker-client";
import { activeSessionKind, isDemoMode } from "@/lib/session/provider-select";

describe("joinUrl", () => {
  it("joins with exactly one slash", () => {
    expect(joinUrl("https://api.example.com", "/api/session")).toBe(
      "https://api.example.com/api/session",
    );
    expect(joinUrl("https://api.example.com/", "api/session")).toBe(
      "https://api.example.com/api/session",
    );
    expect(joinUrl("https://api.example.com//", "//api/session")).toBe(
      "https://api.example.com/api/session",
    );
  });
});

describe("phase-1 write guard", () => {
  it("postRpc rejects with WorkerWriteNotEnabledError", async () => {
    await expect(postRpc("journal.post")).rejects.toBeInstanceOf(WorkerWriteNotEnabledError);
  });
});

describe("bootstrapSession without worker config", () => {
  it("throws WorkerConfigError when VITE_WORKER_API_URL is unset", async () => {
    await expect(bootstrapSession("token")).rejects.toBeInstanceOf(WorkerConfigError);
  });
});

describe("provider selection (env unset → demo)", () => {
  it("defaults to the demo provider", () => {
    expect(activeSessionKind()).toBe("demo");
    expect(isDemoMode()).toBe(true);
  });
});
