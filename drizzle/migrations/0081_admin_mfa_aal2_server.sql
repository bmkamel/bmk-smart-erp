-- 0081 — Server-side admin MFA (AAL2) enforcement point (code only).
-- Client gating (VITE_BMK_ADMIN_MFA_ENFORCED) is presentation only; this
-- migration adds the server check on the JWT `aal` claim for admin RPCs.
-- Enforcement ships DISABLED (bmk.security_settings.admin_mfa_enforced=false)
-- and must stay disabled until every platform/group/company admin has a
-- verified TOTP factor, otherwise admins would be locked out. Enabling it
-- requires a platform admin already at AAL2, so it cannot be switched on
-- from a session that has not itself completed MFA. No live application is
-- performed by merging this file; 0079/0080/0081 remain code only pending
-- explicit owner approval naming them.

CREATE TABLE IF NOT EXISTS bmk.security_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  admin_mfa_enforced boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO bmk.security_settings(id) VALUES (true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE bmk.security_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bmk.security_settings FROM PUBLIC, anon, authenticated;

-- Authenticator assurance level from the PostgREST JWT claims. Returns NULL
-- when claims are absent/malformed; callers must fail closed for admins.
CREATE OR REPLACE FUNCTION bmk.jwt_aal()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_claims text := current_setting('request.jwt.claims', true);
BEGIN
  IF v_claims IS NULL OR btrim(v_claims) = '' THEN RETURN NULL; END IF;
  RETURN (v_claims::jsonb) ->> 'aal';
EXCEPTION WHEN others THEN
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION bmk.jwt_aal() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION bmk.caller_is_admin(p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT p_uid IS NOT NULL AND (
    bmk.is_platform_admin(p_uid)
    OR EXISTS (
      SELECT 1 FROM bmk.role_assignments ra
      JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
      JOIN bmk.tenant_memberships m
        ON m.tenant_id = ra.tenant_id AND m.user_id = ra.user_id AND m.active
      WHERE ui.auth_user_id = p_uid
        AND ra.role_code IN ('group_admin','company_admin')
    )
  )
$fn$;
REVOKE ALL ON FUNCTION bmk.caller_is_admin(uuid) FROM PUBLIC, anon, authenticated;

-- Fail-closed gate: no-op while enforcement is disabled or for non-admins;
-- an admin below AAL2 (including missing/malformed claims) is rejected.
CREATE OR REPLACE FUNCTION bmk.require_admin_aal2()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT EXISTS (SELECT 1 FROM bmk.security_settings WHERE id AND admin_mfa_enforced) THEN
    RETURN;
  END IF;
  IF NOT bmk.caller_is_admin(v_uid) THEN RETURN; END IF;
  IF coalesce(bmk.jwt_aal(), '') <> 'aal2' THEN
    RAISE EXCEPTION 'Admin MFA (AAL2) required' USING errcode = '42501';
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION bmk.require_admin_aal2() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_admin_mfa_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'enforced', coalesce((SELECT admin_mfa_enforced FROM bmk.security_settings WHERE id), false),
    'caller_is_admin', bmk.caller_is_admin(v_uid),
    'aal', bmk.jwt_aal()
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_admin_mfa_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_admin_mfa_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_set_admin_mfa_enforced(p_enforced boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform access denied' USING errcode='42501';
  END IF;
  -- Any change while enforcement is on, and enabling it, requires AAL2:
  -- an AAL1 (password-only) session must not be able to switch the gate off.
  IF (p_enforced OR EXISTS (SELECT 1 FROM bmk.security_settings
        WHERE id AND admin_mfa_enforced))
     AND coalesce(bmk.jwt_aal(), '') <> 'aal2' THEN
    RAISE EXCEPTION 'Changing admin MFA enforcement requires an AAL2 session'
      USING errcode='42501';
  END IF;
  INSERT INTO bmk.security_settings(id, admin_mfa_enforced, updated_by, updated_at)
  VALUES (true, p_enforced, v_uid, now())
  ON CONFLICT (id) DO UPDATE
    SET admin_mfa_enforced = excluded.admin_mfa_enforced,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  RETURN p_enforced;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_admin_mfa_enforced(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_admin_mfa_enforced(boolean) TO authenticated;

-- Wire the gate into the two privilege-granting admin RPCs. Bodies are the
-- current definitions (0009 add_platform_admin; 0078 invite_admin) plus the
-- require_admin_aal2() call; no other behaviour changes.
CREATE OR REPLACE FUNCTION public.bmk_add_platform_admin(p_auth_user_id uuid, p_display_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  PERFORM bmk.require_admin_aal2();
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  INSERT INTO bmk.platform_admins(id,auth_user_id,display_name) VALUES (gen_random_uuid(),p_auth_user_id,p_display_name)
    ON CONFLICT (auth_user_id) DO UPDATE SET active=true, display_name=excluded.display_name RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_add_platform_admin(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_add_platform_admin(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_invite_admin(t uuid, p_email text, p_role text, p_company_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_uid uuid := auth.uid(); v_id uuid; v_email text := lower(btrim(coalesce(p_email,'')));
  v_platform boolean := bmk.is_platform_admin(v_uid);
  v_tenant_group_admin boolean;
BEGIN
  PERFORM bmk.require_admin_aal2();
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  IF p_role NOT IN ('company_admin','group_admin','ledger_reader','journal_maker','journal_checker','journal_poster') THEN
    RAISE EXCEPTION 'Invalid role' USING errcode='22023'; END IF;
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Invalid email' USING errcode='22023'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
    JOIN bmk.tenant_memberships m ON m.tenant_id=ra.tenant_id AND m.user_id=ra.user_id AND m.active
    WHERE ui.auth_user_id=v_uid AND ra.tenant_id=t AND ra.role_code='group_admin'
      AND ra.group_id IS NULL AND ra.company_id IS NULL AND ra.branch_id IS NULL
  ) INTO v_tenant_group_admin;

  IF p_role='group_admin' THEN
    IF p_company_id IS NOT NULL THEN
      RAISE EXCEPTION 'Group admin invite must not be company-scoped' USING errcode='22023'; END IF;
    IF NOT (v_platform OR v_tenant_group_admin) THEN
      RAISE EXCEPTION 'Group admin invite denied' USING errcode='42501'; END IF;
  ELSE
    IF p_company_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM bmk.companies WHERE id=p_company_id AND tenant_id=t) THEN
      RAISE EXCEPTION 'Company not in tenant' USING errcode='22023'; END IF;
    IF NOT (
      v_platform
      OR bmk.group_admin_can_company(v_uid,t,p_company_id)
      OR (p_role<>'company_admin' AND bmk.can_admin_company(v_uid,t,p_company_id))
    ) THEN RAISE EXCEPTION 'Invite denied for this company' USING errcode='42501'; END IF;
  END IF;

  INSERT INTO bmk.admin_invites(tenant_id,id,email,role_code,company_id,created_by,expires_at)
  VALUES (t,gen_random_uuid(),v_email,p_role,p_company_id,v_uid,now()+interval '14 days')
  RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_invite_admin(uuid,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_invite_admin(uuid,text,text,uuid) TO authenticated;
