-- SaaS control plane on `bmk` (directive 2026-12-10): three authority tiers.
--  1) Platform owner (super-admin above all tenants): create a group-of-companies (tenant),
--     set subscription start/end + renew, choose the modules the group may use, set its country
--     (tax regime), and invite the group-admin login.
--  2) Group admin: activate a subset of subscribed modules per company; create companies + admins.
--  3) Company admin/users: operate activated modules.
-- Access gating: subscription window + tenant entitlement + company activation. Backward-compatible:
-- a tenant with NO subscription row is "unmanaged" and behaves exactly as before (opt-in control plane).

-- Catalog of modules / programs -----------------------------------------------
CREATE TABLE IF NOT EXISTS bmk.modules (
  code text PRIMARY KEY, name text NOT NULL, category text NOT NULL DEFAULT 'general',
  sort int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true
);
INSERT INTO bmk.modules(code,name,category,sort) VALUES
  ('gl','General Ledger','Financial',10),('ar','Receivables','Financial',20),
  ('ap','Payables','Financial',30),('treasury','Treasury & Cash','Financial',40),
  ('fixed_assets','Fixed Assets','Financial',50),('tax','Tax','Financial',60),
  ('consolidation','Consolidation','Financial',70),
  ('inventory','Inventory','Supply Chain',110),('procurement','Procurement','Supply Chain',120),
  ('sales','Sales','Commercial',130),('crm','CRM','Commercial',140),('pos','Point of Sale','Commercial',150),
  ('manufacturing','Manufacturing','Manufacturing',160),('projects','Projects','Enterprise',170),
  ('hr_payroll','HR & Payroll','HCM',180),('education','Education & Student Accounts','Industry',190)
ON CONFLICT (code) DO NOTHING;

-- Platform operators (SaaS owner staff), above every tenant ---------------------
CREATE TABLE IF NOT EXISTS bmk.platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE, display_name text,
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);

