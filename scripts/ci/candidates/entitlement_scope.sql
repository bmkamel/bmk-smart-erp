-- REVIEW CANDIDATE ONLY. Not a Drizzle migration; do not apply to live DB.
-- Existing public RPC signature preserved. Authorize through current authenticated
-- session scope, not caller-supplied tenant/company IDs. Revisit when bmk_session
-- expands beyond existing workspace roles. Test in isolated PG16 before adoption.
CREATE OR REPLACE FUNCTION public.bmk_my_entitlements(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR t IS NULL OR c IS NULL OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(
      coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
    ) AS permitted(scope)
    WHERE permitted.scope->>'tenant_id' = t::text
      AND permitted.scope->>'company_id' = c::text
  ) THEN
    RAISE EXCEPTION 'Company access denied' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'subscription_active', bmk.subscription_active(t),
    'managed', EXISTS (SELECT 1 FROM bmk.tenant_subscriptions WHERE tenant_id=t),
    'enabled_modules', coalesce((SELECT jsonb_agg(m.code ORDER BY m.sort)
      FROM bmk.modules m WHERE m.active AND bmk.company_module_enabled(t,c,m.code)), '[]'::jsonb)
  );
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_my_entitlements(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_my_entitlements(uuid,uuid) TO authenticated;

-- REVIEW CANDIDATE ONLY. Protects company module changes at the same company
-- boundary used for entitlement reads. Platform admins retain their existing
-- bypass; group admins must have the target company in their active session.
CREATE OR REPLACE FUNCTION public.bmk_set_company_modules(t uuid, c uuid, p_enabled text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_uid uuid := auth.uid(); mc text;
BEGIN
  IF v_uid IS NULL OR NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN
    RAISE EXCEPTION 'Group admin access denied' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.companies WHERE id=c AND tenant_id=t) THEN
    RAISE EXCEPTION 'Company not in tenant' USING ERRCODE='22023';
  END IF;
  IF NOT bmk.is_platform_admin(v_uid) AND NOT EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(
      coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
    ) AS permitted(scope)
    WHERE permitted.scope->>'tenant_id' = t::text
      AND permitted.scope->>'company_id' = c::text
  ) THEN
    RAISE EXCEPTION 'Company access denied' USING ERRCODE='42501';
  END IF;
  FOR mc IN SELECT module_code FROM bmk.tenant_module_subscriptions WHERE tenant_id=t AND enabled LOOP
    IF p_enabled IS NOT NULL AND mc = ANY(p_enabled) THEN
      DELETE FROM bmk.company_module_activations WHERE company_id=c AND module_code=mc;
    ELSE
      INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES (t,c,mc,false)
        ON CONFLICT (company_id,module_code) DO UPDATE SET enabled=false;
    END IF;
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_uid,'group.company.modules','company',c,gen_random_uuid(),now());
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_set_company_modules(uuid,uuid,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_company_modules(uuid,uuid,text[]) TO authenticated;

-- REVIEW CANDIDATE ONLY. A tenant-level group-admin role is only issued when
-- the caller is scoped to the selected company; its group is derived server-side.
CREATE OR REPLACE FUNCTION public.bmk_invite_admin(t uuid, p_email text, p_role text, p_company_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_uid uuid := auth.uid(); v_id uuid; v_group uuid; v_platform boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Group admin access denied' USING ERRCODE='42501'; END IF;
  v_platform := bmk.is_platform_admin(v_uid);
  IF NOT (v_platform OR bmk.is_group_admin(v_uid,t)) THEN
    RAISE EXCEPTION 'Group admin access denied' USING ERRCODE='42501';
  END IF;
  IF p_role NOT IN ('company_admin','group_admin','ledger_reader','journal_maker','journal_checker','journal_poster') THEN
    RAISE EXCEPTION 'Invalid role' USING ERRCODE='22023';
  END IF;
  IF v_platform THEN
    IF p_company_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM bmk.companies WHERE id=p_company_id AND tenant_id=t
    ) THEN RAISE EXCEPTION 'Company not in tenant' USING ERRCODE='22023'; END IF;
    INSERT INTO bmk.admin_invites(tenant_id,id,email,role_code,company_id,created_by)
      VALUES (t,gen_random_uuid(),p_email,p_role,p_company_id,v_uid) RETURNING id INTO v_id;
  ELSE
    IF p_company_id IS NULL THEN RAISE EXCEPTION 'Company scope required' USING ERRCODE='42501'; END IF;
    IF NOT EXISTS (SELECT 1 FROM bmk.companies WHERE id=p_company_id AND tenant_id=t) THEN
      RAISE EXCEPTION 'Company not in tenant' USING ERRCODE='22023';
    END IF;
    SELECT company.group_id INTO v_group
    FROM bmk.companies company
    WHERE company.id=p_company_id AND company.tenant_id=t
      AND EXISTS (
        SELECT 1 FROM pg_catalog.jsonb_array_elements(
          coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
        ) AS permitted(scope)
        WHERE permitted.scope->>'tenant_id'=t::text
          AND permitted.scope->>'company_id'=p_company_id::text
      );
    IF v_group IS NULL THEN RAISE EXCEPTION 'Company access denied' USING ERRCODE='42501'; END IF;
    INSERT INTO bmk.admin_invites(tenant_id,id,email,role_code,group_id,company_id,created_by)
      VALUES (t,gen_random_uuid(),p_email,p_role,v_group,
        CASE WHEN p_role='group_admin' THEN NULL ELSE p_company_id END,v_uid)
      RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_invite_admin(uuid,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_invite_admin(uuid,text,text,uuid) TO authenticated;
