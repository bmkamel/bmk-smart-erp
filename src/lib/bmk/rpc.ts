// Shared client for the public.bmk_* RPC contract. Authorization stays server-side:
// a 42501 / 401 / 403 response is surfaced as "denied" and never retried or bypassed.
import { RPC_SIGNATURES, type RpcName } from "./contract";

const projectUrl = import.meta.env["VITE_SUPABASE_URL"] as string | undefined;
const publicKey = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;

export class RpcError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
  }
  get denied() {
    return this.code === "42501" || this.status === 401 || this.status === 403;
  }
}

export type Scope = { tenant_id: string; company_id: string; branch_id: string };
export type RpcArgs = Record<string, unknown>;

/** Fills the t / c / b scope arguments the RPC declares; other arguments come from the caller. */
export function scopedArgs(name: RpcName, scope: Scope, extra: RpcArgs = {}): RpcArgs {
  const out: RpcArgs = {};
  for (const [arg] of RPC_SIGNATURES[name]) {
    if (arg === "t" || arg === "p_tenant_id") out[arg] = scope.tenant_id;
    else if (arg === "c") out[arg] = scope.company_id;
    else if (arg === "b") out[arg] = scope.branch_id;
    else out[arg] = extra[arg] ?? null;
  }
  return out;
}

export async function callRpc<T = unknown>(
  name: RpcName,
  args: RpcArgs,
  token: string,
  signal?: AbortSignal,
): Promise<T> {
  if (!projectUrl || !publicKey) throw new RpcError(0, null, "Configuration");
  const res = await fetch(new URL(`/rest/v1/rpc/${name}`, new URL(projectUrl).origin), {
    method: "POST",
    redirect: "error",
    signal: signal ?? null,
    headers: {
      apikey: publicKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  if (!res.ok) {
    let code: string | null = null;
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { code?: string; message?: string };
      code = body.code ?? null;
      if (body.message) message = body.message;
    } catch {
      /* non-JSON error body */
    }
    throw new RpcError(res.status, code, message);
  }
  return (res.status === 204 ? null : await res.json()) as T;
}

/** Converts a form string into the value an argument of the given Postgres type expects. */
export function coerceArg(type: string, raw: string): unknown {
  const v = raw.trim();
  if (v === "") return null;
  if (type === "numeric" || type === "integer" || type === "bigint")
    return type === "numeric" ? v : Number(v);
  if (type === "boolean") return v === "true";
  if (type === "jsonb") return JSON.parse(v) as unknown;
  if (type.endsWith("[]"))
    return v
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
  return v;
}
