import { afterEach, expect, test, vi } from "vitest";
import { callRpc } from "@/lib/bmk/rpc";
import { getSetupDraft, listSetupDrafts, saveSetupDraft } from "@/lib/bmk/setupDraftPersistence";
import type { SetupDraft } from "@/lib/bmk/setupDraft";

vi.mock("@/lib/bmk/rpc", () => ({ callRpc: vi.fn() }));

const payload: SetupDraft = {
  profile: "enterprise",
  structure: "group",
  industry: "services",
  size: "medium",
  entities: [
    {
      code: "ROOT",
      name: "Holding",
      parentCode: "",
      country: "AE",
      currency: "AED",
      accountingFramework: "ifrs",
      frameworkDetails: "",
    },
  ],
  accounting: "existing",
  migration: "none",
  modules: ["gl"],
};
const record = {
  id: "4e11b8d9-58a1-47db-b99e-7a465b919887",
  version: 1,
  payload,
  updated_at: "2026-12-16T12:00:00+00:00",
  expires_at: "2027-01-15T12:00:00+00:00",
};

afterEach(() => vi.clearAllMocks());

test("lists only validated saved draft records for the caller-provided tenant scope", async () => {
  vi.mocked(callRpc).mockResolvedValue([record]);
  await expect(listSetupDrafts("tenant-a", "token")).resolves.toEqual([record]);
  expect(callRpc).toHaveBeenCalledWith(
    "bmk_setup_draft_list",
    { t: "tenant-a" },
    "token",
    undefined,
  );
});

test("returns null for unavailable/expired drafts and validates a returned draft", async () => {
  vi.mocked(callRpc)
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(record);
  await expect(getSetupDraft("tenant-a", record.id, "token")).resolves.toBeNull();
  await expect(getSetupDraft("tenant-a", record.id, "token")).resolves.toEqual(record);
  expect(callRpc).toHaveBeenNthCalledWith(
    2,
    "bmk_setup_draft_get",
    { t: "tenant-a", p_id: record.id },
    "token",
    undefined,
  );
});

test("creates drafts without a version and updates with optimistic versioning", async () => {
  vi.mocked(callRpc).mockResolvedValueOnce(record).mockResolvedValueOnce({ ...record, version: 2 });
  await saveSetupDraft("tenant-a", "token", null, payload);
  await saveSetupDraft("tenant-a", "token", record, payload);
  expect(callRpc).toHaveBeenNthCalledWith(
    1,
    "bmk_setup_draft_save",
    { t: "tenant-a", p_id: null, p_expected_version: null, p_payload: payload },
    "token",
    undefined,
  );
  expect(callRpc).toHaveBeenNthCalledWith(
    2,
    "bmk_setup_draft_save",
    {
      t: "tenant-a",
      p_id: record.id,
      p_expected_version: record.version,
      p_payload: payload,
    },
    "token",
    undefined,
  );
});

test("rejects malformed drafts or server payloads without retrying another scope", async () => {
  await expect(
    saveSetupDraft("tenant-a", "token", null, { ...payload, modules: [] }),
  ).rejects.toThrow();
  expect(callRpc).not.toHaveBeenCalled();

  vi.mocked(callRpc).mockResolvedValue([{ ...record, payload: { ...payload, unexpected: true } }]);
  await expect(listSetupDrafts("tenant-a", "token")).rejects.toThrow();
  expect(callRpc).toHaveBeenCalledTimes(1);
});
