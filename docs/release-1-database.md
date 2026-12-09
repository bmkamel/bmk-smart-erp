# Release 1 database

BMK Smart ERP uses the PostgreSQL and Auth backend managed by Lovable Cloud for the BMK Smart ERP project. Its project ID is `39ea86b7-4dbf-430d-a36d-917b09637853`. SQL migrations are maintained in this repository. No separate Supabase project is required for this deployment.

The connected Lovable database has 24 tables in `bmk` and exposes workspace, journal, reversal, general-ledger, and trial-balance operations through authenticated RPCs. The underlying tables remain inaccessible to browser roles.

Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` together using the API origin and publishable browser key of this same Lovable Cloud backend. A service-role or secret key must never be included in a browser build. The root workspace requires both variables. It displays a configuration message when the managed backend is not configured. After setting the variables, verify sign-in and assigned workspace access with an authorized test account.

The current database schema was applied directly to Lovable before the SQL files were merged. Reconcile the migration history for this backend before enabling any automatic migration runner. Do not replay already applied DDL. Use a separate empty test database to verify a fresh migration run.

The Lovable-created Drizzle migrations under `drizzle/` describe a parallel public-schema model. They are preserved for audit. The Release 1 application reads and writes only through the reviewed `bmk` RPC contract. Do not use both models as ledgers for the same tenant.
