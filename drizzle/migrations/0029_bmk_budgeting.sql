-- ===== 0029 — Budgeting & planning (budgets + budget-vs-actual) =====
-- General budgets per company/fiscal year with period- and dimension-level lines, plus a
-- budget-vs-actual variance report against posted GL actuals. Additive & idempotent.
-- Multilingual budget name via the translations model; dimensions mirror the Universal-Journal set.

CREATE TABLE IF NOT EXISTS bmk.budgets (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fiscal_year_id uuid NOT NULL,
  code text NOT NULL,
  name text NOT NULL,
  ledger_id uuid,
  version int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','ARCHIVED')),
  currency text,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, fiscal_year_id, code, version)
);
ALTER TABLE bmk.budgets ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.budget_lines (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  budget_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  period_id uuid,                 -- NULL = annual (unperiodized)
  cost_center_id uuid, profit_center_id uuid, segment text,
  amount numeric NOT NULL DEFAULT 0
);
ALTER TABLE bmk.budget_lines ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS budget_lines_budget_idx ON bmk.budget_lines(budget_id);
CREATE INDEX IF NOT EXISTS budget_lines_acct_idx ON bmk.budget_lines(tenant_id, company_id, account_id);

-- Create/replace a budget header + its lines in one call (group/company admin or ledger poster).
CREATE OR REPLACE FUNCTION public.bmk_save_budget(
  t uuid, c uuid, p_id uuid, p_fiscal_year_id uuid, p_code text, p_name text,
  p_name_ar text, p_name_en text, p_ledger_id uuid, p_status text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_id uuid; ln jsonb;
BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN
    RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.fiscal_years WHERE id=p_fiscal_year_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Fiscal year not found' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.budgets(tenant_id,company_id,fiscal_year_id,code,name,ledger_id,status,created_by)
      VALUES (t,c,p_fiscal_year_id,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),
              p_ledger_id,coalesce(nullif(p_status,''),'DRAFT'),v_actor)
      RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.budgets SET fiscal_year_id=p_fiscal_year_id,code=p_code,
      name=coalesce(nullif(p_name,''),name),ledger_id=p_ledger_id,status=coalesce(nullif(p_status,''),status)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Budget not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.budget_lines WHERE budget_id=v_id;
  END IF;
  PERFORM bmk.set_translations(t,'budget',v_id,'name',
    jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  FOR ln IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    INSERT INTO bmk.budget_lines(tenant_id,company_id,budget_id,account_id,period_id,
                                 cost_center_id,profit_center_id,segment,amount)
      VALUES (t,c,v_id,(ln->>'account_id')::uuid, nullif(ln->>'period_id','')::uuid,
              nullif(ln->>'cost_center_id','')::uuid, nullif(ln->>'profit_center_id','')::uuid,
              nullif(ln->>'segment',''), coalesce((ln->>'amount')::numeric,0));
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,coalesce(v_actor,auth.uid()),'budget.save','budget',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_budget(uuid,uuid,uuid,uuid,text,text,text,text,uuid,text,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_budget(uuid,uuid,uuid,uuid,text,text,text,text,uuid,text,jsonb) TO authenticated;

-- List budgets + accounts + periods for the budgeting screen.
CREATE OR REPLACE FUNCTION public.bmk_budget_workspace(t uuid, c uuid, p_fiscal_year_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'budgets', coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'code',b.code,'name',b.name,
        'fiscal_year_id',b.fiscal_year_id,'status',b.status,'version',b.version) ORDER BY b.code)
      FROM bmk.budgets b WHERE b.tenant_id=t AND b.company_id=c
        AND (p_fiscal_year_id IS NULL OR b.fiscal_year_id=p_fiscal_year_id)), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name,'category',a.account_category) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active
        AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',fp.id,'code',fp.code,'starts_on',fp.starts_on,'ends_on',fp.ends_on) ORDER BY fp.starts_on)
      FROM bmk.fiscal_periods fp WHERE fp.tenant_id=t AND fp.company_id=c AND (p_fiscal_year_id IS NULL OR fp.fiscal_year_id=p_fiscal_year_id)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_budget_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_budget_workspace(uuid,uuid,uuid) TO authenticated;

-- Budget vs actual: per account, budgeted amount vs posted actuals in [from,to] + variance + variance %.
CREATE OR REPLACE FUNCTION public.bmk_budget_vs_actual(t uuid, c uuid, p_budget_id uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN (
    WITH bud AS (
      SELECT bl.account_id, coalesce(sum(bl.amount),0) AS budget
      FROM bmk.budget_lines bl
      LEFT JOIN bmk.fiscal_periods fp ON fp.id = bl.period_id
      WHERE bl.budget_id=p_budget_id AND bl.tenant_id=t AND bl.company_id=c
        AND (bl.period_id IS NULL OR fp.starts_on <= p_to) AND (bl.period_id IS NULL OR fp.ends_on >= p_from)
      GROUP BY bl.account_id
    ),
    act AS (
      SELECT jl.account_id,
             coalesce(sum(CASE WHEN a.account_category IN ('REVENUE','LIABILITY','EQUITY')
                               THEN jl.credit-jl.debit ELSE jl.debit-jl.credit END),0) AS actual
      FROM bmk.journal_lines jl
      JOIN bmk.chart_of_accounts a ON a.id=jl.account_id
      JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
      WHERE jl.tenant_id=t AND jl.company_id=c
      GROUP BY jl.account_id
    ),
    merged AS (
      SELECT a.id, a.code, a.name, a.account_category AS cat,
             coalesce(b.budget,0) AS budget, coalesce(ac.actual,0) AS actual
      FROM bmk.chart_of_accounts a
      LEFT JOIN bud b ON b.account_id=a.id
      LEFT JOIN act ac ON ac.account_id=a.id
      WHERE a.tenant_id=t AND a.company_id=c AND (b.account_id IS NOT NULL OR ac.actual <> 0)
    )
    SELECT jsonb_build_object(
      'budget_id', p_budget_id, 'from', p_from, 'to', p_to,
      'total_budget', (SELECT coalesce(sum(budget),0) FROM merged),
      'total_actual', (SELECT coalesce(sum(actual),0) FROM merged),
      'lines', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'code',code,'name',name,'category',cat,
          'budget',budget::text,'actual',actual::text,
          'variance',(actual-budget)::text,
          'variance_pct', CASE WHEN budget=0 THEN NULL ELSE round((actual-budget)/abs(budget)*100,2)::text END)
        ORDER BY code) FROM merged), '[]'::jsonb))
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_budget_vs_actual(uuid,uuid,uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_budget_vs_actual(uuid,uuid,uuid,date,date) TO authenticated;
