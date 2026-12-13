-- ===== 0043 — Posting unification: assets + leases via the universal primitive (FIN-001, step 2) =====
-- Routes the remaining auto-posting paths through bmk.post_balanced_journal (0042): asset depreciation,
-- asset disposal, and IFRS 16 lease period posting. Benefits: a single balance/period/precision chokepoint
-- and — new for these paths — an audit_events record per posting. Business logic (schedules, asset/lease
-- state, run records) is unchanged. Additive & idempotent.

-- ---- Depreciation: one balanced journal for the period, posted via the primitive ----
CREATE OR REPLACE FUNCTION public.bmk_run_depreciation(t uuid, c uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); v_pend date; a record; v_dec int; v_amt numeric; v_remaining numeric; v_j uuid; v_total numeric := 0; v_count int := 0; v_lines jsonb := '[]'::jsonb; v_runs jsonb := '[]'::jsonb; r jsonb; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  SELECT ends_on INTO v_pend FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_pend IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  FOR a IN SELECT fa.*, ac.depr_expense_account_id exp_acct, ac.accum_depr_account_id accum_acct FROM bmk.fixed_assets fa JOIN bmk.asset_categories ac ON ac.id=fa.category_id WHERE fa.tenant_id=t AND fa.company_id=c AND fa.status='ACTIVE' AND fa.acquisition_date <= v_pend AND ac.depr_expense_account_id IS NOT NULL AND ac.accum_depr_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.depreciation_runs dr WHERE dr.asset_id=fa.id AND dr.period_id=p_period_id) LOOP
    v_remaining := a.cost - a.salvage_value - a.accumulated_depreciation;
    IF v_remaining <= 0 THEN UPDATE bmk.fixed_assets SET status='FULLY_DEPRECIATED' WHERE id=a.id; CONTINUE; END IF;
    IF a.method='DECLINING' THEN v_amt := round((a.cost - a.accumulated_depreciation) * (1.0/greatest(a.useful_life_months,1)) * 2, v_dec);
    ELSE v_amt := round((a.cost - a.salvage_value) / greatest(a.useful_life_months,1), v_dec); END IF;
    IF v_amt > v_remaining THEN v_amt := v_remaining; END IF;
    IF v_amt <= 0 THEN CONTINUE; END IF;
    v_lines := v_lines || jsonb_build_object('account_id',a.exp_acct,'debit',v_amt,'credit',0,'cost_center_id',a.cost_center_id,'profit_center_id',a.profit_center_id,'segment',a.segment)
                        || jsonb_build_object('account_id',a.accum_acct,'debit',0,'credit',v_amt,'cost_center_id',a.cost_center_id,'profit_center_id',a.profit_center_id,'segment',a.segment);
    v_runs := v_runs || jsonb_build_object('asset_id',a.id,'amount',v_amt);
    UPDATE bmk.fixed_assets SET accumulated_depreciation=accumulated_depreciation+v_amt, status=CASE WHEN (a.cost - a.salvage_value - a.accumulated_depreciation - v_amt) <= 0 THEN 'FULLY_DEPRECIATED' ELSE 'ACTIVE' END WHERE id=a.id;
    v_total := v_total+v_amt; v_count := v_count+1;
  END LOOP;
  IF v_count = 0 THEN RETURN jsonb_build_object('assets_depreciated', 0, 'total_amount', '0', 'journal_id', NULL); END IF;
  v_j := bmk.post_balanced_journal(t,c,NULL,p_period_id,v_pend,'Depreciation',v_actor,'depreciation_run',NULL,v_lines);
  FOR r IN SELECT * FROM jsonb_array_elements(v_runs) LOOP
    INSERT INTO bmk.depreciation_runs(tenant_id,company_id,asset_id,period_id,run_date,amount,journal_id) VALUES (t,c,(r->>'asset_id')::uuid,p_period_id,v_pend,(r->>'amount')::numeric,v_j);
  END LOOP;
  RETURN jsonb_build_object('assets_depreciated', v_count, 'total_amount', v_total::text, 'journal_id', v_j);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_run_depreciation(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_run_depreciation(uuid,uuid,uuid) TO authenticated;

-- ---- Disposal via the primitive ----
CREATE OR REPLACE FUNCTION public.bmk_dispose_asset(t uuid, c uuid, p_asset_id uuid, p_date date, p_proceeds numeric, p_cash_account uuid, p_gain_loss_account uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); a record; v_nbv numeric; v_gl numeric; v_j uuid; v_end date; v_lines jsonb := '[]'::jsonb; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  SELECT fa.*, ac.asset_account_id, ac.accum_depr_account_id INTO a FROM bmk.fixed_assets fa JOIN bmk.asset_categories ac ON ac.id=fa.category_id WHERE fa.id=p_asset_id AND fa.tenant_id=t AND fa.company_id=c AND fa.status<>'DISPOSED';
  IF a.id IS NULL THEN RAISE EXCEPTION 'Asset not found or already disposed' USING errcode='22023'; END IF;
  SELECT ends_on INTO v_end FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_end IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  v_nbv := a.cost - a.accumulated_depreciation; v_gl := coalesce(p_proceeds,0) - v_nbv;
  IF a.accumulated_depreciation > 0 THEN v_lines := v_lines || jsonb_build_object('account_id',a.accum_depr_account_id,'debit',a.accumulated_depreciation,'credit',0); END IF;
  IF coalesce(p_proceeds,0) > 0 AND p_cash_account IS NOT NULL THEN v_lines := v_lines || jsonb_build_object('account_id',p_cash_account,'debit',p_proceeds,'credit',0); END IF;
  v_lines := v_lines || jsonb_build_object('account_id',a.asset_account_id,'debit',0,'credit',a.cost);
  IF v_gl <> 0 AND p_gain_loss_account IS NOT NULL THEN v_lines := v_lines || jsonb_build_object('account_id',p_gain_loss_account,'debit', CASE WHEN v_gl<0 THEN -v_gl ELSE 0 END,'credit', CASE WHEN v_gl>0 THEN v_gl ELSE 0 END); END IF;
  v_j := bmk.post_balanced_journal(t,c,NULL,p_period_id,p_date,'Asset disposal '||a.code,v_actor,'asset_disposal',p_asset_id,v_lines);
  UPDATE bmk.fixed_assets SET status='DISPOSED', disposed_date=p_date, disposal_proceeds=p_proceeds WHERE id=p_asset_id;
  RETURN jsonb_build_object('net_book_value', v_nbv::text, 'gain_loss', v_gl::text, 'journal_id', v_j);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid) TO authenticated;

