-- Disposable PostgreSQL CI only. The candidate is rolled back after assertions.
\set ON_ERROR_STOP on
DO $fixture$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $fixture$;
BEGIN;
\ir candidates/opening_balance_sod.sql
DO $test$
DECLARE
  legacy regprocedure :=
    'public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb)'::regprocedure;
BEGIN
  IF has_function_privilege('authenticated', legacy, 'EXECUTE') OR
     has_function_privilege('anon', legacy, 'EXECUTE') THEN
    RAISE EXCEPTION 'Legacy same-actor opening-balance writer remains executable by API roles';
  END IF;
  RAISE NOTICE 'PASS: legacy opening-balance writer is closed to API roles';
END $test$;
ROLLBACK;
