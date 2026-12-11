-- ===== 0034 — Recurring / template journals =====
-- Reusable journal templates (balanced line sets) that generate a POSTED journal on demand for a period,
-- advancing next_run. Supports rent, depreciation-style accruals, standing provisions. Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.recurring_journals (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, description text,
  frequency text NOT NULL DEFAULT 'MONTHLY' CHECK (frequency IN ('MONTHLY','QUARTERLY','YEARLY')),
  next_run date,
  template jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{account_id,debit,credit,cost_center_id,profit_center_id,segment}]
  active boolean NOT NULL DEFAULT true,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code));
ALTER TABLE bmk.recurring_journals ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.recurring_runs (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recurring_id uuid NOT NULL, period_id uuid NOT NULL,
  run_date date NOT NULL, journal_id uuid,
  UNIQUE (recurring_id, period_id));
ALTER TABLE bmk.recurring_runs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bmk_save_recurring(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_desc text, p_frequency text, p_next_run date, p_template jsonb, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_d numeric; v_c numeric; BEGIN
  IF NOT bmk.can_admin_company(auth.uid(),t,c) AND bmk.journal_actor(t,c,NULL,'ledger.read') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT coalesce(sum((x->>'debit')::numeric),0), coalesce(sum((x->>'credit')::numeric),0) INTO v_d, v_c FROM jsonb_array_elements(coalesce(p_template,'[]'::jsonb)) x;
  IF round(v_d,6) <> round(v_c,6) THEN RAISE EXCEPTION 'Template not balanced (debit % <> credit %)', v_d, v_c USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.recurring_journals(tenant_id,company_id,code,name,description,frequency,next_run,template,active,created_by)
      VALUES (t,c,p_code,p_name,nullif(p_desc,''),coalesce(nullif(p_frequency,''),'MONTHLY'),p_next_run,coalesce(p_template,'[]'::jsonb),coalesce(p_active,true),auth.uid()) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.recurring_journals SET code=p_code,name=p_name,description=nullif(p_desc,''),frequency=coalesce(nullif(p_frequency,''),frequency),next_run=p_next_run,template=coalesce(p_template,template),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Recurring journal not found' USING errcode='42501'; END IF;
  END IF; RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_recurring(uuid,uuid,uuid,text,text,text,text,date,jsonb,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_recurring(uuid,uuid,uuid,text,text,text,text,date,jsonb,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_run_recurring(t uuid, c uuid, p_recurring uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); r bmk.recurring_journals%rowtype; v_end date; v_j uuid := gen_random_uuid(); v_line int := 0; x jsonb; v_adv interval; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO r FROM bmk.recurring_journals WHERE id=p_recurring AND tenant_id=t AND company_id=c AND active;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Recurring journal not found' USING errcode='22023'; END IF;
  SELECT ends_on INTO v_end FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_end IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.recurring_runs WHERE recurring_id=p_recurring AND period_id=p_period_id) THEN RAISE EXCEPTION 'Already generated for this period' USING errcode='22023'; END IF;
  IF jsonb_array_length(r.template) = 0 THEN RAISE EXCEPTION 'Empty template' USING errcode='22023'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,v_j,NULL,p_period_id,v_end,coalesce(r.description,'Recurring '||r.code),v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now());
  FOR x IN SELECT * FROM jsonb_array_elements(r.template) LOOP
    v_line := v_line+1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment)
      VALUES (t,c,v_j,v_line,(x->>'account_id')::uuid, coalesce((x->>'debit')::numeric,0), coalesce((x->>'credit')::numeric,0), (x->>'cost_center_id')::uuid, (x->>'profit_center_id')::uuid, nullif(x->>'segment',''));
  END LOOP;
  INSERT INTO bmk.recurring_runs(tenant_id,company_id,recurring_id,period_id,run_date,journal_id) VALUES (t,c,p_recurring,p_period_id,v_end,v_j);
  v_adv := CASE r.frequency WHEN 'QUARTERLY' THEN '3 months' WHEN 'YEARLY' THEN '1 year' ELSE '1 month' END::interval;
  UPDATE bmk.recurring_journals SET next_run = coalesce(next_run, v_end) + v_adv WHERE id=p_recurring;
  RETURN jsonb_build_object('journal_id', v_j, 'lines', v_line, 'next_run', (coalesce(r.next_run,v_end)+v_adv));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_run_recurring(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_run_recurring(uuid,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_recurring_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'recurring', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'name',r.name,'frequency',r.frequency,'next_run',r.next_run,'active',r.active,'lines',jsonb_array_length(r.template),'runs',(SELECT count(*) FROM bmk.recurring_runs rr WHERE rr.recurring_id=r.id)) ORDER BY r.code) FROM bmk.recurring_journals r WHERE r.tenant_id=t AND r.company_id=c), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_recurring_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_recurring_workspace(uuid,uuid) TO authenticated;