-- Per-tenant settings (country -> tax regime) ----------------------------------
CREATE TABLE IF NOT EXISTS bmk.tenant_settings (
  tenant_id uuid PRIMARY KEY, country_code text, tax_regime text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

-- Subscription windows (renewable) ---------------------------------------------
CREATE TABLE IF NOT EXISTS bmk.tenant_subscriptions (
  tenant_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  starts_on date NOT NULL, ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','SUSPENDED','EXPIRED','CANCELLED')),
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bmk_tenant_subscriptions_tenant ON bmk.tenant_subscriptions(tenant_id, starts_on DESC);

-- Group-level module entitlement and company-level activation ------------------
CREATE TABLE IF NOT EXISTS bmk.tenant_module_subscriptions (
  tenant_id uuid NOT NULL, module_code text NOT NULL,
  enabled boolean NOT NULL DEFAULT true, PRIMARY KEY (tenant_id, module_code)
);
CREATE TABLE IF NOT EXISTS bmk.company_module_activations (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, module_code text NOT NULL,
  enabled boolean NOT NULL DEFAULT true, PRIMARY KEY (company_id, module_code)
);

-- Login invites (platform owner / group admin create logins via the auth layer) -
CREATE TABLE IF NOT EXISTS bmk.admin_invites (
  tenant_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL, role_code text NOT NULL, group_id uuid, company_id uuid, branch_id uuid,
  claimed boolean NOT NULL DEFAULT false, created_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bmk_admin_invites_email ON bmk.admin_invites(lower(email)) WHERE NOT claimed;

ALTER TABLE bmk.platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.tenant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.tenant_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.tenant_module_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.company_module_activations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.admin_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.modules ENABLE ROW LEVEL SECURITY;

INSERT INTO bmk.roles(code) VALUES ('platform_admin') ON CONFLICT (code) DO NOTHING;

-- Authorization helpers --------------------------------------------------------
CREATE OR REPLACE FUNCTION bmk.is_platform_admin(p_uid uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT EXISTS (SELECT 1 FROM bmk.platform_admins WHERE auth_user_id = p_uid AND active)
$fn$;

CREATE OR REPLACE FUNCTION bmk.is_group_admin(p_uid uuid, t uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    WHERE ui.auth_user_id = p_uid AND ra.tenant_id = t AND ra.role_code IN ('group_admin','company_admin')
  )
$fn$;

-- true if the tenant is unmanaged (no subscription at all) or has a live ACTIVE window
CREATE OR REPLACE FUNCTION bmk.subscription_active(t uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM bmk.tenant_subscriptions WHERE tenant_id = t) THEN true
    ELSE EXISTS (SELECT 1 FROM bmk.tenant_subscriptions
                 WHERE tenant_id = t AND status = 'ACTIVE' AND current_date BETWEEN starts_on AND ends_on)
  END
$fn$;

-- a module is usable by a company iff: subscription live AND group-entitled AND not company-disabled.
-- unmanaged tenant (no subscription rows) => always true (legacy behavior preserved).
CREATE OR REPLACE FUNCTION bmk.company_module_enabled(t uuid, c uuid, p_module text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT CASE
    WHEN NOT EXISTS (SELECT 1 FROM bmk.tenant_subscriptions WHERE tenant_id = t) THEN true
    ELSE bmk.subscription_active(t)
      AND EXISTS (SELECT 1 FROM bmk.tenant_module_subscriptions WHERE tenant_id=t AND module_code=p_module AND enabled)
      AND NOT EXISTS (SELECT 1 FROM bmk.company_module_activations WHERE company_id=c AND module_code=p_module AND NOT enabled)
  END
$fn$;

GRANT EXECUTE ON FUNCTION bmk.is_platform_admin(uuid), bmk.is_group_admin(uuid,uuid),
  bmk.subscription_active(uuid), bmk.company_module_enabled(uuid,uuid,text) TO authenticated;

-- Bootstrap: the very first caller may claim platform ownership -----------------
CREATE OR REPLACE FUNCTION public.bmk_claim_platform_admin(p_display_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.platform_admins) AND NOT bmk.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform owner already configured' USING errcode='42501'; END IF;
  INSERT INTO bmk.platform_admins(id,auth_user_id,display_name)
    VALUES (gen_random_uuid(), v_uid, coalesce(nullif(p_display_name,''),'Platform Owner'))
    ON CONFLICT (auth_user_id) DO UPDATE SET active=true, display_name=excluded.display_name
    RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_claim_platform_admin(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_claim_platform_admin(text) TO authenticated;

-- Platform owner: full overview ------------------------------------------------
CREATE OR REPLACE FUNCTION public.bmk_platform_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'is_platform_admin', true,
    'modules', coalesce((SELECT jsonb_agg(jsonb_build_object('code',m.code,'name',m.name,'category',m.category) ORDER BY m.sort)
      FROM bmk.modules m WHERE m.active), '[]'::jsonb),
    'tenants', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'tenant_id', tn.id, 'code', tn.code, 'name', tn.name,
        'country', (SELECT country_code FROM bmk.tenant_settings s WHERE s.tenant_id=tn.id),
        'subscription', (SELECT jsonb_build_object('id',sub.id,'starts_on',sub.starts_on,'ends_on',sub.ends_on,'status',sub.status,'active',bmk.subscription_active(tn.id))
          FROM bmk.tenant_subscriptions sub WHERE sub.tenant_id=tn.id ORDER BY sub.starts_on DESC LIMIT 1),
        'modules', coalesce((SELECT jsonb_agg(ms.module_code ORDER BY ms.module_code) FROM bmk.tenant_module_subscriptions ms WHERE ms.tenant_id=tn.id AND ms.enabled), '[]'::jsonb),
        'company_count', (SELECT count(*) FROM bmk.companies co WHERE co.tenant_id=tn.id)
      ) ORDER BY tn.name) FROM bmk.tenants tn), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_platform_overview() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_platform_overview() TO authenticated;

-- Platform owner: provision a tenant (group) + subscription + entitlements + admin invite
CREATE OR REPLACE FUNCTION public.bmk_provision_tenant(
  p_tenant_code text, p_tenant_name text, p_group_code text, p_group_name text,
  p_country text, p_starts_on date, p_ends_on date, p_modules text[], p_admin_email text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_pa uuid; v_tenant uuid; v_group uuid; mc text;
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  IF p_ends_on < p_starts_on THEN RAISE EXCEPTION 'End date before start date' USING errcode='22023'; END IF;
  SELECT id INTO v_pa FROM bmk.platform_admins WHERE auth_user_id=v_uid;
  INSERT INTO bmk.tenants(id,code,name) VALUES (gen_random_uuid(),p_tenant_code,p_tenant_name) RETURNING id INTO v_tenant;
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES (v_tenant,gen_random_uuid(),p_group_code,p_group_name) RETURNING id INTO v_group;
  INSERT INTO bmk.tenant_settings(tenant_id,country_code) VALUES (v_tenant, nullif(p_country,''));
  INSERT INTO bmk.tenant_subscriptions(tenant_id,id,starts_on,ends_on,status,created_by)
    VALUES (v_tenant,gen_random_uuid(),p_starts_on,p_ends_on,'ACTIVE',v_pa);
  IF p_modules IS NOT NULL THEN
    FOREACH mc IN ARRAY p_modules LOOP
      IF EXISTS (SELECT 1 FROM bmk.modules WHERE code=mc) THEN
        INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES (v_tenant,mc,true)
          ON CONFLICT (tenant_id,module_code) DO UPDATE SET enabled=true;
      END IF;
    END LOOP;
  END IF;
  IF nullif(p_admin_email,'') IS NOT NULL THEN
    INSERT INTO bmk.admin_invites(tenant_id,id,email,role_code,group_id,created_by)
      VALUES (v_tenant,gen_random_uuid(),p_admin_email,'group_admin',v_group,v_pa);
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (v_tenant,gen_random_uuid(),NULL,NULL,v_uid,'platform.tenant.provision','tenant',v_tenant,gen_random_uuid(),now());
  RETURN v_tenant;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_provision_tenant(text,text,text,text,text,date,date,text[],text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_provision_tenant(text,text,text,text,text,date,date,text[],text) TO authenticated;

-- Platform owner: renew / change status / set modules / set country ------------
CREATE OR REPLACE FUNCTION public.bmk_renew_subscription(p_tenant_id uuid, p_starts_on date, p_ends_on date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_pa uuid; v_id uuid;
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  IF p_ends_on < p_starts_on THEN RAISE EXCEPTION 'End date before start date' USING errcode='22023'; END IF;
  SELECT id INTO v_pa FROM bmk.platform_admins WHERE auth_user_id=v_uid;
  UPDATE bmk.tenant_subscriptions SET status='EXPIRED'
    WHERE tenant_id=p_tenant_id AND status='ACTIVE' AND ends_on < current_date;
  INSERT INTO bmk.tenant_subscriptions(tenant_id,id,starts_on,ends_on,status,created_by)
    VALUES (p_tenant_id,gen_random_uuid(),p_starts_on,p_ends_on,'ACTIVE',v_pa) RETURNING id INTO v_id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (p_tenant_id,gen_random_uuid(),NULL,NULL,v_uid,'platform.subscription.renew','tenant_subscription',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_renew_subscription(uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_renew_subscription(uuid,date,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_set_subscription_status(p_tenant_id uuid, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  IF p_status NOT IN ('ACTIVE','SUSPENDED','CANCELLED') THEN RAISE EXCEPTION 'Invalid status' USING errcode='22023'; END IF;
  UPDATE bmk.tenant_subscriptions SET status=p_status
    WHERE id = (SELECT id FROM bmk.tenant_subscriptions WHERE tenant_id=p_tenant_id ORDER BY starts_on DESC LIMIT 1);
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (p_tenant_id,gen_random_uuid(),NULL,NULL,v_uid,'platform.subscription.status','tenant',p_tenant_id,gen_random_uuid(),now());
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_subscription_status(uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_subscription_status(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_set_tenant_modules(p_tenant_id uuid, p_modules text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); mc text;
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  UPDATE bmk.tenant_module_subscriptions SET enabled=false WHERE tenant_id=p_tenant_id;
  IF p_modules IS NOT NULL THEN
    FOREACH mc IN ARRAY p_modules LOOP
      IF EXISTS (SELECT 1 FROM bmk.modules WHERE code=mc) THEN
        INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES (p_tenant_id,mc,true)
          ON CONFLICT (tenant_id,module_code) DO UPDATE SET enabled=true;
      END IF;
    END LOOP;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (p_tenant_id,gen_random_uuid(),NULL,NULL,v_uid,'platform.tenant.modules','tenant',p_tenant_id,gen_random_uuid(),now());
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_tenant_modules(uuid,text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_tenant_modules(uuid,text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_set_tenant_country(p_tenant_id uuid, p_country text, p_tax_regime text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  INSERT INTO bmk.tenant_settings(tenant_id,country_code,tax_regime) VALUES (p_tenant_id,nullif(p_country,''),nullif(p_tax_regime,''))
    ON CONFLICT (tenant_id) DO UPDATE SET country_code=excluded.country_code, tax_regime=excluded.tax_regime, updated_at=now();
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_tenant_country(uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_tenant_country(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_add_platform_admin(p_auth_user_id uuid, p_display_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  INSERT INTO bmk.platform_admins(id,auth_user_id,display_name) VALUES (gen_random_uuid(),p_auth_user_id,p_display_name)
    ON CONFLICT (auth_user_id) DO UPDATE SET active=true, display_name=excluded.display_name RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_add_platform_admin(uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_add_platform_admin(uuid,text) TO authenticated;

-- Group admin: overview --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bmk_group_overview(t uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN RAISE EXCEPTION 'Group admin access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'subscription_active', bmk.subscription_active(t),
    'groups', coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'code',g.code,'name',g.name) ORDER BY g.name) FROM bmk.business_groups g WHERE g.tenant_id=t), '[]'::jsonb),
    'modules', coalesce((SELECT jsonb_agg(jsonb_build_object('code',m.code,'name',m.name,'category',m.category) ORDER BY m.sort)
      FROM bmk.modules m WHERE m.active AND EXISTS (SELECT 1 FROM bmk.tenant_module_subscriptions ms WHERE ms.tenant_id=t AND ms.module_code=m.code AND ms.enabled)), '[]'::jsonb),
    'companies', coalesce((SELECT jsonb_agg(jsonb_build_object('id',co.id,'code',co.code,'name',co.name,
        'disabled_modules', coalesce((SELECT jsonb_agg(a.module_code) FROM bmk.company_module_activations a WHERE a.company_id=co.id AND NOT a.enabled), '[]'::jsonb)
      ) ORDER BY co.name) FROM bmk.companies co WHERE co.tenant_id=t), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_group_overview(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_group_overview(uuid) TO authenticated;

-- Group admin: create a company under the tenant (assigns caller company_admin) -
CREATE OR REPLACE FUNCTION public.bmk_group_create_company(t uuid, p_group_id uuid, p_code text, p_name text, p_currency text, p_branch_code text, p_branch_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_user uuid; v_company uuid; v_branch uuid; v_ccy text := upper(coalesce(nullif(p_currency,''),'AED'));
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN RAISE EXCEPTION 'Group admin access denied' USING errcode='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.business_groups WHERE id=p_group_id AND tenant_id=t) THEN RAISE EXCEPTION 'Group not in tenant' USING errcode='22023'; END IF;
  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id=v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id,display_name) VALUES (gen_random_uuid(),'Group Admin') RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES (v_uid,v_user);
  END IF;
  INSERT INTO bmk.currencies(code,decimals) VALUES (v_ccy,2) ON CONFLICT (code) DO NOTHING;
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES (t,gen_random_uuid(),p_group_id,p_code,p_name,v_ccy) RETURNING id INTO v_company;
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES (t,v_company,gen_random_uuid(),coalesce(nullif(p_branch_code,''),'MAIN'),coalesce(nullif(p_branch_name,''),'Main')) RETURNING id INTO v_branch;
  INSERT INTO bmk.tenant_currencies(tenant_id,currency_code) VALUES (t,v_ccy) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (t,v_user,true) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
  SELECT gen_random_uuid(),t,v_user,rc,NULL,v_company,NULL FROM (VALUES ('company_admin'),('journal_maker'),('journal_checker'),('journal_poster'),('ledger_reader')) AS r(rc);
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),v_company,v_branch,v_user,'group.company.create','company',v_company,gen_random_uuid(),now());
  RETURN v_company;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_group_create_company(uuid,uuid,text,text,text,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_group_create_company(uuid,uuid,text,text,text,text,text) TO authenticated;

-- Group admin: set which subscribed modules are ON for a company (others disabled)
CREATE OR REPLACE FUNCTION public.bmk_set_company_modules(t uuid, c uuid, p_enabled text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); mc text;
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN RAISE EXCEPTION 'Group admin access denied' USING errcode='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.companies WHERE id=c AND tenant_id=t) THEN RAISE EXCEPTION 'Company not in tenant' USING errcode='22023'; END IF;
  -- For every module the group is subscribed to, enable if listed, else insert a disabled row.
  FOR mc IN SELECT module_code FROM bmk.tenant_module_subscriptions WHERE tenant_id=t AND enabled LOOP
    IF p_enabled IS NOT NULL AND mc = ANY(p_enabled) THEN
      DELETE FROM bmk.company_module_activations WHERE company_id=c AND module_code=mc;  -- default = enabled
    ELSE
      INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES (t,c,mc,false)
        ON CONFLICT (company_id,module_code) DO UPDATE SET enabled=false;
    END IF;
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_uid,'group.company.modules','company',c,gen_random_uuid(),now());
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_company_modules(uuid,uuid,text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_company_modules(uuid,uuid,text[]) TO authenticated;

-- Group admin: invite a company admin (login created via auth layer, then claimed)
CREATE OR REPLACE FUNCTION public.bmk_invite_admin(t uuid, p_email text, p_role text, p_company_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN RAISE EXCEPTION 'Group admin access denied' USING errcode='42501'; END IF;
  IF p_role NOT IN ('company_admin','group_admin','ledger_reader','journal_maker','journal_checker','journal_poster') THEN
    RAISE EXCEPTION 'Invalid role' USING errcode='22023'; END IF;
  IF p_company_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.companies WHERE id=p_company_id AND tenant_id=t) THEN
    RAISE EXCEPTION 'Company not in tenant' USING errcode='22023'; END IF;
  INSERT INTO bmk.admin_invites(tenant_id,id,email,role_code,company_id,created_by)
    VALUES (t,gen_random_uuid(),p_email,p_role,p_company_id,v_uid) RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_invite_admin(uuid,text,text,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_invite_admin(uuid,text,text,uuid) TO authenticated;

-- Any authenticated user: claim pending invites that match their email ----------
CREATE OR REPLACE FUNCTION public.bmk_claim_invite()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_email text; v_user uuid; inv record; n int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id=v_uid;
  IF v_email IS NULL THEN RETURN 0; END IF;
  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id=v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id,display_name) VALUES (gen_random_uuid(), split_part(v_email,'@',1)) RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES (v_uid,v_user);
  END IF;
  FOR inv IN SELECT * FROM bmk.admin_invites WHERE lower(email)=lower(v_email) AND NOT claimed FOR UPDATE LOOP
    INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (inv.tenant_id,v_user,true) ON CONFLICT DO NOTHING;
    INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
      VALUES (gen_random_uuid(),inv.tenant_id,v_user,inv.role_code,inv.group_id,inv.company_id,inv.branch_id);
    UPDATE bmk.admin_invites SET claimed=true WHERE id=inv.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_claim_invite() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_claim_invite() TO authenticated;

-- Frontend gate: which modules a company may actually use ----------------------
CREATE OR REPLACE FUNCTION public.bmk_my_entitlements(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  RETURN jsonb_build_object(
    'subscription_active', bmk.subscription_active(t),
    'managed', EXISTS (SELECT 1 FROM bmk.tenant_subscriptions WHERE tenant_id=t),
    'enabled_modules', coalesce((SELECT jsonb_agg(m.code ORDER BY m.sort)
      FROM bmk.modules m WHERE m.active AND bmk.company_module_enabled(t,c,m.code)), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_my_entitlements(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_my_entitlements(uuid,uuid) TO authenticated;
