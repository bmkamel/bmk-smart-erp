# Issue #270 — bank_statement_lines live ACL apply packet

Status: **owner-approved, prepared, not yet applied**. On 2026-12-17 the owner approved closing #270 and specified: cross-company access only for a user explicitly scoped to more than one company within the same group (intercompany); otherwise forbidden. No Lovable credits are authorized without explicit further approval; no manual SQL/direct DDL.

Pre-apply live snapshot (2026-12-17T18:29:50Z, read-only): `bank_statement_lines` rows=0, public companies/groups/scopes=0, RLS enabled, four scoped policies via `user_company_ids()` (which also grants blanket system_admin access), anon+authenticated hold all table privileges, migration registry=67 rows (tail id 67, created_at 1797500891717). This snapshot is the logical backup for this ACL-only change (no rows to restore); rollback is a reviewed managed migration restoring prior grants/policies.

## Reviewed candidate
Migration `0066_bank_statement_lines_isolation` (mirrored in `scripts/ci/candidates/legacy_bank_statement_lines_acl.sql`) revokes all direct privileges from `PUBLIC`, `anon`, and `authenticated`, grants `SELECT` only to `authenticated`, drops write policies, and replaces read RLS with explicit-scope access: same-group multi-company scopes may read their scoped companies (intercompany), cross-group scopes fail closed, and unscoped system_admin gets no blanket access. Service-role access is preserved for governed server writes.

Regression proof: `scripts/ci/legacy_bank_statement_lines_acl_candidate.test.sql`, run by `.github/workflows/legacy-bank-statement-acl.yml`. It proves authenticated INSERT/UPDATE/DELETE denial, single-company own read, same-group multi-company positive read, cross-group-scope negative (fail closed), unscoped system_admin negative, anon denial, RLS retention, and service-role retention.

## Managed apply sequence (owner approval required)
1. Record owner approval on issue #270 for this exact candidate and the Lovable managed path, including whether any credit-consuming step is authorized.
2. Take/confirm a restorable backup or managed snapshot and record its identifier/time.
3. Read the live migration registry and current grants/RLS read-only; stop if they differ from the packet assumptions or if 0062–0065 state has changed.
4. Apply the candidate once through the Lovable managed migration path as a reviewed additive ACL migration. Do not use SQL Editor/manual DDL. On error, stop, preserve the exact error, and do not retry blindly.
5. Verify read-only: registry entry, `authenticated` has SELECT only, `anon` has none, write privileges are absent, RLS is enabled, and service-role retains required access.
6. Run a two-company live-safe verification with synthetic/test scope only: company A cannot insert/update/delete or read company B statement lines; company A can still read its own scoped lines through the governed path.
7. Record evidence and close #270 only after steps 5–6 pass. Until then state the exposure as live/open.

## Rollback
Rollback is a new reviewed managed migration restoring only the minimum prior grant proven necessary, with owner approval; never restore broad authenticated write access as a convenience. Preferred forward fix is a governed server RPC for reconciliation writes.
