import { describe, expect, it, vi } from "vitest";
import { contactEmailConfig, sendContactEmail } from "./contact-email";

describe("contact email", () => {
  it("is disabled without RESEND_API_KEY and defaults to info@", () => {
    expect(contactEmailConfig({})).toMatchObject({ enabled: false, to: "info@bmknexus.com" });
  });
  it("sends directly via Resend with only RESEND_API_KEY", async () => {
    const fetchFn = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(JSON.stringify({ id: "re_1" }), { status: 200 }),
    );
    const res = await sendContactEmail(
      { name: "Test", email: "a@example.com", message: "Hello", locale: "en" },
      { RESEND_API_KEY: "re_test" },
      fetchFn as unknown as typeof fetch,
    );
    expect(res).toEqual({ ok: true, id: "re_1" });
    expect(fetchFn.mock.calls[0]![0]).toBe("https://api.resend.com/emails");
    const body = JSON.parse(fetchFn.mock.calls[0]![1].body as string);
    expect(body.to).toEqual(["info@bmknexus.com"]);
    expect(body.from).toContain("info@bmknexus.com");
    expect(body.reply_to).toBe("a@example.com");
  });
});
