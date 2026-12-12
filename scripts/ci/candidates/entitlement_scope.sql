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

-- REVIEW CANDIDATE ONLY. Scope group-admin metadata reads to active session groups.
CREATE OR REPLACE FUNCTION public.bmk_group_overview(t uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_uid uuid := auth.uid(); v_platform boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Group admin access denied' USING ERRCODE='42501'; END IF;
  v_platform := bmk.is_platform_admin(v_uid);
  IF NOT (v_platform OR bmk.is_group_admin(v_uid,t)) THEN
    RAISE EXCEPTION 'Group admin access denied' USING ERRCODE='42501';
  END IF;
  IF NOT v_platform AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(
      coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
    ) AS permitted(scope)
    WHERE permitted.scope->>'tenant_id'=t::text
      AND permitted.scope->>'group_id' IS NOT NULL
  ) THEN RAISE EXCEPTION 'Group access denied' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object(
    'subscription_active', bmk.subscription_active(t),
    'group_default_country', (SELECT country_code FROM bmk.tenant_settings WHERE tenant_id=t),
    'presentation_currency', (SELECT presentation_currency FROM bmk.tenant_settings WHERE tenant_id=t),
    'groups', coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'code',g.code,'name',g.name) ORDER BY g.name)
      FROM bmk.business_groups g WHERE g.tenant_id=t AND (v_platform OR EXISTS (
        SELECT 1 FROM pg_catalog.jsonb_array_elements(
          coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
        ) AS permitted(scope)
        WHERE permitted.scope->>'tenant_id'=t::text AND permitted.scope->>'group_id'=g.id::text
      ))), '[]'::jsonb),
    'modules', coalesce((SELECT jsonb_agg(jsonb_build_object('code',m.code,'name',m.name,'category',m.category) ORDER BY m.sort)
      FROM bmk.modules m WHERE m.active AND EXISTS (
        SELECT 1 FROM bmk.tenant_module_subscriptions ms WHERE ms.tenant_id=t AND ms.module_code=m.code AND ms.enabled
      )), '[]'::jsonb),
    'companies', coalesce((SELECT jsonb_agg(jsonb_build_object('id',co.id,'code',co.code,'name',co.name,
        'base_currency',co.base_currency,
        'country_code',(SELECT cs.country_code FROM bmk.company_settings cs WHERE cs.company_id=co.id),
        'tax_regime',(SELECT cs.tax_regime FROM bmk.company_settings cs WHERE cs.company_id=co.id),
        'disabled_modules',coalesce((SELECT jsonb_agg(a.module_code) FROM bmk.company_module_activations a
          WHERE a.company_id=co.id AND NOT a.enabled),'[]'::jsonb)
      ) ORDER BY co.name) FROM bmk.companies co WHERE co.tenant_id=t AND (v_platform OR EXISTS (
        SELECT 1 FROM pg_catalog.jsonb_array_elements(
          coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
        ) AS permitted(scope)
        WHERE permitted.scope->>'tenant_id'=t::text AND permitted.scope->>'company_id'=co.id::text
      ))), '[]'::jsonb)
  );
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_group_overview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_group_overview(uuid) TO authenticated;

