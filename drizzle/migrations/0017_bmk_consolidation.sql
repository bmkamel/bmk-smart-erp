-- Group consolidation + one consolidated trial balance (foundation gap P0; owner request).
-- Sums each company's account-category balances, translated from the company's functional currency
-- into the group presentation currency, across the companies of a group. Per-company breakdown kept.
-- (Intercompany elimination is a later layer; flagged, not yet applied.)

-- latest rate from->to on/before a date, looked up tenant-wide; 1 when from=to; NULL if unknown
CREATE OR REPLACE FUNCTION bmk.fx_rate(t uuid, p_from text, p_to text, p_as_of date)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT CASE WHEN p_from = p_to THEN 1::numeric ELSE (
    SELECT rate FROM bmk.exchange_rates
    WHERE tenant_id=t AND from_code=p_from AND to_code=p_to AND rate_date <= p_as_of
    ORDER BY rate_date DESC LIMIT 1) END
$fn$;
GRANT EXECUTE ON FUNCTION bmk.fx_rate(uuid,text,text,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_group_consolidated_tb(t uuid, p_group_id uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_pres text; v_co record; v_rate numeric;
        v_assets numeric:=0; v_liab numeric:=0; v_eq numeric:=0; v_rev numeric:=0; v_exp numeric:=0;
        v_companies jsonb := '[]'::jsonb; v_unconv jsonb := '[]'::jsonb;
        a numeric; l numeric; e numeric; r numeric; x numeric;
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)) THEN RAISE EXCEPTION 'Group access denied' USING errcode='42501'; END IF;
  SELECT presentation_currency INTO v_pres FROM bmk.tenant_settings WHERE tenant_id=t;
  IF v_pres IS NULL THEN SELECT base_currency INTO v_pres FROM bmk.companies WHERE tenant_id=t AND group_id=p_group_id ORDER BY name LIMIT 1; END IF;
  FOR v_co IN SELECT id, code, name, base_currency FROM bmk.companies WHERE tenant_id=t AND group_id=p_group_id LOOP
    SELECT
      coalesce(sum(CASE WHEN a2.account_category='ASSET' THEN jl.debit-jl.credit END),0),
      coalesce(sum(CASE WHEN a2.account_category='LIABILITY' THEN jl.credit-jl.debit END),0),
      coalesce(sum(CASE WHEN a2.account_category='EQUITY' THEN jl.credit-jl.debit END),0),
      coalesce(sum(CASE WHEN a2.account_category='REVENUE' THEN jl.credit-jl.debit END),0),
      coalesce(sum(CASE WHEN a2.account_category='EXPENSE' THEN jl.debit-jl.credit END),0)
      INTO a,l,e,r,x
    FROM bmk.chart_of_accounts a2
    JOIN bmk.journal_lines jl ON jl.account_id=a2.id AND jl.tenant_id=t AND jl.company_id=v_co.id
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
    WHERE a2.tenant_id=t AND a2.company_id=v_co.id;
    v_rate := bmk.fx_rate(t, v_co.base_currency, v_pres, p_to);
    IF v_rate IS NULL THEN v_rate := 1; v_unconv := v_unconv || to_jsonb(v_co.code); END IF;
    v_assets:=v_assets+a*v_rate; v_liab:=v_liab+l*v_rate; v_eq:=v_eq+e*v_rate; v_rev:=v_rev+r*v_rate; v_exp:=v_exp+x*v_rate;
    v_companies := v_companies || jsonb_build_object('code',v_co.code,'name',v_co.name,'currency',v_co.base_currency,'rate',v_rate::text,
      'assets',(a*v_rate)::text,'liabilities',(l*v_rate)::text,'equity',(e*v_rate)::text,'revenue',(r*v_rate)::text,'expense',(x*v_rate)::text);
  END LOOP;
  RETURN jsonb_build_object('presentation_currency',v_pres,'from',p_from,'to',p_to,
    'assets',v_assets::text,'liabilities',v_liab::text,'equity',v_eq::text,'revenue',v_rev::text,'expense',v_exp::text,
    'net_income',(v_rev-v_exp)::text,
    'balanced',(v_assets = v_liab + v_eq + (v_rev-v_exp)),
    'companies',v_companies,'unconverted',v_unconv,'intercompany_eliminated',false);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_group_consolidated_tb(uuid,uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_group_consolidated_tb(uuid,uuid,date,date) TO authenticated;
