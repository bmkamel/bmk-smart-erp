-- ===== 0030 — Fixed Assets (register + depreciation + disposal) =====
-- Asset categories (with GL account mapping + method), the asset register, periodic depreciation that
-- posts to the GL, and disposal with gain/loss. IFRS/IAS 16 aligned. Additive & idempotent.
-- Depreciation and disposal post balanced journals through the normal GL (postable-leaf accounts),
-- carrying the asset's analytical dimensions. Multilingual asset name via the translations model.

CREATE TABLE IF NOT EXISTS bmk.asset_categories (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL,
  asset_account_id uuid, accum_depr_account_id uuid, depr_expense_account_id uuid,
  method text NOT NULL DEFAULT 'STRAIGHT_LINE' CHECK (method IN ('STRAIGHT_LINE','DECLINING')),
  useful_life_months int NOT NULL DEFAULT 60,
  salvage_pct numeric NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code));
ALTER TABLE bmk.asset_categories ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.fixed_assets (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL,
  code text NOT NULL, name text NOT NULL, display_code text,
  acquisition_date date NOT NULL,
  cost numeric NOT NULL, salvage_value numeric NOT NULL DEFAULT 0,
  useful_life_months int NOT NULL,
  method text NOT NULL DEFAULT 'STRAIGHT_LINE',
  accumulated_depreciation numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DISPOSED','FULLY_DEPRECIATED')),
  cost_center_id uuid, profit_center_id uuid, segment text,
  disposed_date date, disposal_proceeds numeric,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code));
ALTER TABLE bmk.fixed_assets ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.depreciation_runs (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL, period_id uuid NOT NULL,
  run_date date NOT NULL, amount numeric NOT NULL, journal_id uuid,
  UNIQUE (asset_id, period_id));
