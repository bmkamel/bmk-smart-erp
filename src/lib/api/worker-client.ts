// Client for the Cloudflare Worker API — the public API boundary for the BMK ERP.
//
// Phase 1 uses it only to bootstrap the session/scope after Supabase Auth sign-in
// (`GET /api/session`). All ERP WRITES are out of scope for Phase 1 and must go
// exclusively through Worker RPC later; the write helpers here fail fast so no
// direct-write path can slip in.
import { WORKER_API_URL, isWorkerConfigured } from "@/lib/config/env";

/** Scope the Worker grants the signed-in user, in UI-ready (camelCase) shape. */
export interface WorkerScopeAssignment {
  companyId: string;
  branchIds: string[];
}

/** Response contract for `GET /api/session` (session + scope + permissions). */
export interface SessionBootstrap {
  userId: string;
  tenantId: string;
  displayName: { en: string; ar: string };
  role?: string;
  assignments: WorkerScopeAssignment[];
  permissions: string[];
  expiresAt?: number;
}

export class WorkerConfigError extends Error {}
export class WorkerRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "WorkerRequestError";
  }
}
/** Thrown if any write RPC is attempted in Phase 1 (read-only). */
export class WorkerWriteNotEnabledError extends Error {
  constructor(operation: string) {
    super(`[worker] Write operation "${operation}" is disabled in Phase 1 (read-only).`);
    this.name = "WorkerWriteNotEnabledError";
  }
}

/** Joins a base URL and a path with exactly one slash between them. Pure/testable. */
export function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

function requireBase(): string {
  if (!isWorkerConfigured() || !WORKER_API_URL) {
    throw new WorkerConfigError(
      "[worker] Not configured. Set VITE_WORKER_API_URL to the Cloudflare Worker base URL (Lovable secret).",
    );
  }
  return WORKER_API_URL;
}

async function workerFetch<T>(
  path: string,
  opts: { method?: string; accessToken: string; body?: unknown },
): Promise<T> {
  const url = joinUrl(requireBase(), path);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${opts.accessToken}`,
    Accept: "application/json",
  };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";

  const init: RequestInit = {
    method: opts.method ?? "GET",
    headers,
    credentials: "omit",
  };
  if (opts.body !== undefined) init.body = JSON.stringify(opts.body);

  const res = await fetch(url, init);

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new WorkerRequestError(
      `[worker] ${opts.method ?? "GET"} ${path} failed (${res.status})${text ? `: ${text.slice(0, 200)}` : ""}`,
      res.status,
    );
  }
  return (await res.json()) as T;
}

/**
 * Bootstraps the session after Supabase Auth sign-in: the Worker validates the JWT,
 * ensures the app user, and returns the tenant/scope/permissions for this user.
 */
export async function bootstrapSession(accessToken: string): Promise<SessionBootstrap> {
  return workerFetch<SessionBootstrap>("/api/session", { method: "GET", accessToken });
}

/**
 * Placeholder for later write RPCs. Intentionally throws in Phase 1 so no write
 * path is wired before the Worker's reviewed, atomic posting RPCs exist.
 */
export async function postRpc(operation: string): Promise<never> {
  throw new WorkerWriteNotEnabledError(operation);
}