-- ---- Lease period posting via the primitive ----
CREATE OR REPLACE FUNCTION public.bmk_post_lease_period(t uuid, c uuid, p_lease uuid, p_period_id uuid, p_cash_account uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); l bmk.leases%rowtype; v_end date; s bmk.lease_schedule%rowtype; v_j uuid; v_lines jsonb := '[]'::jsonb; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO l FROM bmk.leases WHERE id=p_lease AND tenant_id=t AND company_id=c AND status='ACTIVE';
  IF l.id IS NULL THEN RAISE EXCEPTION 'Lease not found' USING errcode='22023'; END IF;
  SELECT ends_on INTO v_end FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_end IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.lease_postings WHERE lease_id=p_lease AND period_id=p_period_id) THEN RAISE EXCEPTION 'Period already posted for this lease' USING errcode='22023'; END IF;
  SELECT * INTO s FROM bmk.lease_schedule ls WHERE ls.lease_id=p_lease AND NOT EXISTS (SELECT 1 FROM bmk.lease_postings lp WHERE lp.lease_id=p_lease AND lp.schedule_period_no=ls.period_no) ORDER BY ls.period_no LIMIT 1;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Lease fully posted' USING errcode='22023'; END IF;
  IF s.interest > 0 AND l.interest_expense_account_id IS NOT NULL THEN v_lines := v_lines || jsonb_build_object('account_id',l.interest_expense_account_id,'debit',s.interest,'credit',0,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment); END IF;
  IF s.principal <> 0 AND l.lease_liability_account_id IS NOT NULL THEN v_lines := v_lines || jsonb_build_object('account_id',l.lease_liability_account_id,'debit', CASE WHEN s.principal>0 THEN s.principal ELSE 0 END,'credit', CASE WHEN s.principal<0 THEN -s.principal ELSE 0 END,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment); END IF;
  IF s.payment > 0 AND p_cash_account IS NOT NULL THEN v_lines := v_lines || jsonb_build_object('account_id',p_cash_account,'debit',0,'credit',s.payment,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment); END IF;
  IF s.rou_amortization > 0 AND l.amortization_expense_account_id IS NOT NULL THEN v_lines := v_lines || jsonb_build_object('account_id',l.amortization_expense_account_id,'debit',s.rou_amortization,'credit',0,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment); END IF;
  IF s.rou_amortization > 0 AND l.rou_asset_account_id IS NOT NULL THEN v_lines := v_lines || jsonb_build_object('account_id',l.rou_asset_account_id,'debit',0,'credit',s.rou_amortization,'cost_center_id',l.cost_center_id,'profit_center_id',l.profit_center_id,'segment',l.segment); END IF;
  v_j := bmk.post_balanced_journal(t,c,NULL,p_period_id,v_end,'Lease '||l.code||' period '||s.period_no,v_actor,'lease_period',p_lease,v_lines);
  INSERT INTO bmk.lease_postings(tenant_id,company_id,lease_id,period_id,schedule_period_no,journal_id,interest,amortization) VALUES (t,c,p_lease,p_period_id,s.period_no,v_j,s.interest,s.rou_amortization);
  RETURN jsonb_build_object('period_no', s.period_no, 'interest', s.interest::text, 'principal', s.principal::text, 'amortization', s.rou_amortization::text, 'journal_id', v_j);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_lease_period(uuid,uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_lease_period(uuid,uuid,uuid,uuid,uuid) TO authenticated;
