-- Disposable candidate test now reuses the reviewed migration source.
-- The migration is additive and idempotent; never execute this include against
-- the Lovable Cloud database outside the owner-approved migration workflow.
\ir ../../../drizzle/migrations/0064_bmk_setup_drafts.sql
