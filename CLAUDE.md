# CLAUDE.md — BMK Smart ERP working rules

Read `PROJECT_VISION.md` (permanent vision) and `PROJECT_STATE.md` (current state) at
the start of a session. Keep `PROJECT_STATE.md` updated after each batch.

## What this is
Enterprise, multi-tenant ERP. **Accounting is the backbone.** Build real, tested
features — not documentation.

## Data path
- ERP data lives in the **Lovable database** (`public` schema). Lovable Cloud = a
  Supabase Postgres (project `xazmhnpvaayybgfexxui`); the app uses the generated
  client `@/integrations/supabase/client`.
- Schema is authored as **Drizzle SQL migrations** in `drizzle/migrations/` (schema.ts
  is intentionally blank). Lovable applies them via `LOVABLE_DB_MIGRATION_URL` on
  sync/deploy. Do **not** use Lovable's AI agent (`send_message`) — it costs credits;
  ship via GitHub branches + PRs. Use Lovable tools for read/deploy only.
- The separate Supabase project `sikkyanfesooqbapvrrv` (schema `bmk`, paused) is **not**
  the data path; earlier wiring to it is superseded.

## Conventions
- English-first for all code/identifiers/schema; Arabic only for user-facing UI text
  (`name_en`/`name_ar`, RTL for Arabic, Latin codes in `<bdi dir="ltr">`).
- Money `numeric(18,2)`, quantities `numeric(18,4)`, currency `char(3)`. No floats for money.
- Every operational table: `company_id`, RLS via `public.user_company_ids()`, audit via
  `write_audit()`. Use `public.erp_secure_tables(text[])` for new company-scoped tables.
- Documents: draft-then-locked via `public.guard_doc_status()`. Posted journal entries
  are immutable (reverse only); no posting to closed periods; balanced only.
- Additive migrations only (no DROP/TRUNCATE). Validate the **full chain** on a local
  Postgres before opening a PR (`/home/claude/pgcheck/validate.sh` pattern).

## Autonomy
Proceed through tasks without asking for routine engineering approval. Ask only for
destructive/irreversible actions, unapproved cost, fundamental DB/hosting/vision
change, moving sensitive data out, or high-risk production deploys.

## Reporting
Terse per batch: **Completed / Verified / Current / Next / Blockers.**