ALTER TABLE bmk.depreciation_runs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bmk_save_asset_category(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_asset_acct uuid, p_accum_acct uuid, p_expense_acct uuid, p_method text, p_useful_life_months int, p_salvage_pct numeric, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid; BEGIN
  IF NOT (bmk.can_admin_company(v_uid,t,c) OR bmk.journal_actor(t,c,NULL,'ledger.read') IS NOT NULL) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.asset_categories(tenant_id,company_id,code,name,asset_account_id,accum_depr_account_id,depr_expense_account_id,method,useful_life_months,salvage_pct,active) VALUES (t,c,p_code,p_name,p_asset_acct,p_accum_acct,p_expense_acct,coalesce(nullif(p_method,''),'STRAIGHT_LINE'),coalesce(nullif(p_useful_life_months,0),60),coalesce(p_salvage_pct,0),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.asset_categories SET code=p_code,name=p_name,asset_account_id=p_asset_acct,accum_depr_account_id=p_accum_acct,depr_expense_account_id=p_expense_acct,method=coalesce(nullif(p_method,''),method),useful_life_months=coalesce(nullif(p_useful_life_months,0),useful_life_months),salvage_pct=coalesce(p_salvage_pct,salvage_pct),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Category not found' USING errcode='42501'; END IF;
  END IF; RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_asset_category(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,int,numeric,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_asset_category(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,int,numeric,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_asset(t uuid, c uuid, p_id uuid, p_category_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_acq_date date, p_cost numeric, p_salvage numeric, p_useful_life_months int, p_cost_center uuid, p_profit_center uuid, p_segment text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_id uuid; v_cat bmk.asset_categories%rowtype; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO v_cat FROM bmk.asset_categories WHERE id=p_category_id AND tenant_id=t AND company_id=c;
  IF v_cat.id IS NULL THEN RAISE EXCEPTION 'Category not found' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.fixed_assets(tenant_id,company_id,category_id,code,name,acquisition_date,cost,salvage_value,useful_life_months,method,cost_center_id,profit_center_id,segment,created_by) VALUES (t,c,p_category_id,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),p_acq_date,p_cost,coalesce(p_salvage, round(p_cost*v_cat.salvage_pct/100.0,2)),coalesce(nullif(p_useful_life_months,0),v_cat.useful_life_months),v_cat.method,p_cost_center,p_profit_center,nullif(p_segment,''),v_actor) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'asset'); IF v_disp IS NOT NULL THEN UPDATE bmk.fixed_assets SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.fixed_assets SET category_id=p_category_id,code=p_code,name=coalesce(nullif(p_name,''),name),acquisition_date=p_acq_date,cost=p_cost,salvage_value=coalesce(p_salvage,salvage_value),useful_life_months=coalesce(nullif(p_useful_life_months,0),useful_life_months),cost_center_id=p_cost_center,profit_center_id=p_profit_center,segment=nullif(p_segment,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='ACTIVE' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Asset not found or not editable' USING errcode='42501'; END IF;
  END IF;
  PERFORM bmk.set_translations(t,'asset',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_asset(uuid,uuid,uuid,uuid,text,text,text,text,date,numeric,numeric,int,uuid,uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_asset(uuid,uuid,uuid,uuid,text,text,text,text,date,numeric,numeric,int,uuid,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_run_depreciation(t uuid, c uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); v_pend date; a record; v_dec int; v_amt numeric; v_remaining numeric; v_j uuid; v_line int := 0; v_total numeric := 0; v_count int := 0; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT ends_on INTO v_pend FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_pend IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c;
  v_j := gen_random_uuid();
  FOR a IN SELECT fa.*, ac.depr_expense_account_id exp_acct, ac.accum_depr_account_id accum_acct FROM bmk.fixed_assets fa JOIN bmk.asset_categories ac ON ac.id=fa.category_id WHERE fa.tenant_id=t AND fa.company_id=c AND fa.status='ACTIVE' AND fa.acquisition_date <= v_pend AND ac.depr_expense_account_id IS NOT NULL AND ac.accum_depr_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.depreciation_runs dr WHERE dr.asset_id=fa.id AND dr.period_id=p_period_id) LOOP
    v_remaining := a.cost - a.salvage_value - a.accumulated_depreciation;
    IF v_remaining <= 0 THEN UPDATE bmk.fixed_assets SET status='FULLY_DEPRECIATED' WHERE id=a.id; CONTINUE; END IF;
    IF a.method='DECLINING' THEN v_amt := round((a.cost - a.accumulated_depreciation) * (1.0/greatest(a.useful_life_months,1)) * 2, v_dec);
    ELSE v_amt := round((a.cost - a.salvage_value) / greatest(a.useful_life_months,1), v_dec); END IF;
    IF v_amt > v_remaining THEN v_amt := v_remaining; END IF;
    IF v_amt <= 0 THEN CONTINUE; END IF;
    IF v_count = 0 THEN INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at) VALUES (t,c,v_j,NULL,p_period_id,v_pend,'Depreciation',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()); END IF;
    v_line := v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,a.exp_acct,v_amt,0,a.cost_center_id,a.profit_center_id,a.segment);
    v_line := v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,a.accum_acct,0,v_amt,a.cost_center_id,a.profit_center_id,a.segment);
    INSERT INTO bmk.depreciation_runs(tenant_id,company_id,asset_id,period_id,run_date,amount,journal_id) VALUES (t,c,a.id,p_period_id,v_pend,v_amt,v_j);
    UPDATE bmk.fixed_assets SET accumulated_depreciation=accumulated_depreciation+v_amt, status=CASE WHEN (a.cost - a.salvage_value - a.accumulated_depreciation - v_amt) <= 0 THEN 'FULLY_DEPRECIATED' ELSE 'ACTIVE' END WHERE id=a.id;
    v_total := v_total+v_amt; v_count := v_count+1;
  END LOOP;
  RETURN jsonb_build_object('assets_depreciated', v_count, 'total_amount', v_total::text, 'journal_id', CASE WHEN v_count>0 THEN v_j ELSE NULL END);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_run_depreciation(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_run_depreciation(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_dispose_asset(t uuid, c uuid, p_asset_id uuid, p_date date, p_proceeds numeric, p_cash_account uuid, p_gain_loss_account uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); a record; v_nbv numeric; v_gl numeric; v_j uuid := gen_random_uuid(); v_line int := 0; v_end date; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT fa.*, ac.asset_account_id, ac.accum_depr_account_id INTO a FROM bmk.fixed_assets fa JOIN bmk.asset_categories ac ON ac.id=fa.category_id WHERE fa.id=p_asset_id AND fa.tenant_id=t AND fa.company_id=c AND fa.status<>'DISPOSED';
  IF a.id IS NULL THEN RAISE EXCEPTION 'Asset not found or already disposed' USING errcode='22023'; END IF;
  SELECT ends_on INTO v_end FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_end IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  v_nbv := a.cost - a.accumulated_depreciation; v_gl := coalesce(p_proceeds,0) - v_nbv;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at) VALUES (t,c,v_j,NULL,p_period_id,p_date,'Asset disposal',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now());
  IF a.accumulated_depreciation > 0 THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES (t,c,v_j,v_line,a.accum_depr_account_id,a.accumulated_depreciation,0); END IF;
  IF coalesce(p_proceeds,0) > 0 AND p_cash_account IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES (t,c,v_j,v_line,p_cash_account,p_proceeds,0); END IF;
  v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES (t,c,v_j,v_line,a.asset_account_id,0,a.cost);
  IF v_gl <> 0 AND p_gain_loss_account IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES (t,c,v_j,v_line,p_gain_loss_account, CASE WHEN v_gl<0 THEN -v_gl ELSE 0 END, CASE WHEN v_gl>0 THEN v_gl ELSE 0 END); END IF;
  UPDATE bmk.fixed_assets SET status='DISPOSED', disposed_date=p_date, disposal_proceeds=p_proceeds WHERE id=p_asset_id;
  RETURN jsonb_build_object('net_book_value', v_nbv::text, 'gain_loss', v_gl::text, 'journal_id', v_j);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_assets_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'categories', coalesce((SELECT jsonb_agg(jsonb_build_object('id',ac.id,'code',ac.code,'name',ac.name,'method',ac.method,'useful_life_months',ac.useful_life_months,'asset_account_id',ac.asset_account_id,'accum_depr_account_id',ac.accum_depr_account_id,'depr_expense_account_id',ac.depr_expense_account_id) ORDER BY ac.code) FROM bmk.asset_categories ac WHERE ac.tenant_id=t AND ac.company_id=c AND ac.active), '[]'::jsonb),
    'assets', coalesce((SELECT jsonb_agg(jsonb_build_object('id',fa.id,'code',fa.code,'display_code',fa.display_code,'name',fa.name,'category_id',fa.category_id,'acquisition_date',fa.acquisition_date,'cost',fa.cost::text,'accumulated_depreciation',fa.accumulated_depreciation::text,'nbv',(fa.cost-fa.accumulated_depreciation)::text,'status',fa.status) ORDER BY fa.code) FROM bmk.fixed_assets fa WHERE fa.tenant_id=t AND fa.company_id=c), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_assets_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_assets_workspace(uuid,uuid) TO authenticated;
