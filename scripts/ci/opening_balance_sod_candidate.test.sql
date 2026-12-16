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
  create_draft regprocedure :=
    'public.bmk_create_journal(uuid,uuid,uuid,uuid,date,text,uuid,jsonb)'::regprocedure;
  transition_draft regprocedure :=
    'public.bmk_transition_journal(uuid,uuid,uuid,uuid,text)'::regprocedure;
BEGIN
  IF has_function_privilege('authenticated', legacy, 'EXECUTE') OR
     has_function_privilege('anon', legacy, 'EXECUTE') THEN
    RAISE EXCEPTION 'Legacy same-actor opening-balance writer remains executable by API roles';
  END IF;
  IF NOT has_function_privilege('authenticated', create_draft, 'EXECUTE') OR
     NOT has_function_privilege('authenticated', transition_draft, 'EXECUTE') THEN
    RAISE EXCEPTION 'Authenticated users must retain the canonical journal draft and transition workflow';
  END IF;
  IF has_function_privilege('anon', create_draft, 'EXECUTE') OR
     has_function_privilege('anon', transition_draft, 'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous users must not access the canonical journal workflow';
  END IF;
  RAISE NOTICE 'PASS: legacy opening-balance writer is closed; authenticated canonical journal workflow remains available';
END $test$;
ROLLBACK;
