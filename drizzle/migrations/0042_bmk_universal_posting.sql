-- ===== 0042 — Universal posting primitive (FIN-001, step 1) =====
-- A single canonical balanced-posting function that enforces the core accounting controls in ONE place:
-- double-entry balance, open-period lock, currency-precision tolerance, non-empty/non-zero, atomic insert
-- of entry + lines as POSTED, and an audit_events record. Operational modules that currently build POSTED
-- journals inline should route through this. This step adds the primitive and migrates two auto-posting
-- paths (recurring journals, cost allocations) onto it as proof. Additive & idempotent.
-- Account postable-leaf validation remains enforced by the existing journal_lines trigger.

CREATE OR REPLACE FUNCTION bmk.post_balanced_journal(
  p_t uuid, p_c uuid, p_b uuid, p_period uuid, p_date date, p_desc text,
  p_actor uuid, p_entity_type text, p_entity_id uuid, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_j uuid := gen_random_uuid(); v_end date; v_dec int; v_sd numeric; v_sc numeric; x jsonb; v_line int := 0; BEGIN
  IF p_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT ends_on INTO v_end FROM bmk.fiscal_periods WHERE id=p_period AND tenant_id=p_t AND company_id=p_c AND is_open;
  IF v_end IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  IF p_lines IS NULL OR jsonb_array_length(p_lines) = 0 THEN RAISE EXCEPTION 'Journal has no lines' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=p_c;
  v_dec := coalesce(v_dec,2);
  SELECT coalesce(sum((e->>'debit')::numeric),0), coalesce(sum((e->>'credit')::numeric),0)
    INTO v_sd, v_sc FROM jsonb_array_elements(p_lines) e;
  IF round(v_sd, v_dec) <> round(v_sc, v_dec) THEN
    RAISE EXCEPTION 'Journal not balanced (debit % <> credit %)', round(v_sd,v_dec), round(v_sc,v_dec) USING errcode='22023';
  END IF;
  IF round(v_sd, v_dec) = 0 THEN RAISE EXCEPTION 'Journal total is zero' USING errcode='22023'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (p_t,p_c,v_j,p_b,p_period,p_date,coalesce(p_desc,'Journal'),p_actor,now(),'POSTED',gen_random_uuid(),p_actor,p_actor,now());
  FOR x IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_line := v_line+1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment)
      VALUES (p_t,p_c,v_j,v_line,(x->>'account_id')::uuid, coalesce((x->>'debit')::numeric,0), coalesce((x->>'credit')::numeric,0),
              (x->>'cost_center_id')::uuid, (x->>'profit_center_id')::uuid, nullif(x->>'segment',''));
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (p_t,p_c,p_b,p_actor,'journal.post', coalesce(p_entity_type,'journal'), coalesce(p_entity_id,v_j), gen_random_uuid(), now());
  RETURN v_j;
END $fn$;
REVOKE EXECUTE ON FUNCTION bmk.post_balanced_journal(uuid,uuid,uuid,uuid,date,text,uuid,text,uuid,jsonb) FROM public, anon;

