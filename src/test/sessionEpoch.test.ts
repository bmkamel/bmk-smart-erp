import { describe, expect, it } from "vitest";
import { beginSessionEpoch, isSessionEpochCurrent } from "@/lib/bmk/sessionEpoch";

describe("session epoch guards", () => {
  it("rejects an in-flight workspace response after sign-out invalidates it", () => {
    const epoch = { current: 0 };
    const pendingSignIn = beginSessionEpoch(epoch);

    beginSessionEpoch(epoch); // local or remote sign-out

    expect(isSessionEpochCurrent(epoch, pendingSignIn)).toBe(false);
  });

  it("rejects an old session result when a newer authentication event arrives", () => {
    const epoch = { current: 0 };
    const oldSession = beginSessionEpoch(epoch);
    const refreshedSession = beginSessionEpoch(epoch);

    expect(isSessionEpochCurrent(epoch, oldSession)).toBe(false);
    expect(isSessionEpochCurrent(epoch, refreshedSession)).toBe(true);
  });
});
