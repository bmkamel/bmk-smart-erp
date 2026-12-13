import { describe, expect, it, vi } from "vitest";
import {
  beginSessionEpoch,
  commitSessionEpochResult,
  isSessionEpochCurrent,
} from "@/lib/bmk/sessionEpoch";

describe("session epoch guards", () => {
  it("does not commit an in-flight workspace response after sign-out", async () => {
    const epoch = { current: 0 };
    const attempt = beginSessionEpoch(epoch);
    let resolveWorkspace!: (value: string) => void;
    const workspaceRequest = new Promise<string>((resolve) => {
      resolveWorkspace = resolve;
    });
    const commit = vi.fn();
    const pending = commitSessionEpochResult(epoch, attempt, () => workspaceRequest, commit);

    beginSessionEpoch(epoch); // local or remote sign-out
    resolveWorkspace("stale company scope");

    await expect(pending).resolves.toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });

  it("rejects an old session result when a newer authentication event arrives", () => {
    const epoch = { current: 0 };
    const oldSession = beginSessionEpoch(epoch);
    const refreshedSession = beginSessionEpoch(epoch);

    expect(isSessionEpochCurrent(epoch, oldSession)).toBe(false);
    expect(isSessionEpochCurrent(epoch, refreshedSession)).toBe(true);
  });

  it("commits the latest verified workspace result", async () => {
    const epoch = { current: 0 };
    const attempt = beginSessionEpoch(epoch);
    const commit = vi.fn();

    await expect(
      commitSessionEpochResult(epoch, attempt, async () => "current workspace", commit),
    ).resolves.toBe(true);
    expect(commit).toHaveBeenCalledWith("current workspace");
  });
});
