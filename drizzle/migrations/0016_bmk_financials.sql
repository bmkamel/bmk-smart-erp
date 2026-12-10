-- Financial statements + trial balance from the GL (foundation gap P0). Computes period account
-- balances from POSTED journal lines, classified by account_category, and assembles an Income
-- Statement and a Balance Sheet (current-period result folded into equity so the sheet balances),
-- plus a trial balance. All read-only, with per-account lines for drill-down. Ties to the GL.

-- Period balances per leaf account (debit/credit totals + signed balance by normal side).
CREATE OR REPLACE FUNCTION public.bmk_trial_balance_report(t uuid, c uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN (
    WITH b AS (
      SELECT a.id, a.code, a.name, a.account_category AS cat,
             coalesce(sum(jl.debit),0) AS dr, coalesce(sum(jl.credit),0) AS cr
      FROM bmk.chart_of_accounts a
      LEFT JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
      LEFT JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
      WHERE a.tenant_id=t AND a.company_id=c
      GROUP BY a.id, a.code, a.name, a.account_category
    )
    SELECT jsonb_build_object(
      'from', p_from, 'to', p_to,
      'total_debit', (SELECT coalesce(sum(dr),0) FROM b),
      'total_credit', (SELECT coalesce(sum(cr),0) FROM b),
      'balanced', (SELECT coalesce(sum(dr),0)=coalesce(sum(cr),0) FROM b),
      'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'name',name,'category',cat,
                 'debit',dr::text,'credit',cr::text,'balance',(dr-cr)::text) ORDER BY code)
                 FROM b WHERE dr<>0 OR cr<>0), '[]'::jsonb))
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_trial_balance_report(uuid,uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_trial_balance_report(uuid,uuid,date,date) TO authenticated;

-- Income statement + balance sheet for a period.
CREATE OR REPLACE FUNCTION public.bmk_financial_statements(t uuid, c uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
        v_rev numeric; v_exp numeric; v_net numeric; v_assets numeric; v_liab numeric; v_eq numeric;
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  WITH b AS (
    SELECT a.account_category AS cat, coalesce(sum(jl.debit-jl.credit),0) AS bal
    FROM bmk.chart_of_accounts a
    LEFT JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
    LEFT JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
    WHERE a.tenant_id=t AND a.company_id=c GROUP BY a.account_category
  )
  SELECT coalesce(-(SELECT bal FROM b WHERE cat='REVENUE'),0),
         coalesce((SELECT bal FROM b WHERE cat='EXPENSE'),0),
         coalesce((SELECT bal FROM b WHERE cat='ASSET'),0),
         coalesce(-(SELECT bal FROM b WHERE cat='LIABILITY'),0),
         coalesce(-(SELECT bal FROM b WHERE cat='EQUITY'),0)
    INTO v_rev, v_exp, v_assets, v_liab, v_eq;
  v_net := v_rev - v_exp;   -- revenue has credit (negative debit-credit), expense debit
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
      'equity_before_result', v_eq::text, 'result', v_net::text, 'equity_total', (v_eq+v_net)::text,
      'balanced', (v_assets = v_liab + v_eq + v_net),
      'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('code',q.code,'name',q.name,'category',q.cat,'balance',q.bal::text) ORDER BY q.code) FROM (
          SELECT a.code, a.name, a.account_category AS cat,
            CASE WHEN a.account_category='ASSET' THEN sum(jl.debit-jl.credit) ELSE sum(jl.credit-jl.debit) END AS bal
          FROM bmk.chart_of_accounts a JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
          JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
          WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('ASSET','LIABILITY','EQUITY')
          GROUP BY a.id,a.code,a.name,a.account_category) q),'[]'::jsonb)));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_financial_statements(uuid,uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_financial_statements(uuid,uuid,date,date) TO authenticated;
