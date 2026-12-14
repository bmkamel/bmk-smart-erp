-- Disposable PostgreSQL CI only. The candidate is rolled back after assertions.
\set ON_ERROR_STOP on
DO $fixture$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $fixture$;
BEGIN;
\ir candidates/legacy_autopost_sod.sql
DO $test$
DECLARE
  endpoint regprocedure;
  endpoint_name text;
  endpoints text[] := ARRAY[
    'public.bmk_run_recurring(uuid,uuid,uuid,uuid)',
    'public.bmk_run_allocation(uuid,uuid,uuid,uuid)',
    'public.bmk_run_depreciation(uuid,uuid,uuid)',
    'public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid)'
  ];
BEGIN
  FOREACH endpoint_name IN ARRAY endpoints LOOP
    endpoint := to_regprocedure(endpoint_name);
    IF endpoint IS NULL THEN
      RAISE EXCEPTION 'Expected legacy posting endpoint missing: %', endpoint_name;
    END IF;
    IF has_function_privilege('authenticated', endpoint, 'EXECUTE') OR
       has_function_privilege('anon', endpoint, 'EXECUTE') THEN
      RAISE EXCEPTION 'Legacy same-actor posting endpoint remains executable: %', endpoint_name;
    END IF;
  END LOOP;

  IF NOT has_function_privilege(
    'authenticated',
    'public.bmk_fx_revaluation_action(uuid,uuid,uuid,text,text)'::regprocedure,
    'EXECUTE'
  ) THEN
    RAISE EXCEPTION 'Governed maker/checker FX workflow must remain available';
  END IF;
  RAISE NOTICE 'PASS: direct same-actor wrappers are closed; governed FX lifecycle remains available';
END $test$;
ROLLBACK;
