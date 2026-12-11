-- ===== 0032 — Cash Flow Statement (indirect/contra classification) + Balance Sheet as-of fix =====
-- Adds cash-equivalent flagging + optional cash-flow section override on accounts, a rigorous cash flow
-- statement built from contra lines of cash-touching entries (exact reconciliation to the change in cash),
-- and corrects bmk_financial_statements so the balance sheet is cumulative as-of p_to (P&L stays period-based).
-- Additive & idempotent.

-- Account flags (nullable, guarded)
DO $$ BEGIN
  IF to_regclass('bmk.chart_of_accounts') IS NOT NULL THEN
    ALTER TABLE bmk.chart_of_accounts ADD COLUMN IF NOT EXISTS cash_equivalent boolean NOT NULL DEFAULT false;
    ALTER TABLE bmk.chart_of_accounts ADD COLUMN IF NOT EXISTS cash_flow_section text;
  END IF;
END $$;

-- Setter for account cash-flow flags
CREATE OR REPLACE FUNCTION public.bmk_set_account_cashflow(t uuid, c uuid, p_account uuid, p_cash_equivalent boolean, p_section text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF NOT bmk.can_admin_company(auth.uid(),t,c) AND bmk.journal_actor(t,c,NULL,'ledger.read') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_section IS NOT NULL AND p_section NOT IN ('OPERATING','INVESTING','FINANCING') THEN RAISE EXCEPTION 'Invalid cash flow section' USING errcode='22023'; END IF;
  UPDATE bmk.chart_of_accounts SET cash_equivalent=coalesce(p_cash_equivalent,cash_equivalent), cash_flow_section=p_section WHERE id=p_account AND tenant_id=t AND company_id=c;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_account_cashflow(uuid,uuid,uuid,boolean,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_account_cashflow(uuid,uuid,uuid,boolean,text) TO authenticated;

-- Cash Flow Statement: classify each non-cash line of a cash-touching posted entry by its section.
-- cash flow contribution of a non-cash line = -(debit-credit); sum over all = net change in cash (exact).
CREATE OR REPLACE FUNCTION public.bmk_cash_flow_statement(t uuid, c uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_open numeric; v_close numeric; v_net numeric; v_op numeric; v_inv numeric; v_fin numeric; BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  -- opening / closing cash (cumulative)
  SELECT coalesce(sum(jl.debit-jl.credit),0) INTO v_open FROM bmk.journal_lines jl JOIN bmk.chart_of_accounts a ON a.id=jl.account_id JOIN bmk.journal_entries je ON je.id=jl.journal_id
    WHERE jl.tenant_id=t AND jl.company_id=c AND a.cash_equivalent AND je.status='POSTED' AND je.entry_date < p_from;
  SELECT coalesce(sum(jl.debit-jl.credit),0) INTO v_close FROM bmk.journal_lines jl JOIN bmk.chart_of_accounts a ON a.id=jl.account_id JOIN bmk.journal_entries je ON je.id=jl.journal_id
    WHERE jl.tenant_id=t AND jl.company_id=c AND a.cash_equivalent AND je.status='POSTED' AND je.entry_date <= p_to;
  -- per-section contributions from contra lines of cash-touching entries in the period
  WITH cash_entries AS (
    SELECT DISTINCT jl.journal_id FROM bmk.journal_lines jl JOIN bmk.chart_of_accounts a ON a.id=jl.account_id JOIN bmk.journal_entries je ON je.id=jl.journal_id
      WHERE jl.tenant_id=t AND jl.company_id=c AND a.cash_equivalent AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
  ), contra AS (
    SELECT coalesce(a.cash_flow_section, CASE a.account_category WHEN 'REVENUE' THEN 'OPERATING' WHEN 'EXPENSE' THEN 'OPERATING' WHEN 'ASSET' THEN 'INVESTING' WHEN 'LIABILITY' THEN 'FINANCING' WHEN 'EQUITY' THEN 'FINANCING' ELSE 'OPERATING' END) AS section,
           -(jl.debit-jl.credit) AS cf
    FROM bmk.journal_lines jl JOIN bmk.chart_of_accounts a ON a.id=jl.account_id
    WHERE jl.journal_id IN (SELECT journal_id FROM cash_entries) AND NOT a.cash_equivalent AND jl.tenant_id=t AND jl.company_id=c
  )
  SELECT coalesce(sum(cf) FILTER (WHERE section='OPERATING'),0), coalesce(sum(cf) FILTER (WHERE section='INVESTING'),0), coalesce(sum(cf) FILTER (WHERE section='FINANCING'),0)
    INTO v_op, v_inv, v_fin FROM contra;
  v_net := v_op + v_inv + v_fin;
  RETURN jsonb_build_object('from',p_from,'to',p_to,
    'operating', v_op::text, 'investing', v_inv::text, 'financing', v_fin::text,
    'net_change', v_net::text, 'opening_cash', v_open::text, 'closing_cash', v_close::text,
    'reconciles', (round(v_open + v_net,6) = round(v_close,6)),
    'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('section',q.section,'code',q.code,'name',q.name,'amount',q.amt::text) ORDER BY q.section,q.code) FROM (
        SELECT coalesce(a.cash_flow_section, CASE a.account_category WHEN 'REVENUE' THEN 'OPERATING' WHEN 'EXPENSE' THEN 'OPERATING' WHEN 'ASSET' THEN 'INVESTING' WHEN 'LIABILITY' THEN 'FINANCING' WHEN 'EQUITY' THEN 'FINANCING' ELSE 'OPERATING' END) AS section,
               a.code, a.name, sum(-(jl.debit-jl.credit)) AS amt
        FROM bmk.journal_lines jl JOIN bmk.chart_of_accounts a ON a.id=jl.account_id
        WHERE jl.tenant_id=t AND jl.company_id=c AND NOT a.cash_equivalent
          AND jl.journal_id IN (SELECT DISTINCT jl2.journal_id FROM bmk.journal_lines jl2 JOIN bmk.chart_of_accounts a2 ON a2.id=jl2.account_id JOIN bmk.journal_entries je2 ON je2.id=jl2.journal_id WHERE jl2.tenant_id=t AND jl2.company_id=c AND a2.cash_equivalent AND je2.status='POSTED' AND je2.entry_date BETWEEN p_from AND p_to)
        GROUP BY a.id,a.code,a.name,section HAVING sum(-(jl.debit-jl.credit)) <> 0) q),'[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_cash_flow_statement(uuid,uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_cash_flow_statement(uuid,uuid,date,date) TO authenticated;

-- Corrected financial statements: income statement for the period, balance sheet cumulative as-of p_to.
CREATE OR REPLACE FUNCTION public.bmk_financial_statements(t uuid, c uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
        v_rev numeric; v_exp numeric; v_net numeric; v_assets numeric; v_liab numeric; v_eq numeric; v_retained numeric;
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  -- income statement: period p_from..p_to
  SELECT coalesce(sum(CASE WHEN a.account_category='REVENUE' THEN jl.credit-jl.debit ELSE 0 END),0),
         coalesce(sum(CASE WHEN a.account_category='EXPENSE' THEN jl.debit-jl.credit ELSE 0 END),0)
    INTO v_rev, v_exp
    FROM bmk.chart_of_accounts a JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
    WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('REVENUE','EXPENSE');
  v_net := v_rev - v_exp;
  -- balance sheet: cumulative up to p_to
  SELECT coalesce(sum(CASE WHEN a.account_category='ASSET' THEN jl.debit-jl.credit ELSE 0 END),0),
         coalesce(sum(CASE WHEN a.account_category='LIABILITY' THEN jl.credit-jl.debit ELSE 0 END),0),
         coalesce(sum(CASE WHEN a.account_category='EQUITY' THEN jl.credit-jl.debit ELSE 0 END),0)
    INTO v_assets, v_liab, v_eq
    FROM bmk.chart_of_accounts a JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date <= p_to
    WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('ASSET','LIABILITY','EQUITY');
  -- retained earnings to date = cumulative revenue-expense up to p_to (equity component)
  SELECT coalesce(sum(CASE WHEN a.account_category='REVENUE' THEN jl.credit-jl.debit WHEN a.account_category='EXPENSE' THEN -(jl.debit-jl.credit) ELSE 0 END),0)
    INTO v_retained
    FROM bmk.chart_of_accounts a JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date <= p_to
    WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('REVENUE','EXPENSE');
  RETURN jsonb_build_object(
    'from', p_from, 'to', p_to,
    'income_statement', jsonb_build_object('revenue', v_rev::text, 'expense', v_exp::text, 'net_income', v_net::text,
      'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('code',q.code,'name',q.name,'category',q.cat,'amount',q.amt::text) ORDER BY q.code) FROM (
          SELECT a.code, a.name, a.account_category AS cat,
            CASE WHEN a.account_category='REVENUE' THEN sum(jl.credit-jl.debit) ELSE sum(jl.debit-jl.credit) END AS amt
          FROM bmk.chart_of_accounts a JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
          JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
          WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('REVENUE','EXPENSE')
          GROUP BY a.id,a.code,a.name,a.account_category) q),'[]'::jsonb)),
    'balance_sheet', jsonb_build_object('assets', v_assets::text, 'liabilities', v_liab::text,
      'equity_contributed', v_eq::text, 'retained_earnings', v_retained::text, 'equity_total', (v_eq+v_retained)::text,
      'balanced', (round(v_assets,6) = round(v_liab + v_eq + v_retained,6)),
      'as_of', p_to,
      'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('code',q.code,'name',q.name,'category',q.cat,'balance',q.bal::text) ORDER BY q.code) FROM (
          SELECT a.code, a.name, a.account_category AS cat,
            CASE WHEN a.account_category='ASSET' THEN sum(jl.debit-jl.credit) ELSE sum(jl.credit-jl.debit) END AS bal
          FROM bmk.chart_of_accounts a JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
          JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date <= p_to
          WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('ASSET','LIABILITY','EQUITY')
          GROUP BY a.id,a.code,a.name,a.account_category) q),'[]'::jsonb)));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_financial_statements(uuid,uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_financial_statements(uuid,uuid,date,date) TO authenticated;
