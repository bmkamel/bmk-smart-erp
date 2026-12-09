// Pure permission checks over a session's granted permission codes. Client-side
// checks gate UI affordances only; real enforcement is server-side (RLS + Worker).
// Permission codes follow the bmk catalog, e.g. "accounting.journals.read".

export interface PermissionBearer {
  permissions: string[];
}

export function hasPermission(bearer: PermissionBearer, code: string): boolean {
  return bearer.permissions.includes(code);
}

export function hasAnyPermission(bearer: PermissionBearer, codes: string[]): boolean {
  return codes.some((c) => bearer.permissions.includes(c));
}

export function hasAllPermissions(bearer: PermissionBearer, codes: string[]): boolean {
  return codes.every((c) => bearer.permissions.includes(c));
}

/** Throws a stable error when a required permission is missing. */
export function requirePermission(bearer: PermissionBearer, code: string): void {
  if (!hasPermission(bearer, code)) {
    throw new Error(`[permissions] Missing required permission: ${code}`);
  }
}
