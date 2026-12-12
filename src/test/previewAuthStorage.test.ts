import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { brokeredPreviewStorage } from "@/integrations/supabase/previewAuthStorage";

const PREVIEW_PROJECT = "12345678-1234-1234-1234-123456789abc";
const EDITOR_ORIGIN = "https://lovable.dev";

describe("preview auth message boundary", () => {
  const originalParent = Object.getOwnPropertyDescriptor(window, "parent");
  let parentWindow: { postMessage: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    localStorage.clear();
    parentWindow = { postMessage: vi.fn() };
    Object.defineProperty(window, "parent", {
      configurable: true,
      value: parentWindow,
    });
    vi.stubGlobal("location", {
      hostname: `project--${PREVIEW_PROJECT}.lovableproject.com`,
      ancestorOrigins: [EDITOR_ORIGIN],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalParent) Object.defineProperty(window, "parent", originalParent);
  });

  it("ignores replies from an untrusted window or origin", async () => {
    const storage = brokeredPreviewStorage();
    expect(storage).toBeDefined();

    const result = Promise.resolve(storage!.getItem("supabase.auth.token"));
    const [request, targetOrigin] = parentWindow.postMessage.mock.calls[0] as [
      { requestId: string },
      string,
    ];
    expect(targetOrigin).toBe(EDITOR_ORIGIN);
    const data = {
      type: "lovable-preview-auth:result",
      requestId: request.requestId,
      ok: true,
      value: "trusted-session",
    };

    const dispatchReply = (source: object, origin: string) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data,
          origin,
          source: source as MessageEventSource,
        }),
      );
    };

    let settled = false;
    void result.then(() => {
      settled = true;
    });
    dispatchReply({}, EDITOR_ORIGIN);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);

    dispatchReply(parentWindow, "https://untrusted.example");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);

    dispatchReply(parentWindow, EDITOR_ORIGIN);
    await expect(result).resolves.toBe("trusted-session");
  });
});
