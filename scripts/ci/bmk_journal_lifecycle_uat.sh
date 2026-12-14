#!/usr/bin/env bash
# Run the checked-in public journal lifecycle on a separate disposable database.
# This complements the bmk-schema migration replay; it never touches a managed DB.
set -euo pipefail

database="bmk_journal_lifecycle_ci"
dropdb --if-exists "$database"
createdb "$database"
cleanup() { dropdb --if-exists "$database"; }
trap cleanup EXIT

psql -d "$database" -v ON_ERROR_STOP=1 <<'SQL'
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE service_role NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
SQL

for migration in supabase/migrations/*.sql; do
  psql -d "$database" -v ON_ERROR_STOP=1 -f "$migration"
done

psql -d "$database" -v ON_ERROR_STOP=1 -f supabase/tests/bmk_reversal_and_posting_guards.sql