-- Retrofit: recurring journal generation now posts through the primitive.
CREATE OR REPLACE FUNCTION public.bmk_run_recurring(t uuid, c uuid, p_recurring uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); r bmk.recurring_journals%rowtype; v_end date; v_j uuid; v_adv interval; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO r FROM bmk.recurring_journals WHERE id=p_recurring AND tenant_id=t AND company_id=c AND active; IF r.id IS NULL THEN RAISE EXCEPTION 'Recurring journal not found' USING errcode='22023'; END IF;
  SELECT ends_on INTO v_end FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open; IF v_end IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.recurring_runs WHERE recurring_id=p_recurring AND period_id=p_period_id) THEN RAISE EXCEPTION 'Already generated for this period' USING errcode='22023'; END IF;
  v_j := bmk.post_balanced_journal(t,c,NULL,p_period_id,v_end,coalesce(r.description,'Recurring '||r.code),v_actor,'recurring_journal',p_recurring, r.template);
  INSERT INTO bmk.recurring_runs(tenant_id,company_id,recurring_id,period_id,run_date,journal_id) VALUES (t,c,p_recurring,p_period_id,v_end,v_j);
  v_adv := CASE r.frequency WHEN 'QUARTERLY' THEN '3 months' WHEN 'YEARLY' THEN '1 year' ELSE '1 month' END::interval;
  UPDATE bmk.recurring_journals SET next_run = coalesce(next_run, v_end) + v_adv WHERE id=p_recurring;
  RETURN jsonb_build_object('journal_id', v_j, 'lines', jsonb_array_length(r.template), 'next_run', (coalesce(r.next_run,v_end)+v_adv));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_run_recurring(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_run_recurring(uuid,uuid,uuid,uuid) TO authenticated;

-- Retrofit: cost allocation now posts through the primitive.
CREATE OR REPLACE FUNCTION public.bmk_run_allocation(t uuid, c uuid, p_rule uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); r bmk.allocation_rules%rowtype; v_pstart date; v_pend date; v_pool numeric; v_dec int; v_alloc numeric; v_running numeric := 0; tg record; v_n int; v_i int := 0; v_lines jsonb := '[]'::jsonb; v_j uuid; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO r FROM bmk.allocation_rules WHERE id=p_rule AND tenant_id=t AND company_id=c AND active; IF r.id IS NULL THEN RAISE EXCEPTION 'Allocation rule not found' USING errcode='22023'; END IF;
  SELECT starts_on, ends_on INTO v_pstart, v_pend FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open; IF v_pend IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.allocation_runs WHERE rule_id=p_rule AND period_id=p_period_id) THEN RAISE EXCEPTION 'Already allocated for this period' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  SELECT coalesce(sum(jl.debit-jl.credit),0) INTO v_pool FROM bmk.journal_lines jl JOIN bmk.journal_entries je ON je.id=jl.journal_id WHERE jl.tenant_id=t AND jl.company_id=c AND jl.account_id=r.source_account_id AND je.status='POSTED' AND je.entry_date BETWEEN v_pstart AND v_pend AND (r.source_cost_center_id IS NULL OR jl.cost_center_id=r.source_cost_center_id);
  IF v_pool = 0 THEN RAISE EXCEPTION 'Nothing to allocate (pool is zero)' USING errcode='22023'; END IF;
  -- remove pool from source cost center
  v_lines := v_lines || jsonb_build_object('account_id', r.source_account_id, 'debit', CASE WHEN v_pool<0 THEN -v_pool ELSE 0 END, 'credit', CASE WHEN v_pool>0 THEN v_pool ELSE 0 END, 'cost_center_id', r.source_cost_center_id);
  SELECT count(*) INTO v_n FROM bmk.allocation_targets WHERE rule_id=p_rule;
  FOR tg IN SELECT * FROM bmk.allocation_targets WHERE rule_id=p_rule ORDER BY target_cost_center_id LOOP
    v_i := v_i+1;
    IF v_i = v_n THEN v_alloc := v_pool - v_running; ELSE v_alloc := round(v_pool * tg.pct/100.0, v_dec); v_running := v_running + v_alloc; END IF;
    v_lines := v_lines || jsonb_build_object('account_id', r.source_account_id, 'debit', CASE WHEN v_alloc>0 THEN v_alloc ELSE 0 END, 'credit', CASE WHEN v_alloc<0 THEN -v_alloc ELSE 0 END, 'cost_center_id', tg.target_cost_center_id);
  END LOOP;
  v_j := bmk.post_balanced_journal(t,c,NULL,p_period_id,v_pend,'Allocation '||r.code,v_actor,'allocation_rule',p_rule, v_lines);
  INSERT INTO bmk.allocation_runs(tenant_id,company_id,rule_id,period_id,run_date,amount,journal_id) VALUES (t,c,p_rule,p_period_id,v_pend,v_pool,v_j);
  RETURN jsonb_build_object('journal_id', v_j, 'pool', v_pool::text, 'targets', v_n);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_run_allocation(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_run_allocation(uuid,uuid,uuid,uuid) TO authenticated;

-- BUG FIX (discovered during FIN-001 work): bmk_save_allocation (0035) declared "x jsonb" AND reused "x"
-- as a jsonb_array_elements alias in the pct-sum SELECT -> "column reference x is ambiguous" at runtime,
-- so the function failed for every call. Rename the aggregate alias to "el". Behaviour otherwise unchanged.
CREATE OR REPLACE FUNCTION public.bmk_save_allocation(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_source_account uuid, p_source_cc uuid, p_targets jsonb, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_sum numeric; x jsonb; BEGIN
  IF NOT bmk.can_admin_company(auth.uid(),t,c) AND bmk.journal_actor(t,c,NULL,'ledger.read') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT coalesce(sum((el->>'pct')::numeric),0) INTO v_sum FROM jsonb_array_elements(coalesce(p_targets,'[]'::jsonb)) el;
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
