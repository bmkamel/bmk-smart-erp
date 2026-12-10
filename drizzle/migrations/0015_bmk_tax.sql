-- Multi-jurisdiction tax engine, scoped to the COMPANY's country (directive 2026-12-10).
-- Extends the existing bmk.tax_codes (from 0003 masterdata) with kind / GL account / country,
-- and adds calculation + a workspace. Rate lives in the existing rate_percent column. Calculation
-- rounds to the company's currency decimals. Used by AR/AP and other modules.

INSERT INTO bmk.permissions(code) VALUES ('tax.read'),('tax.manage') ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code,permission_code) VALUES
  ('company_admin','tax.read'),('company_admin','tax.manage'),
  ('system_admin','tax.read'),('system_admin','tax.manage'),
  ('group_admin','tax.read'),('ledger_reader','tax.read') ON CONFLICT DO NOTHING;

ALTER TABLE bmk.tax_codes ADD COLUMN IF NOT EXISTS country_code text;
ALTER TABLE bmk.tax_codes ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'OUTPUT';
ALTER TABLE bmk.tax_codes ADD COLUMN IF NOT EXISTS account_id uuid;

-- richer setter (kind, GL account, country from the COMPANY, rate in rate_percent)
CREATE OR REPLACE FUNCTION public.bmk_set_tax_code(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_kind text, p_rate numeric, p_account_id uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'tax.manage'); v_id uuid; v_country text; v_kind text := coalesce(nullif(p_kind,''),'OUTPUT');
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF v_kind NOT IN ('OUTPUT','INPUT','WITHHOLDING') THEN RAISE EXCEPTION 'Invalid tax kind' USING errcode='22023'; END IF;
  IF coalesce(p_rate,0) < 0 OR p_rate > 100 THEN RAISE EXCEPTION 'Invalid rate' USING errcode='22023'; END IF;
  IF p_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid tax account' USING errcode='22023'; END IF;
  SELECT country_code INTO v_country FROM bmk.company_settings WHERE company_id=c;  -- company country, not group
  IF p_id IS NULL THEN
    INSERT INTO bmk.tax_codes(tenant_id,company_id,id,code,name,rate_percent,active,country_code,kind,account_id)
      VALUES (t,c,gen_random_uuid(),p_code,p_name,p_rate,coalesce(p_active,true),v_country,v_kind,p_account_id) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.tax_codes SET code=p_code,name=p_name,rate_percent=p_rate,active=coalesce(p_active,true),country_code=v_country,kind=v_kind,account_id=p_account_id
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'tax.code.save','tax_code',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_tax_code(uuid,uuid,uuid,text,text,text,numeric,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_tax_code(uuid,uuid,uuid,text,text,text,numeric,uuid,boolean) TO authenticated;

-- compute tax on a base amount using a code, rounded to the currency's decimals
CREATE OR REPLACE FUNCTION public.bmk_calc_tax(t uuid, c uuid, p_code text, p_base numeric)
RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'tax.read'); v_rate numeric; v_dec int;
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT rate_percent INTO v_rate FROM bmk.tax_codes WHERE tenant_id=t AND company_id=c AND code=p_code AND active;
  IF v_rate IS NULL THEN RAISE EXCEPTION 'Tax code % not found', p_code USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c;
  RETURN round(coalesce(p_base,0) * v_rate / 100.0, v_dec);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_calc_tax(uuid,uuid,text,numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_calc_tax(uuid,uuid,text,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_tax_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'tax.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Tax access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'company_country', (SELECT country_code FROM bmk.company_settings WHERE company_id=c),
    'can_manage', bmk.journal_actor(t,c,NULL,'tax.manage') IS NOT NULL,
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active),'[]'::jsonb),
    'codes', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'kind',x.kind,'rate',x.rate_percent::text,'country',x.country_code,'account_id',x.account_id) ORDER BY x.code) FROM bmk.tax_codes x WHERE x.tenant_id=t AND x.company_id=c AND x.active),'[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_tax_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_tax_workspace(uuid,uuid) TO authenticated;
