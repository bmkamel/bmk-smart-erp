\set ON_ERROR_STOP on
DO $p0$
DECLARE
  entry record;
  endpoint regprocedure;
  relation_name text;
  privilege_name text;
  write_privileges text[] := ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'];
BEGIN
  FOR entry IN
    SELECT * FROM (VALUES
      ('public.bmk_provision_company(text,text,text,text,text,text,text,text,text,text)', false, false),
      ('public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb)', false, false),
      ('public.bmk_post_lease_period(uuid,uuid,uuid,uuid,uuid)', false, false),
      ('public.bmk_run_recurring(uuid,uuid,uuid,uuid)', false, false),
      ('public.bmk_run_allocation(uuid,uuid,uuid,uuid)', false, false),
      ('public.bmk_run_depreciation(uuid,uuid,uuid)', false, false),
      ('public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid)', false, false),
      ('public.bmk_signup_group(text,text,text,text,text,text,text,text,text,text,integer,text[])', true, false),
      ('public.bmk_request_lease_period(uuid,uuid,uuid,uuid,uuid)', true, false),
      ('public.bmk_action_lease_posting_request(uuid,uuid,uuid,text,text)', true, false),
      ('public.bmk_fx_revaluation_action(uuid,uuid,uuid,text,text)', true, false)
    ) AS expected(signature, authenticated_execute, anon_execute)
  LOOP
    endpoint := to_regprocedure(entry.signature);
    IF endpoint IS NULL THEN
      RAISE EXCEPTION 'Expected finance RPC missing after P0 migration: %', entry.signature;
    END IF;
    IF has_function_privilege('authenticated', endpoint, 'EXECUTE') IS DISTINCT FROM entry.authenticated_execute
       OR has_function_privilege('anon', endpoint, 'EXECUTE') IS DISTINCT FROM entry.anon_execute THEN
      RAISE EXCEPTION 'P0 API execute policy mismatch: %', entry.signature;
    END IF;
  END LOOP;
  FOREACH relation_name IN ARRAY ARRAY['public.journal_entries','public.journal_lines'] LOOP
    IF NOT has_table_privilege('authenticated', relation_name, 'SELECT')
       OR has_table_privilege('anon', relation_name, 'SELECT') THEN
      RAISE EXCEPTION 'Journal read policy mismatch: %', relation_name;
    END IF;
    FOREACH privilege_name IN ARRAY write_privileges LOOP
      IF has_table_privilege('authenticated', relation_name, privilege_name)
         OR has_table_privilege('anon', relation_name, privilege_name) THEN
        RAISE EXCEPTION 'Direct journal API privilege remains: %.%', relation_name, privilege_name;
      END IF;
    END LOOP;
    IF NOT has_table_privilege('service_role', relation_name, 'INSERT')
       OR NOT has_table_privilege('service_role', relation_name, 'UPDATE') THEN
      RAISE EXCEPTION 'Server-owned journal writer privileges must remain: %', relation_name;
    END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='bmk' AND c.relname='lease_posting_requests' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Lease posting request table must exist with RLS enabled';
  END IF;
  RAISE NOTICE 'PASS: P0 server ACLs hold after replay; governed signup and posting flows remain available';
END $p0$;

-- The historical public chart table must not remain a parallel client write path.
\ir legacy_account_table_acl_candidate.test.sql
\ir governed_posting.test.sql
\ir posting_policy.test.sql
