-- ===== 0035 — Cost allocations / distribution =====
-- Distribute a cost pool (an account balance, optionally a source cost center) across target cost centers
-- by fixed percentages, posting a balanced journal on the same account (nets to zero on the account,
-- moving cost between cost centers). Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.allocation_rules (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL,
  source_account_id uuid NOT NULL, source_cost_center_id uuid,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code));
ALTER TABLE bmk.allocation_rules ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.allocation_targets (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL, target_cost_center_id uuid NOT NULL, pct numeric NOT NULL,
  UNIQUE (rule_id, target_cost_center_id));
ALTER TABLE bmk.allocation_targets ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.allocation_runs (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id uuid NOT NULL, period_id uuid NOT NULL,
  run_date date NOT NULL, amount numeric, journal_id uuid,
  UNIQUE (rule_id, period_id));
ALTER TABLE bmk.allocation_runs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bmk_save_allocation(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_source_account uuid, p_source_cc uuid, p_targets jsonb, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_sum numeric; x jsonb; BEGIN
  IF NOT bmk.can_admin_company(auth.uid(),t,c) AND bmk.journal_actor(t,c,NULL,'ledger.read') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT coalesce(sum((x->>'pct')::numeric),0) INTO v_sum FROM jsonb_array_elements(coalesce(p_targets,'[]'::jsonb)) x;
  IF round(v_sum,6) <> 100 THEN RAISE EXCEPTION 'Target percentages must sum to 100 (got %)', v_sum USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.allocation_rules(tenant_id,company_id,code,name,source_account_id,source_cost_center_id,active) VALUES (t,c,p_code,p_name,p_source_account,p_source_cc,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.allocation_rules SET code=p_code,name=p_name,source_account_id=p_source_account,source_cost_center_id=p_source_cc,active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Allocation rule not found' USING errcode='42501'; END IF;
  END IF;
  DELETE FROM bmk.allocation_targets WHERE rule_id=v_id;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_targets,'[]'::jsonb)) LOOP
    INSERT INTO bmk.allocation_targets(tenant_id,company_id,rule_id,target_cost_center_id,pct) VALUES (t,c,v_id,(x->>'target_cost_center_id')::uuid,(x->>'pct')::numeric);
  END LOOP;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_allocation(uuid,uuid,uuid,text,text,uuid,uuid,jsonb,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_allocation(uuid,uuid,uuid,text,text,uuid,uuid,jsonb,boolean) TO authenticated;

-- Run an allocation for a period: pool = net (debit-credit) on the source account (+ optional source CC) for the period;
-- credit the source (removing it from the source CC) and debit each target CC on the same account by pct.
CREATE OR REPLACE FUNCTION public.bmk_run_allocation(t uuid, c uuid, p_rule uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); r bmk.allocation_rules%rowtype; v_pstart date; v_pend date; v_pool numeric; v_dec int; v_j uuid := gen_random_uuid(); v_line int := 0; v_alloc numeric; v_running numeric := 0; tg record; v_n int; v_i int := 0; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO r FROM bmk.allocation_rules WHERE id=p_rule AND tenant_id=t AND company_id=c AND active;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Allocation rule not found' USING errcode='22023'; END IF;
  SELECT starts_on, ends_on INTO v_pstart, v_pend FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_pend IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.allocation_runs WHERE rule_id=p_rule AND period_id=p_period_id) THEN RAISE EXCEPTION 'Already allocated for this period' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  SELECT coalesce(sum(jl.debit-jl.credit),0) INTO v_pool
    FROM bmk.journal_lines jl JOIN bmk.journal_entries je ON je.id=jl.journal_id
    WHERE jl.tenant_id=t AND jl.company_id=c AND jl.account_id=r.source_account_id AND je.status='POSTED' AND je.entry_date BETWEEN v_pstart AND v_pend
      AND (r.source_cost_center_id IS NULL OR jl.cost_center_id=r.source_cost_center_id);
  IF v_pool = 0 THEN RAISE EXCEPTION 'Nothing to allocate (pool is zero)' USING errcode='22023'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,v_j,NULL,p_period_id,v_pend,'Allocation '||r.code,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now());
  -- remove pool from source cost center (credit if pool is a debit balance)
  v_line := v_line+1;
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id)
    VALUES (t,c,v_j,v_line,r.source_account_id, CASE WHEN v_pool<0 THEN -v_pool ELSE 0 END, CASE WHEN v_pool>0 THEN v_pool ELSE 0 END, r.source_cost_center_id);
  SELECT count(*) INTO v_n FROM bmk.allocation_targets WHERE rule_id=p_rule;
  FOR tg IN SELECT * FROM bmk.allocation_targets WHERE rule_id=p_rule ORDER BY target_cost_center_id LOOP
    v_i := v_i+1;
    IF v_i = v_n THEN v_alloc := v_pool - v_running;  -- last target absorbs rounding
    ELSE v_alloc := round(v_pool * tg.pct/100.0, v_dec); v_running := v_running + v_alloc; END IF;
    v_line := v_line+1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id)
      VALUES (t,c,v_j,v_line,r.source_account_id, CASE WHEN v_alloc>0 THEN v_alloc ELSE 0 END, CASE WHEN v_alloc<0 THEN -v_alloc ELSE 0 END, tg.target_cost_center_id);
  END LOOP;
  INSERT INTO bmk.allocation_runs(tenant_id,company_id,rule_id,period_id,run_date,amount,journal_id) VALUES (t,c,p_rule,p_period_id,v_pend,v_pool,v_j);
  RETURN jsonb_build_object('journal_id', v_j, 'pool', v_pool::text, 'targets', v_n);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_run_allocation(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_run_allocation(uuid,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_allocation_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'rules', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'name',r.name,'source_account_id',r.source_account_id,'source_cost_center_id',r.source_cost_center_id,'active',r.active,
        'targets', coalesce((SELECT jsonb_agg(jsonb_build_object('target_cost_center_id',g.target_cost_center_id,'pct',g.pct::text) ORDER BY g.target_cost_center_id) FROM bmk.allocation_targets g WHERE g.rule_id=r.id),'[]'::jsonb)) ORDER BY r.code) FROM bmk.allocation_rules r WHERE r.tenant_id=t AND r.company_id=c), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_allocation_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_allocation_workspace(uuid,uuid) TO authenticated;
