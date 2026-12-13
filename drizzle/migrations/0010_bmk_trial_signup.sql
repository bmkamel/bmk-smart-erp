-- Self-service 90-day trial (directive addendum 2, item 1). A newly-signed-up user (auth login
-- already created via the Supabase auth layer) enters their group details + contact email/phone
-- and gets a 90-day trial that auto-activates across ALL modules. Usage stops when the trial ends
-- (same subscription gate as the control plane); a paid subscription re-activates it.

ALTER TABLE bmk.tenant_subscriptions ADD COLUMN IF NOT EXISTS is_trial boolean NOT NULL DEFAULT false;
ALTER TABLE bmk.tenant_subscriptions ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'PAID';
ALTER TABLE bmk.tenant_settings ADD COLUMN IF NOT EXISTS contact_email text;
ALTER TABLE bmk.tenant_settings ADD COLUMN IF NOT EXISTS contact_phone text;

-- Self-service trial signup. Caller is the authenticated group admin. One trial per user.
CREATE OR REPLACE FUNCTION public.bmk_signup_group(
  p_tenant_code text, p_tenant_name text, p_group_code text, p_group_name text,
  p_country text, p_email text, p_phone text, p_trial_days int)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_user uuid; v_tenant uuid; v_group uuid; mc text;
        v_days int := coalesce(nullif(p_trial_days,0), 90);
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  IF v_days < 1 OR v_days > 365 THEN RAISE EXCEPTION 'Invalid trial length' USING errcode='22023'; END IF;
  -- one trial per user: block if the caller already administers a group
  IF EXISTS (
    SELECT 1 FROM bmk.role_assignments ra JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    WHERE ui.auth_user_id = v_uid AND ra.role_code IN ('group_admin','company_admin')
  ) THEN RAISE EXCEPTION 'This account already has a group' USING errcode='42501'; END IF;

  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id = v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id, display_name) VALUES (gen_random_uuid(), coalesce(nullif(split_part(coalesce(p_email,''),'@',1),''),'Group Admin'))
      RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id, user_id) VALUES (v_uid, v_user);
  END IF;

  INSERT INTO bmk.tenants(id,code,name) VALUES (gen_random_uuid(),p_tenant_code,p_tenant_name) RETURNING id INTO v_tenant;
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES (v_tenant,gen_random_uuid(),p_group_code,p_group_name) RETURNING id INTO v_group;
  INSERT INTO bmk.tenant_settings(tenant_id,country_code,contact_email,contact_phone)
    VALUES (v_tenant, nullif(p_country,''), nullif(p_email,''), nullif(p_phone,''));

  -- 90-day trial window, all active modules entitled
  INSERT INTO bmk.tenant_subscriptions(tenant_id,id,starts_on,ends_on,status,is_trial,plan,created_by)
    VALUES (v_tenant,gen_random_uuid(),current_date,current_date + v_days,'ACTIVE',true,'TRIAL',v_user);
  FOR mc IN SELECT code FROM bmk.modules WHERE active LOOP
    INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES (v_tenant,mc,true)
      ON CONFLICT (tenant_id,module_code) DO UPDATE SET enabled=true;
  END LOOP;

  -- bind caller as group admin of the new tenant
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (v_tenant,v_user,true) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
    VALUES (gen_random_uuid(),v_tenant,v_user,'group_admin',v_group,NULL,NULL);

  -- give the trial an immediately usable company: default company + branch + roles + COA + current fiscal year
  DECLARE v_ccy text := 'AED'; v_company uuid; v_branch uuid; v_year int := extract(year FROM current_date)::int;
  BEGIN
    INSERT INTO bmk.currencies(code,decimals) VALUES (v_ccy,2) ON CONFLICT (code) DO NOTHING;
    INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
      VALUES (v_tenant,gen_random_uuid(),v_group,'MAIN',p_group_name||' — Main Company',v_ccy) RETURNING id INTO v_company;
    INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES (v_tenant,v_company,gen_random_uuid(),'MAIN','Head Office') RETURNING id INTO v_branch;
    INSERT INTO bmk.tenant_currencies(tenant_id,currency_code) VALUES (v_tenant,v_ccy) ON CONFLICT DO NOTHING;
    INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
    SELECT gen_random_uuid(),v_tenant,v_user,rc,NULL,v_company,NULL
    FROM (VALUES ('company_admin'),('journal_maker'),('journal_checker'),('journal_poster'),('ledger_reader')) AS r(rc);
    PERFORM public.bmk_seed_accounts(v_tenant, v_company);
    PERFORM public.bmk_setup_fiscal_year(v_tenant, v_company, 'FY'||v_year, make_date(v_year,1,1), make_date(v_year,12,31));
  END;

  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (v_tenant,gen_random_uuid(),NULL,NULL,v_user,'trial.signup','tenant',v_tenant,gen_random_uuid(),now());
  RETURN v_tenant;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_signup_group(text,text,text,text,text,text,text,int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_signup_group(text,text,text,text,text,text,text,int) TO authenticated;

-- Whether the signed-in user still needs to create a group (no group yet) -------
CREATE OR REPLACE FUNCTION public.bmk_signup_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_has boolean;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('needs_group', false); END IF;
  SELECT EXISTS (
    SELECT 1 FROM bmk.role_assignments ra JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    WHERE ui.auth_user_id = v_uid AND ra.role_code IN ('group_admin','company_admin')
  ) INTO v_has;
  RETURN jsonb_build_object('needs_group', NOT v_has, 'is_platform_admin', bmk.is_platform_admin(v_uid));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_signup_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_signup_status() TO authenticated;
