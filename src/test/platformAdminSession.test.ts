import { describe, expect, it } from "vitest";
import { hasPlatformAdminSession } from "@/lib/bmk/platformAdminSession";

describe("platform administrator session isolation", () => {
  it("retains admin access only for the exact token authorized by the server", () => {
    expect(hasPlatformAdminSession("admin-token", "admin-token")).toBe(true);
    expect(hasPlatformAdminSession("regular-user-token", "admin-token")).toBe(false);
    expect(hasPlatformAdminSession("refreshed-admin-token", "admin-token")).toBe(false);
    expect(hasPlatformAdminSession(null, "admin-token")).toBe(false);
  });
});