-- REVIEW CANDIDATE ONLY. A group admin may create companies only in its assigned group.
CREATE OR REPLACE FUNCTION public.bmk_group_create_company(
  t uuid, p_group_id uuid, p_code text, p_name text, p_currency text, p_branch_code text, p_branch_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_uid uuid := auth.uid(); v_user uuid; v_company uuid; v_branch uuid;
        v_ccy text := upper(coalesce(nullif(p_currency,''),'AED')); v_platform boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Group admin access denied' USING ERRCODE='42501'; END IF;
  v_platform := bmk.is_platform_admin(v_uid);
  IF NOT (v_platform OR bmk.is_group_admin(v_uid,t)) THEN
    RAISE EXCEPTION 'Group admin access denied' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.business_groups WHERE id=p_group_id AND tenant_id=t) THEN
    RAISE EXCEPTION 'Group not in tenant' USING ERRCODE='22023';
  END IF;
  IF NOT v_platform AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(
      coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
    ) AS permitted(scope)
    WHERE permitted.scope->>'tenant_id'=t::text AND permitted.scope->>'group_id'=p_group_id::text
  ) THEN RAISE EXCEPTION 'Group access denied' USING ERRCODE='42501'; END IF;
  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id=v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id,display_name) VALUES (gen_random_uuid(),'Group Admin') RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES (v_uid,v_user);
  END IF;
  INSERT INTO bmk.currencies(code,decimals) VALUES (v_ccy,2) ON CONFLICT (code) DO NOTHING;
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
    VALUES (t,gen_random_uuid(),p_group_id,p_code,p_name,v_ccy) RETURNING id INTO v_company;
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name)
    VALUES (t,v_company,gen_random_uuid(),coalesce(nullif(p_branch_code,''),'MAIN'),coalesce(nullif(p_branch_name,''),'Main'))
    RETURNING id INTO v_branch;
  INSERT INTO bmk.tenant_currencies(tenant_id,currency_code) VALUES (t,v_ccy) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (t,v_user,true) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
    SELECT gen_random_uuid(),t,v_user,rc,NULL,v_company,NULL
    FROM (VALUES ('company_admin'),('journal_maker'),('journal_checker'),('journal_poster'),('ledger_reader')) AS r(rc);
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),v_company,v_branch,v_user,'group.company.create','company',v_company,gen_random_uuid(),now());
  RETURN v_company;
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_group_create_company(uuid,uuid,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_group_create_company(uuid,uuid,text,text,text,text,text) TO authenticated;

-- REVIEW CANDIDATE ONLY. Enforce active company scope for settings reads and writes.
CREATE OR REPLACE FUNCTION public.bmk_set_company_settings(
  t uuid, c uuid, p_country text, p_tax_regime text, p_fiscal_calendar text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR (NOT bmk.is_platform_admin(v_uid) AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(
      coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
    ) AS permitted(scope)
    WHERE permitted.scope->>'tenant_id'=t::text AND permitted.scope->>'company_id'=c::text
  )) THEN RAISE EXCEPTION 'Company admin access denied' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.companies WHERE id=c AND tenant_id=t) THEN
    RAISE EXCEPTION 'Company not in tenant' USING ERRCODE='22023';
  END IF;
  INSERT INTO bmk.company_settings(tenant_id,company_id,country_code,tax_regime,fiscal_calendar)
    VALUES (t,c,nullif(p_country,''),nullif(p_tax_regime,''),nullif(p_fiscal_calendar,''))
    ON CONFLICT (company_id) DO UPDATE SET country_code=excluded.country_code,
      tax_regime=excluded.tax_regime,fiscal_calendar=excluded.fiscal_calendar,updated_at=now();
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_uid,'company.settings.save','company',c,gen_random_uuid(),now());
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_set_company_settings(uuid,uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_company_settings(uuid,uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_company_settings_get(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR (NOT bmk.is_platform_admin(v_uid) AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(
      coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
    ) AS permitted(scope)
    WHERE permitted.scope->>'tenant_id'=t::text AND permitted.scope->>'company_id'=c::text
  )) THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
  RETURN jsonb_build_object(
    'company_id',c,
    'base_currency',(SELECT base_currency FROM bmk.companies WHERE id=c AND tenant_id=t),
    'country_code',(SELECT country_code FROM bmk.company_settings WHERE company_id=c),
    'tax_regime',(SELECT tax_regime FROM bmk.company_settings WHERE company_id=c),
    'fiscal_calendar',(SELECT fiscal_calendar FROM bmk.company_settings WHERE company_id=c),
    'group_default_country',(SELECT country_code FROM bmk.tenant_settings WHERE tenant_id=t),
    'group_presentation_currency',(SELECT presentation_currency FROM bmk.tenant_settings WHERE tenant_id=t)
  );
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_company_settings_get(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_company_settings_get(uuid,uuid) TO authenticated;
