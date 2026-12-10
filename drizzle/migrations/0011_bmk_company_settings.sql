-- Company-level country / tax regime / fiscal calendar (directive 2026-12-10): country, tax and
-- functional currency belong to the COMPANY (legal entity), not the group. A company under a group
-- may sit in a different country with a different tax regime and currency; the group country is only
-- a default. Functional currency already lives on bmk.companies.base_currency. The group keeps a
-- presentation currency for consolidation.

ALTER TABLE bmk.tenant_settings ADD COLUMN IF NOT EXISTS presentation_currency text;

CREATE TABLE IF NOT EXISTS bmk.company_settings (
  tenant_id uuid NOT NULL, company_id uuid PRIMARY KEY,
  country_code text, tax_regime text, fiscal_calendar text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE bmk.company_settings ENABLE ROW LEVEL SECURITY;

-- who may edit a company's settings: platform owner, the tenant's group admin, or a company_admin of c
CREATE OR REPLACE FUNCTION bmk.can_admin_company(p_uid uuid, t uuid, c uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT bmk.is_platform_admin(p_uid) OR bmk.is_group_admin(p_uid, t) OR EXISTS (
    SELECT 1 FROM bmk.role_assignments ra JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    WHERE ui.auth_user_id = p_uid AND ra.tenant_id = t AND ra.company_id = c AND ra.role_code = 'company_admin'
  )
$fn$;
GRANT EXECUTE ON FUNCTION bmk.can_admin_company(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_set_company_settings(t uuid, c uuid, p_country text, p_tax_regime text, p_fiscal_calendar text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.can_admin_company(v_uid, t, c) THEN RAISE EXCEPTION 'Company admin access denied' USING errcode='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.companies WHERE id=c AND tenant_id=t) THEN RAISE EXCEPTION 'Company not in tenant' USING errcode='22023'; END IF;
  INSERT INTO bmk.company_settings(tenant_id,company_id,country_code,tax_regime,fiscal_calendar)
    VALUES (t,c,nullif(p_country,''),nullif(p_tax_regime,''),nullif(p_fiscal_calendar,''))
    ON CONFLICT (company_id) DO UPDATE SET country_code=excluded.country_code, tax_regime=excluded.tax_regime,
      fiscal_calendar=excluded.fiscal_calendar, updated_at=now();
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_uid,'company.settings.save','company',c,gen_random_uuid(),now());
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_company_settings(uuid,uuid,text,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_company_settings(uuid,uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_company_settings_get(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.can_admin_company(v_uid, t, c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'company_id', c,
    'base_currency', (SELECT base_currency FROM bmk.companies WHERE id=c AND tenant_id=t),
    'country_code', (SELECT country_code FROM bmk.company_settings WHERE company_id=c),
    'tax_regime', (SELECT tax_regime FROM bmk.company_settings WHERE company_id=c),
    'fiscal_calendar', (SELECT fiscal_calendar FROM bmk.company_settings WHERE company_id=c),
    'group_default_country', (SELECT country_code FROM bmk.tenant_settings WHERE tenant_id=t),
    'group_presentation_currency', (SELECT presentation_currency FROM bmk.tenant_settings WHERE tenant_id=t)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_company_settings_get(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_company_settings_get(uuid,uuid) TO authenticated;

-- platform owner: set the group's presentation currency (for consolidation output)
CREATE OR REPLACE FUNCTION public.bmk_set_group_presentation_currency(p_tenant_id uuid, p_currency text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT (bmk.is_platform_admin(v_uid) OR bmk.is_group_admin(v_uid, p_tenant_id)) THEN
    RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  INSERT INTO bmk.tenant_settings(tenant_id, presentation_currency) VALUES (p_tenant_id, upper(nullif(p_currency,'')))
    ON CONFLICT (tenant_id) DO UPDATE SET presentation_currency=upper(nullif(p_currency,'')), updated_at=now();
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_group_presentation_currency(uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_group_presentation_currency(uuid,text) TO authenticated;

-- enrich the group overview: each company now carries its own country / tax regime / currency
CREATE OR REPLACE FUNCTION public.bmk_group_overview(t uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN RAISE EXCEPTION 'Group admin access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'subscription_active', bmk.subscription_active(t),
    'group_default_country', (SELECT country_code FROM bmk.tenant_settings WHERE tenant_id=t),
    'presentation_currency', (SELECT presentation_currency FROM bmk.tenant_settings WHERE tenant_id=t),
    'groups', coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'code',g.code,'name',g.name) ORDER BY g.name) FROM bmk.business_groups g WHERE g.tenant_id=t), '[]'::jsonb),
    'modules', coalesce((SELECT jsonb_agg(jsonb_build_object('code',m.code,'name',m.name,'category',m.category) ORDER BY m.sort)
      FROM bmk.modules m WHERE m.active AND EXISTS (SELECT 1 FROM bmk.tenant_module_subscriptions ms WHERE ms.tenant_id=t AND ms.module_code=m.code AND ms.enabled)), '[]'::jsonb),
    'companies', coalesce((SELECT jsonb_agg(jsonb_build_object('id',co.id,'code',co.code,'name',co.name,
        'base_currency', co.base_currency,
        'country_code', (SELECT country_code FROM bmk.company_settings cs WHERE cs.company_id=co.id),
        'tax_regime', (SELECT tax_regime FROM bmk.company_settings cs WHERE cs.company_id=co.id),
        'disabled_modules', coalesce((SELECT jsonb_agg(a.module_code) FROM bmk.company_module_activations a WHERE a.company_id=co.id AND NOT a.enabled), '[]'::jsonb)
      ) ORDER BY co.name) FROM bmk.companies co WHERE co.tenant_id=t), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_group_overview(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_group_overview(uuid) TO authenticated;
