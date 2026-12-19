-- 0081 server-side admin MFA (AAL2) regression. Rollback-only.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  admin_auth uuid := gen_random_uuid();
  plain_auth uuid := gen_random_uuid();
  denied boolean;
  st jsonb;
BEGIN
  INSERT INTO auth.users(id,email) VALUES
    (admin_auth,'mfa-admin@example.invalid'),(plain_auth,'mfa-plain@example.invalid');
  INSERT INTO bmk.platform_admins(id,auth_user_id,display_name,active)
    VALUES (gen_random_uuid(),admin_auth,'MFA Admin',true);

  -- Ships disabled: admin RPC gate is a no-op without AAL2.
  PERFORM set_config('test.uid', admin_auth::text, true);
  PERFORM set_config('request.jwt.claims', '{"aal":"aal1"}', true);
  PERFORM bmk.require_admin_aal2();
  st := public.bmk_admin_mfa_status();
  IF (st->>'enforced')::boolean OR NOT (st->>'caller_is_admin')::boolean
     OR st->>'aal' <> 'aal1' THEN
    RAISE EXCEPTION 'status wrong while disabled: %', st; END IF;

  -- Enabling from an AAL1 session is refused even for a platform admin.
  denied := false;
  BEGIN PERFORM public.bmk_set_admin_mfa_enforced(true);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'AAL1 session enabled enforcement'; END IF;

  -- AAL2 platform admin can enable.
  PERFORM set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  IF NOT public.bmk_set_admin_mfa_enforced(true) THEN
    RAISE EXCEPTION 'enable did not return true'; END IF;

  -- Enforced: admin at AAL1 and admin with missing claims are rejected.
  PERFORM set_config('request.jwt.claims', '{"aal":"aal1"}', true);
  denied := false;
  BEGIN PERFORM bmk.require_admin_aal2();
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'admin AAL1 not rejected while enforced'; END IF;

  PERFORM set_config('request.jwt.claims', '', true);
  denied := false;
  BEGIN PERFORM public.bmk_add_platform_admin(gen_random_uuid(),'Nope');
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'admin without claims not rejected'; END IF;

  -- Enforced: an AAL1 platform-admin session cannot switch the gate off.
  PERFORM set_config('request.jwt.claims', '{"aal":"aal1"}', true);
  denied := false;
  BEGIN PERFORM public.bmk_set_admin_mfa_enforced(false);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'AAL1 session disabled enforcement'; END IF;

  -- Enforced: non-admin caller passes the MFA gate (other checks still apply).
  PERFORM set_config('test.uid', plain_auth::text, true);
  PERFORM set_config('request.jwt.claims', '{"aal":"aal1"}', true);
  PERFORM bmk.require_admin_aal2();

  -- Enforced: admin at AAL2 passes and can disable again.
  PERFORM set_config('test.uid', admin_auth::text, true);
  PERFORM set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  PERFORM bmk.require_admin_aal2();
  IF public.bmk_set_admin_mfa_enforced(false) THEN
    RAISE EXCEPTION 'disable did not return false'; END IF;

  -- Internal helpers are not client-executable; settings table is sealed.
  IF has_function_privilege('authenticated','bmk.require_admin_aal2()','EXECUTE')
     OR has_function_privilege('authenticated','bmk.jwt_aal()','EXECUTE')
     OR has_table_privilege('authenticated','bmk.security_settings','SELECT') THEN
    RAISE EXCEPTION 'MFA internals exposed to authenticated'; END IF;
END $test$;
ROLLBACK;
