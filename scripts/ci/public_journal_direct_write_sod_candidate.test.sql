-- Disposable PostgreSQL CI only. The candidate is rolled back after assertions.
\set ON_ERROR_STOP on
DO $fixture$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $fixture$;

BEGIN;
\ir candidates/public_journal_direct_write_sod.sql

DO $test$
DECLARE
  relation_name text;
  privilege_name text;
  write_privileges text[] := ARRAY[
    'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'
  ];
BEGIN
  FOREACH relation_name IN ARRAY ARRAY[
    'public.journal_entries', 'public.journal_lines'
  ] LOOP
    IF to_regclass(relation_name) IS NULL THEN
      RAISE EXCEPTION 'Expected legacy journal relation missing: %', relation_name;
    END IF;
    IF NOT has_table_privilege('authenticated', relation_name, 'SELECT') THEN
      RAISE EXCEPTION 'Authenticated journal reads must remain available: %', relation_name;
    END IF;
    FOREACH privilege_name IN ARRAY write_privileges LOOP
      IF has_table_privilege('authenticated', relation_name, privilege_name)
        OR has_table_privilege('anon', relation_name, privilege_name) THEN
        RAISE EXCEPTION 'Direct API write privilege remains: %.%', relation_name, privilege_name;
      END IF;
    END LOOP;
    IF NOT has_table_privilege('service_role', relation_name, 'INSERT')
      OR NOT has_table_privilege('service_role', relation_name, 'UPDATE') THEN
      RAISE EXCEPTION 'Server-owned journal RPC execution must retain writer privileges: %', relation_name;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: public journal reads remain; API-role writes are closed; service_role is preserved';
END $test$;
ROLLBACK;
