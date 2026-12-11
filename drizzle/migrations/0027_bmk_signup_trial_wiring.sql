-- ===== 0027 — Signup / trial lifecycle wiring =====
-- Wires the R2 foundation into self-service signup: chosen modules, country + currency from the
-- reference masters, multilingual group name (via bmk.set_translations), and a cosmetic display_code
-- (via bmk.next_display_code). Also lets a group admin self-add modules while the trial is active.
-- Additive & idempotent. Replaces the earlier 8-arg bmk_signup_group with a richer signature.

DROP FUNCTION IF EXISTS public.bmk_signup_group(text,text,text,text,text,text,text,int);

CREATE OR REPLACE FUNCTION public.bmk_signup_group(
  p_tenant_code text, p_tenant_name text, p_group_code text, p_group_name text,
  p_name_ar text, p_name_en text, p_country text, p_currency text,
  p_email text, p_phone text, p_trial_days int, p_modules text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_user uuid; v_tenant uuid; v_group uuid; mc text;
        v_days int; v_ccy text; v_company uuid; v_branch uuid; v_year int := extract(year FROM current_date)::int;
        v_gdisp text; v_cdisp text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  IF NOT public.bmk_public_signup_enabled() THEN RAISE EXCEPTION 'Public signup is disabled' USING errcode='42501'; END IF;
  IF EXISTS (
    SELECT 1 FROM bmk.role_assignments ra JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    WHERE ui.auth_user_id = v_uid AND ra.role_code IN ('group_admin','company_admin')
  ) THEN RAISE EXCEPTION 'This account already has a group' USING errcode='42501'; END IF;

  v_days := coalesce(nullif(p_trial_days,0), (SELECT default_trial_days FROM bmk.platform_settings WHERE id), 90);
  IF v_days < 1 OR v_days > 365 THEN RAISE EXCEPTION 'Invalid trial length' USING errcode='22023'; END IF;

  -- validate country (if given) and resolve base currency from the masters
  IF nullif(p_country,'') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.countries WHERE code=upper(p_country) AND active) THEN
    RAISE EXCEPTION 'Unknown country %', p_country USING errcode='22023'; END IF;
  v_ccy := upper(coalesce(nullif(p_currency,''),
                          (SELECT default_currency FROM bmk.countries WHERE code=upper(p_country)),
                          'AED'));
  IF NOT EXISTS (SELECT 1 FROM bmk.currencies WHERE code=v_ccy) THEN
    RAISE EXCEPTION 'Unknown currency %', v_ccy USING errcode='22023'; END IF;

  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id = v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id, display_name) VALUES (gen_random_uuid(),
      coalesce(nullif(p_name_en,''), nullif(split_part(coalesce(p_email,''),'@',1),''),'Group Admin'))
      RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id, user_id) VALUES (v_uid, v_user);
  END IF;

  INSERT INTO bmk.tenants(id,code,name) VALUES (gen_random_uuid(),p_tenant_code,p_tenant_name) RETURNING id INTO v_tenant;
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES (v_tenant,gen_random_uuid(),p_group_code,p_group_name) RETURNING id INTO v_group;

  -- multilingual names for tenant + group
  PERFORM bmk.set_translations(v_tenant,'tenant',v_tenant,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  PERFORM bmk.set_translations(v_tenant,'group', v_group, 'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));

  INSERT INTO bmk.tenant_settings(tenant_id,country_code,contact_email,contact_phone,presentation_currency)
    VALUES (v_tenant, nullif(upper(p_country),''), nullif(p_email,''), nullif(p_phone,''), v_ccy)
    ON CONFLICT (tenant_id) DO UPDATE SET country_code=excluded.country_code, presentation_currency=excluded.presentation_currency;
  INSERT INTO bmk.tenant_subscriptions(tenant_id,id,starts_on,ends_on,status,is_trial,plan,created_by)
    VALUES (v_tenant,gen_random_uuid(),current_date,current_date + v_days,'ACTIVE',true,'TRIAL',v_user);

  -- enable chosen modules (or all active modules when none chosen)
  FOR mc IN SELECT code FROM bmk.modules WHERE active
            AND (p_modules IS NULL OR array_length(p_modules,1) IS NULL OR code = ANY(p_modules)) LOOP
    INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES (v_tenant,mc,true)
      ON CONFLICT (tenant_id,module_code) DO UPDATE SET enabled=true;
  END LOOP;

  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (v_tenant,v_user,true) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
    VALUES (gen_random_uuid(),v_tenant,v_user,'group_admin',v_group,NULL,NULL);

  INSERT INTO bmk.currencies(code,decimals) VALUES (v_ccy,2) ON CONFLICT (code) DO NOTHING;
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
    VALUES (v_tenant,gen_random_uuid(),v_group,'MAIN',coalesce(nullif(p_name_en,''),p_group_name)||' — Main Company',v_ccy) RETURNING id INTO v_company;
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES (v_tenant,v_company,gen_random_uuid(),'MAIN','Head Office') RETURNING id INTO v_branch;
  PERFORM bmk.set_translations(v_tenant,'company',v_company,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));

  -- cosmetic display codes (fall back to internal code when no scheme configured yet)
  v_gdisp := bmk.next_display_code(v_tenant,NULL,'group');
  IF v_gdisp IS NOT NULL THEN UPDATE bmk.business_groups SET display_code=v_gdisp WHERE id=v_group; END IF;
  v_cdisp := bmk.next_display_code(v_tenant,v_company,'company');
  IF v_cdisp IS NOT NULL THEN UPDATE bmk.companies SET display_code=v_cdisp WHERE id=v_company; END IF;

  INSERT INTO bmk.tenant_currencies(tenant_id,currency_code) VALUES (v_tenant,v_ccy) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
  SELECT gen_random_uuid(),v_tenant,v_user,rc,NULL,v_company,NULL
  FROM (VALUES ('company_admin'),('journal_maker'),('journal_checker'),('journal_poster'),('ledger_reader')) AS r(rc);
  PERFORM public.bmk_seed_accounts(v_tenant, v_company);
  PERFORM public.bmk_setup_fiscal_year(v_tenant, v_company, 'FY'||v_year, make_date(v_year,1,1), make_date(v_year,12,31));

  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (v_tenant,gen_random_uuid(),NULL,NULL,v_user,'trial.signup','tenant',v_tenant,gen_random_uuid(),now());
  RETURN v_tenant;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_signup_group(text,text,text,text,text,text,text,text,text,text,int,text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_signup_group(text,text,text,text,text,text,text,text,text,text,int,text[]) TO authenticated;

-- Group admin self-service: enable an additional module while the trial is ACTIVE.
CREATE OR REPLACE FUNCTION public.bmk_group_add_trial_modules(t uuid, p_modules text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); mc text; v_is_trial boolean;
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN
    RAISE EXCEPTION 'Group admin access denied' USING errcode='42501'; END IF;
  SELECT is_trial INTO v_is_trial FROM bmk.tenant_subscriptions
    WHERE tenant_id=t AND status='ACTIVE' AND current_date BETWEEN starts_on AND ends_on
    ORDER BY starts_on DESC LIMIT 1;
  IF NOT coalesce(v_is_trial,false) THEN
    RAISE EXCEPTION 'Self-service module add is available during an active trial only' USING errcode='42501'; END IF;
  IF p_modules IS NULL THEN RETURN; END IF;
  FOREACH mc IN ARRAY p_modules LOOP
    IF EXISTS (SELECT 1 FROM bmk.modules WHERE code=mc AND active) THEN
      INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES (t,mc,true)
        ON CONFLICT (tenant_id,module_code) DO UPDATE SET enabled=true;
    END IF;
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),NULL,NULL,v_uid,'trial.modules.self_add','tenant',t,gen_random_uuid(),now());
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_group_add_trial_modules(uuid,text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_group_add_trial_modules(uuid,text[]) TO authenticated;

-- Catalog of all active modules + which are enabled for the tenant (for the self-service picker).
CREATE OR REPLACE FUNCTION public.bmk_module_catalog(t uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN
    RAISE EXCEPTION 'Group admin access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'is_trial', coalesce((SELECT is_trial FROM bmk.tenant_subscriptions WHERE tenant_id=t AND status='ACTIVE'
       AND current_date BETWEEN starts_on AND ends_on ORDER BY starts_on DESC LIMIT 1), false),
    'modules', coalesce((SELECT jsonb_agg(jsonb_build_object('code',m.code,'name',m.name,'category',m.category,
        'enabled', EXISTS (SELECT 1 FROM bmk.tenant_module_subscriptions ms WHERE ms.tenant_id=t AND ms.module_code=m.code AND ms.enabled))
      ORDER BY m.sort) FROM bmk.modules m WHERE m.active), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_module_catalog(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_module_catalog(uuid) TO authenticated;
