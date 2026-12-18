-- Rollback-only regression for 0077 durable calculation persistence.
-- Proves catalog/ACL shape and fail-closed RPC guards without live data:
-- direct table access is closed for anon/authenticated, the four RPCs are
-- authenticated-only, unknown suites and malformed envelopes are refused
-- before any write, and the suite->module map matches the client areas.
BEGIN;
DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'bmk_calculation_runs_workspace(uuid,uuid,uuid,text)',
    'bmk_get_calculation_run(uuid,uuid,uuid,uuid)',
    'bmk_save_calculation_run(uuid,uuid,uuid,uuid,text,text,text,text,jsonb,jsonb,text,text,integer)',
    'bmk_transition_calculation_run(uuid,uuid,uuid,uuid,text,integer)'
  ] LOOP
    IF has_function_privilege('anon', 'public.' || fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon can execute %', fn;
    END IF;
    IF NOT has_function_privilege('authenticated', 'public.' || fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated cannot execute %', fn;
    END IF;
  END LOOP;

  IF has_table_privilege('authenticated', 'bmk.calculation_runs', 'SELECT')
     OR has_table_privilege('authenticated', 'bmk.calculation_runs', 'INSERT')
     OR has_table_privilege('anon', 'bmk.calculation_runs', 'SELECT')
     OR has_table_privilege('authenticated', 'bmk.calculation_run_events', 'SELECT') THEN
    RAISE EXCEPTION 'direct calculation persistence table access remains open';
  END IF;

  IF NOT (SELECT relrowsecurity FROM pg_class
          WHERE oid = 'bmk.calculation_runs'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class
             WHERE oid = 'bmk.calculation_run_events'::regclass) THEN
    RAISE EXCEPTION 'row level security is not enabled on persistence tables';
  END IF;

  IF bmk.calculation_suite_module('income-tax') <> 'tax'
     OR bmk.calculation_suite_module('payroll') <> 'hr_payroll'
     OR bmk.calculation_suite_module('inventory-costing') <> 'inventory'
     OR bmk.calculation_suite_module('billing') <> 'gl'
     OR bmk.calculation_suite_module('unknown') IS NOT NULL THEN
    RAISE EXCEPTION 'suite module map drifted';
  END IF;
END $$;

DO $$
DECLARE
  v_t uuid := gen_random_uuid();
  v_c uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
BEGIN
  BEGIN
    PERFORM public.bmk_calculation_runs_workspace(v_t, v_c, v_b, 'unknown');
    RAISE EXCEPTION 'unknown suite was accepted';
  EXCEPTION WHEN sqlstate '22023' THEN NULL;
  END;
  BEGIN
    PERFORM public.bmk_save_calculation_run(
      v_t, v_c, v_b, NULL, 'payroll', 'x', '', 'AED',
      '[]'::jsonb, '{}'::jsonb, repeat('a', 64), 'idem-key-1', NULL);
    RAISE EXCEPTION 'array payload was accepted';
  EXCEPTION WHEN sqlstate '22023' THEN NULL;
  END;
  BEGIN
    PERFORM public.bmk_save_calculation_run(
      v_t, v_c, v_b, NULL, 'payroll', 'x', '', 'AED',
      '{}'::jsonb, '{}'::jsonb, 'not-a-hash', 'idem-key-1', NULL);
    RAISE EXCEPTION 'malformed hash was accepted';
  EXCEPTION WHEN sqlstate '22023' THEN NULL;
  END;
  BEGIN
    PERFORM public.bmk_transition_calculation_run(v_t, v_c, v_b, gen_random_uuid(), 'post', 1);
    RAISE EXCEPTION 'posting through persistence transition was accepted';
  EXCEPTION WHEN sqlstate '22023' THEN NULL;
  END;
END $$;
ROLLBACK;
