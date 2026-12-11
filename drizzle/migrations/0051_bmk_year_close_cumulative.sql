-- Correct future year closes for the cumulative GL reporting model.
-- Existing historical brought-forward journals require a separate reviewed correction.
ALTER TABLE bmk.fiscal_years ADD COLUMN IF NOT EXISTS close_journal_id uuid;

CREATE OR REPLACE FUNCTION public.bmk_close_fiscal_year(
  t uuid, c uuid, p_fiscal_year_id uuid, p_retained_earnings_account_id uuid, p_next_fiscal_year_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.post');
  v_ends date; v_closed boolean; v_last_period uuid; v_last_open boolean;
  v_next_start date; v_next_closed boolean; v_net numeric:=0;
  v_lines jsonb:='[]'::jsonb; v_j uuid; rec record;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Year close denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  PERFORM 1 FROM bmk.companies co WHERE co.tenant_id=t AND co.id=c FOR UPDATE;
  SELECT fy.ends_on,fy.closed INTO v_ends,v_closed FROM bmk.fiscal_years fy
    WHERE fy.tenant_id=t AND fy.company_id=c AND fy.id=p_fiscal_year_id FOR UPDATE;
  IF v_ends IS NULL OR v_closed THEN RAISE EXCEPTION 'Open fiscal year required' USING errcode='22023'; END IF;
  SELECT fy.starts_on,fy.closed INTO v_next_start,v_next_closed FROM bmk.fiscal_years fy
    WHERE fy.tenant_id=t AND fy.company_id=c AND fy.id=p_next_fiscal_year_id FOR UPDATE;
  IF v_next_start IS NULL OR v_next_closed OR v_next_start<>v_ends+1
    THEN RAISE EXCEPTION 'Contiguous open next fiscal year required' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c
    AND a.id=p_retained_earnings_account_id AND a.active AND a.is_postable AND a.account_category='EQUITY'
    AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.tenant_id=t AND ch.company_id=c AND ch.parent_id=a.id))
    THEN RAISE EXCEPTION 'Active equity leaf required for retained earnings' USING errcode='22023'; END IF;
  -- The posting primitive takes period row locks too. Keep those locks through close.
  PERFORM fp.id FROM bmk.fiscal_periods fp WHERE fp.tenant_id=t AND fp.company_id=c
    AND fp.fiscal_year_id=p_fiscal_year_id ORDER BY fp.starts_on FOR UPDATE;
  SELECT fp.id,fp.is_open INTO v_last_period,v_last_open FROM bmk.fiscal_periods fp
    WHERE fp.tenant_id=t AND fp.company_id=c AND fp.fiscal_year_id=p_fiscal_year_id
    AND fp.ends_on=v_ends;
  IF v_last_period IS NULL OR NOT v_last_open THEN
    RAISE EXCEPTION 'Open final fiscal period required' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.fiscal_periods fp WHERE fp.tenant_id=t AND fp.company_id=c
    AND fp.fiscal_year_id=p_next_fiscal_year_id AND fp.is_open AND fp.starts_on=v_next_start)
    THEN RAISE EXCEPTION 'Open first next-year period required' USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.journal_entries je JOIN bmk.fiscal_periods fp
    ON fp.id=je.period_id AND fp.tenant_id=je.tenant_id AND fp.company_id=je.company_id
    WHERE fp.tenant_id=t AND fp.company_id=c AND fp.fiscal_year_id=p_fiscal_year_id
      AND je.status IN ('DRAFT','SUBMITTED','APPROVED'))
    THEN RAISE EXCEPTION 'Unposted journals block year close' USING errcode='22023'; END IF;
  FOR rec IN
    SELECT a.id,sum(jl.debit-jl.credit) AS bal FROM bmk.chart_of_accounts a
    JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.tenant_id=t AND je.company_id=c AND je.status='POSTED'
    JOIN bmk.fiscal_periods fp ON fp.id=je.period_id AND fp.tenant_id=t AND fp.company_id=c
    WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('REVENUE','EXPENSE')
      AND fp.fiscal_year_id=p_fiscal_year_id
    GROUP BY a.id HAVING sum(jl.debit-jl.credit)<>0 ORDER BY a.id
  LOOP
    v_net:=v_net+rec.bal;
    v_lines:=v_lines||jsonb_build_array(jsonb_build_object('account_id',rec.id,
      'debit',greatest(-rec.bal,0),'credit',greatest(rec.bal,0)));
  END LOOP;
  IF jsonb_array_length(v_lines)>0 THEN
    IF v_net<>0 THEN
      v_lines:=v_lines||jsonb_build_array(jsonb_build_object('account_id',p_retained_earnings_account_id,
        'debit',greatest(v_net,0),'credit',greatest(-v_net,0)));
    END IF;
    v_j:=bmk.post_balanced_journal(t,c,NULL,v_last_period,v_ends,'Year-end close',v_actor,
      'fiscal_year',p_fiscal_year_id,v_lines);
  END IF;
  UPDATE bmk.fiscal_periods SET is_open=false WHERE tenant_id=t AND company_id=c AND fiscal_year_id=p_fiscal_year_id;
  UPDATE bmk.fiscal_years SET closed=true,close_journal_id=v_j
    WHERE tenant_id=t AND company_id=c AND id=p_fiscal_year_id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'ledger.year_close','fiscal_year',p_fiscal_year_id,gen_random_uuid(),now());
  RETURN jsonb_build_object('net_income',-v_net,'closing_journal',v_j,
    'brought_forward_journal',NULL,'bf_balance_check',0);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_close_fiscal_year(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_close_fiscal_year(uuid,uuid,uuid,uuid,uuid) TO authenticated;

-- Comparative income excludes the close transfer; balance-sheet totals remain cumulative.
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
    AND NOT EXISTS (SELECT 1 FROM bmk.fiscal_years fy WHERE fy.tenant_id=t AND fy.company_id=c AND fy.close_journal_id=je.id)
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
    AND NOT EXISTS (SELECT 1 FROM bmk.fiscal_years fy WHERE fy.tenant_id=t AND fy.company_id=c AND fy.close_journal_id=je.id)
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
