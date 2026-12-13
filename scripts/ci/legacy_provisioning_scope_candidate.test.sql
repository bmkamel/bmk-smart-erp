-- Disposable CI database only; the ACL candidate is rolled back after assertions.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/legacy_provisioning_scope.sql
DO $test$
DECLARE
  legacy regprocedure := 'public.bmk_provision_company(text,text,text,text,text,text,text,text,text,text)'::regprocedure;
  signup regprocedure := 'public.bmk_signup_group(text,text,text,text,text,text,text,text,text,text,integer,text[])'::regprocedure;
BEGIN
  IF has_function_privilege('authenticated', legacy, 'EXECUTE') OR
     has_function_privilege('anon', legacy, 'EXECUTE') THEN
    RAISE EXCEPTION 'Legacy provisioning remains executable by API roles';
  END IF;
  IF NOT has_function_privilege('authenticated', signup, 'EXECUTE') THEN
    RAISE EXCEPTION 'Governed signup RPC must remain available to authenticated users';
  END IF;
  RAISE NOTICE 'PASS: legacy arbitrary provisioning revoked; governed signup remains executable';
END $test$;
ROLLBACK;
