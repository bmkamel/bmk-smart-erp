-- Business partners (customers & suppliers) on the canonical `bmk` schema, linked to
-- control accounts in bmk.chart_of_accounts and payment terms. RPC-only access.

INSERT INTO bmk.permissions(code) VALUES ('partners.read'),('partners.manage') ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code, permission_code) VALUES
  ('company_admin','partners.read'),('company_admin','partners.manage'),
  ('group_admin','partners.read'),('system_admin','partners.read'),('system_admin','partners.manage'),
  ('ledger_reader','partners.read')
ON CONFLICT (role_code, permission_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS bmk.customers (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL,
  tax_registration text,
  payment_term_id uuid,
  currency text,
  receivable_account_id uuid,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS bmk.suppliers (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL,
  tax_registration text,
  payment_term_id uuid,
  currency text,
  payable_account_id uuid,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
ALTER TABLE bmk.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.suppliers ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bmk_partners_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'partners.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'partners.manage');
BEGIN
  IF coalesce(v_reader, v_manager) IS NULL THEN RAISE EXCEPTION 'Partners access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL,
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,
        'tax_registration',x.tax_registration,'payment_term_id',x.payment_term_id,'currency',x.currency,
        'receivable_account_id',x.receivable_account_id,'active',x.active) ORDER BY x.code)
      FROM bmk.customers x WHERE x.tenant_id=t AND x.company_id=c), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,
        'tax_registration',x.tax_registration,'payment_term_id',x.payment_term_id,'currency',x.currency,
        'payable_account_id',x.payable_account_id,'active',x.active) ORDER BY x.code)
      FROM bmk.suppliers x WHERE x.tenant_id=t AND x.company_id=c), '[]'::jsonb),
    'payment_terms', coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'code',p.code,'name',p.name) ORDER BY p.code)
      FROM bmk.payment_terms p WHERE p.tenant_id=t AND p.company_id=c AND p.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb),
    'currencies', coalesce((SELECT jsonb_agg(jsonb_build_object('code',k.code) ORDER BY k.code) FROM bmk.currencies k), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_partners_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_partners_workspace(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_customer(
  t uuid, c uuid, p_id uuid, p_code text, p_name text, p_tax text,
  p_payment_term_id uuid, p_currency text, p_receivable_account_id uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, NULL, 'partners.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_payment_term_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.payment_terms WHERE id=p_payment_term_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid payment term' USING errcode='22023'; END IF;
  IF p_receivable_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_receivable_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid account' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.customers(tenant_id,company_id,id,code,name,tax_registration,payment_term_id,currency,receivable_account_id,active)
      VALUES (t,c,gen_random_uuid(),p_code,p_name,p_tax,p_payment_term_id,p_currency,p_receivable_account_id,coalesce(p_active,true))
      RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.customers SET code=p_code,name=p_name,tax_registration=p_tax,payment_term_id=p_payment_term_id,
      currency=p_currency,receivable_account_id=p_receivable_account_id,active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'partners.customer.save','customer',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_customer(uuid,uuid,uuid,text,text,text,uuid,text,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_customer(uuid,uuid,uuid,text,text,text,uuid,text,uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_supplier(
  t uuid, c uuid, p_id uuid, p_code text, p_name text, p_tax text,
  p_payment_term_id uuid, p_currency text, p_payable_account_id uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, NULL, 'partners.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_payment_term_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.payment_terms WHERE id=p_payment_term_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid payment term' USING errcode='22023'; END IF;
  IF p_payable_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_payable_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid account' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name,tax_registration,payment_term_id,currency,payable_account_id,active)
      VALUES (t,c,gen_random_uuid(),p_code,p_name,p_tax,p_payment_term_id,p_currency,p_payable_account_id,coalesce(p_active,true))
      RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.suppliers SET code=p_code,name=p_name,tax_registration=p_tax,payment_term_id=p_payment_term_id,
      currency=p_currency,payable_account_id=p_payable_account_id,active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'partners.supplier.save','supplier',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_supplier(uuid,uuid,uuid,text,text,text,uuid,text,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_supplier(uuid,uuid,uuid,text,text,text,uuid,text,uuid,boolean) TO authenticated;
