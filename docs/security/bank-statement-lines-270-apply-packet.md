# Issue #270 — bank_statement_lines live ACL apply packet

Status: **prepared, not applied**. The live cross-company write exposure remains open until the owner explicitly approves the Lovable managed apply and post-apply verification passes. No Lovable credits, manual SQL, or direct DDL are authorized by this packet.

## Reviewed candidate
`scripts/ci/candidates/legacy_bank_statement_lines_acl.sql` revokes all direct privileges on `public.bank_statement_lines` from `PUBLIC`, `anon`, and `authenticated`, then grants `SELECT` only to `authenticated`. Existing company-scope RLS remains the read boundary; service-role access is preserved for governed server reconciliation.

Regression proof: `scripts/ci/legacy_bank_statement_lines_acl_candidate.test.sql`, run by `.github/workflows/legacy-bank-statement-acl.yml`. It reproduces the cross-company reference on the historical ACL, applies the candidate only in a disposable transaction, then proves authenticated INSERT/UPDATE/DELETE denial, company-scoped reads, anon denial, RLS retention, and service-role retention.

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
