-- Disposable PostgreSQL only. Verify candidate compatibility without exercising any endpoint.
-- Core journal lifecycle remains covered by its separate behavioral regression.
\set ON_ERROR_STOP on
DO $fixture$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $fixture$;

-- Assert the production migration chain's real ACLs before candidate overrides.
\ir p0_finance_security_migration.test.sql

BEGIN;
\ir candidates/legacy_provisioning_scope.sql
\ir candidates/trial_signup_policy.sql
\ir candidates/lease_posting_sod.sql
\ir candidates/opening_balance_sod.sql
\ir candidates/legacy_autopost_sod.sql
\ir candidates/public_journal_direct_write_sod.sql

DO $gate$
DECLARE
  entry record;
  endpoint regprocedure;
BEGIN
  FOR entry IN
    SELECT * FROM (VALUES
      ('public.bmk_provision_company(text,text,text,text,text,text,text,text,text,text)', false),
      ('public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb)', false),
      ('public.bmk_post_lease_period(uuid,uuid,uuid,uuid,uuid)', false),
      ('public.bmk_run_recurring(uuid,uuid,uuid,uuid)', false),
      ('public.bmk_run_allocation(uuid,uuid,uuid,uuid)', false),
      ('public.bmk_run_depreciation(uuid,uuid,uuid)', false),
      ('public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid)', false),
      ('public.bmk_signup_group(text,text,text,text,text,text,text,text,text,text,integer,text[])', true),
      ('public.bmk_fx_revaluation_action(uuid,uuid,uuid,text,text)', true),
      ('public.bmk_request_lease_period(uuid,uuid,uuid,uuid,uuid)', true),
      ('public.bmk_action_lease_posting_request(uuid,uuid,uuid,text,text)', true)
    ) AS policy(signature, authenticated_execute)
  LOOP
    endpoint := to_regprocedure(entry.signature);
    IF endpoint IS NULL THEN
      RAISE EXCEPTION 'Expected review endpoint signature missing: %', entry.signature;
    END IF;
    IF has_function_privilege('anon', endpoint, 'EXECUTE') OR
       has_function_privilege('authenticated', endpoint, 'EXECUTE') IS DISTINCT FROM entry.authenticated_execute THEN
      RAISE EXCEPTION 'Composed P0 candidate privileges differ from policy: %', entry.signature;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: combined candidates close legacy writers and preserve governed entry points';
END $gate$;
ROLLBACK;
