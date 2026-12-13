-- Master data / reference on the canonical `bmk` schema: units of measure, payment
-- terms, tax codes, exchange rates. Tables are reachable only through the SECURITY
-- DEFINER RPCs below (authorized via bmk.journal_actor); clients never read bmk.* directly.

-- New permission codes + role mappings (idempotent).
INSERT INTO bmk.permissions(code) VALUES ('masterdata.read'),('masterdata.manage') ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code, permission_code) VALUES
  ('company_admin','masterdata.read'),('company_admin','masterdata.manage'),
  ('group_admin','masterdata.read'),('system_admin','masterdata.read'),('system_admin','masterdata.manage'),
  ('ledger_reader','masterdata.read')
ON CONFLICT (role_code, permission_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS bmk.units_of_measure (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS bmk.payment_terms (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, net_days integer NOT NULL DEFAULT 0 CHECK (net_days >= 0),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS bmk.tax_codes (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL,
  rate_percent numeric(9,4) NOT NULL DEFAULT 0 CHECK (rate_percent >= 0),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS bmk.exchange_rates (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_code text NOT NULL, to_code text NOT NULL, rate_date date NOT NULL,
  rate numeric(20,10) NOT NULL CHECK (rate > 0),
  UNIQUE (company_id, from_code, to_code, rate_date),
  CHECK (from_code <> to_code)
);
ALTER TABLE bmk.units_of_measure ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.payment_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.tax_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.exchange_rates ENABLE ROW LEVEL SECURITY;

-- Workspace read: returns reference lists + whether the caller can manage them.
CREATE OR REPLACE FUNCTION public.bmk_masterdata_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'masterdata.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'masterdata.manage');
BEGIN
  IF coalesce(v_reader, v_manager) IS NULL THEN RAISE EXCEPTION 'Master data access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL,
    'units', coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'code',u.code,'name',u.name,'active',u.active) ORDER BY u.code)
      FROM bmk.units_of_measure u WHERE u.tenant_id=t AND u.company_id=c), '[]'::jsonb),
    'payment_terms', coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'code',p.code,'name',p.name,'net_days',p.net_days,'active',p.active) ORDER BY p.code)
      FROM bmk.payment_terms p WHERE p.tenant_id=t AND p.company_id=c), '[]'::jsonb),
    'tax_codes', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'rate_percent',x.rate_percent::text,'active',x.active) ORDER BY x.code)
      FROM bmk.tax_codes x WHERE x.tenant_id=t AND x.company_id=c), '[]'::jsonb),
    'exchange_rates', coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'from_code',e.from_code,'to_code',e.to_code,'rate_date',e.rate_date,'rate',e.rate::text) ORDER BY e.rate_date DESC, e.from_code)
      FROM bmk.exchange_rates e WHERE e.tenant_id=t AND e.company_id=c), '[]'::jsonb),
    'currencies', coalesce((SELECT jsonb_agg(jsonb_build_object('code',k.code,'decimals',k.decimals) ORDER BY k.code) FROM bmk.currencies k), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_masterdata_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_masterdata_workspace(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_unit(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, NULL, 'masterdata.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.units_of_measure(tenant_id,company_id,id,code,name,active)
      VALUES (t,c,gen_random_uuid(),p_code,p_name,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.units_of_measure SET code=p_code, name=p_name, active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'masterdata.unit.save','unit',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_unit(uuid,uuid,uuid,text,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_unit(uuid,uuid,uuid,text,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_payment_term(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_net_days integer, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, NULL, 'masterdata.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.payment_terms(tenant_id,company_id,id,code,name,net_days,active)
      VALUES (t,c,gen_random_uuid(),p_code,p_name,coalesce(p_net_days,0),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.payment_terms SET code=p_code, name=p_name, net_days=coalesce(p_net_days,0), active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'masterdata.payment_term.save','payment_term',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_payment_term(uuid,uuid,uuid,text,text,integer,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_payment_term(uuid,uuid,uuid,text,text,integer,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_tax_code(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_rate numeric, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, NULL, 'masterdata.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.tax_codes(tenant_id,company_id,id,code,name,rate_percent,active)
      VALUES (t,c,gen_random_uuid(),p_code,p_name,coalesce(p_rate,0),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.tax_codes SET code=p_code, name=p_name, rate_percent=coalesce(p_rate,0), active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'masterdata.tax_code.save','tax_code',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_tax_code(uuid,uuid,uuid,text,text,numeric,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_tax_code(uuid,uuid,uuid,text,text,numeric,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_exchange_rate(t uuid, c uuid, p_from text, p_to text, p_date date, p_rate numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, NULL, 'masterdata.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  INSERT INTO bmk.exchange_rates(tenant_id,company_id,id,from_code,to_code,rate_date,rate)
    VALUES (t,c,gen_random_uuid(),upper(p_from),upper(p_to),p_date,p_rate)
  ON CONFLICT (company_id, from_code, to_code, rate_date) DO UPDATE SET rate=excluded.rate
  RETURNING id INTO v_id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'masterdata.exchange_rate.save','exchange_rate',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_exchange_rate(uuid,uuid,text,text,date,numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_exchange_rate(uuid,uuid,text,text,date,numeric) TO authenticated;
