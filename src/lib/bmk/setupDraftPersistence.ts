import { z } from "zod";
import type { SetupDraft } from "./setupDraft";
import { callRpc } from "./rpc";

const setupDraftPayload = z
  .object({
    profile: z.enum(["express", "professional", "enterprise"]),
    structure: z.enum(["company", "branches", "group"]),
    industry: z.enum(["services", "trade", "manufacturing", "other"]),
    size: z.enum(["small", "medium", "large"]),
    entities: z
      .array(
        z
          .object({
            code: z.string(),
            name: z.string(),
            parentCode: z.string(),
            country: z.string(),
            currency: z.string(),
            accountingFramework: z.enum(["ifrs", "us_gaap", "local_gaap", "other"]),
            frameworkDetails: z.string(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
    accounting: z.enum(["existing", "new", "deferred"]),
    migration: z.enum(["none", "opening", "history"]),
    modules: z.array(z.string()).min(1).max(100),
  })
  .strict();

const setupDraftRecord = z
  .object({
    id: z.string().uuid(),
    version: z.number().int().positive(),
    payload: setupDraftPayload,
    updated_at: z.string().min(1),
    expires_at: z.string().min(1),
  })
  .strict();

export type SavedSetupDraft = z.infer<typeof setupDraftRecord>;

export async function listSetupDrafts(
  tenantId: string,
  token: string,
  signal?: AbortSignal,
): Promise<SavedSetupDraft[]> {
  const result = await callRpc<unknown>("bmk_setup_draft_list", { t: tenantId }, token, signal);
  return z.array(setupDraftRecord).max(10).parse(result);
}

export async function getSetupDraft(
  tenantId: string,
  draftId: string,
  token: string,
  signal?: AbortSignal,
): Promise<SavedSetupDraft | null> {
  const result = await callRpc<unknown>(
    "bmk_setup_draft_get",
    { t: tenantId, p_id: draftId },
    token,
    signal,
  );
  return result === null ? null : setupDraftRecord.parse(result);
}

export async function saveSetupDraft(
  tenantId: string,
  token: string,
  current: Pick<SavedSetupDraft, "id" | "version"> | null,
  payload: SetupDraft,
  signal?: AbortSignal,
): Promise<SavedSetupDraft> {
  const validatedPayload = setupDraftPayload.parse(payload);
  const result = await callRpc<unknown>(
    "bmk_setup_draft_save",
    {
      t: tenantId,
      p_id: current?.id ?? null,
      p_expected_version: current?.version ?? null,
      p_payload: validatedPayload,
    },
    token,
    signal,
  );
  return setupDraftRecord.parse(result);
}
