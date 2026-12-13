-- Opening balances + year-end close & roll-forward (directive addendum 2, item 3).
-- Open a prior fiscal year, enter opening balances / open items, then close it: P&L accounts are
-- closed to Retained Earnings and balance-sheet balances are carried forward as the opening journal
-- of the next year's first period. Standard IFRS/GAAP year-end close.

ALTER TABLE bmk.fiscal_years ADD COLUMN IF NOT EXISTS closed boolean NOT NULL DEFAULT false;

-- Ensure every account is classified (seeded accounts are created at runtime without a category).
-- Derive account_category / normal_side from the code's leading digit when not set.
CREATE OR REPLACE FUNCTION bmk.default_account_classification()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW.account_category IS NULL THEN
    NEW.account_category := CASE left(NEW.code,1)
      WHEN '1' THEN 'ASSET' WHEN '2' THEN 'LIABILITY' WHEN '3' THEN 'EQUITY'
      WHEN '4' THEN 'REVENUE' WHEN '5' THEN 'EXPENSE' ELSE NULL END;
  END IF;
  IF NEW.normal_side IS NULL THEN
    NEW.normal_side := CASE NEW.account_category
      WHEN 'ASSET' THEN 'D' WHEN 'EXPENSE' THEN 'D'
      WHEN 'LIABILITY' THEN 'C' WHEN 'EQUITY' THEN 'C' WHEN 'REVENUE' THEN 'C' ELSE NULL END;
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS bmk_coa_classify ON bmk.chart_of_accounts;
CREATE TRIGGER bmk_coa_classify BEFORE INSERT OR UPDATE ON bmk.chart_of_accounts
  FOR EACH ROW EXECUTE FUNCTION bmk.default_account_classification();

-- Backfill any existing unclassified accounts.
UPDATE bmk.chart_of_accounts SET
  account_category = CASE left(code,1) WHEN '1' THEN 'ASSET' WHEN '2' THEN 'LIABILITY' WHEN '3' THEN 'EQUITY' WHEN '4' THEN 'REVENUE' WHEN '5' THEN 'EXPENSE' ELSE account_category END
WHERE account_category IS NULL;
UPDATE bmk.chart_of_accounts SET
  normal_side = CASE account_category WHEN 'ASSET' THEN 'D' WHEN 'EXPENSE' THEN 'D' WHEN 'LIABILITY' THEN 'C' WHEN 'EQUITY' THEN 'C' WHEN 'REVENUE' THEN 'C' ELSE normal_side END
WHERE normal_side IS NULL;

-- Enter opening balances as a single balanced POSTED journal in a period of the given year.
-- p_lines: [{account_id, debit, credit}]  (caller supplies a balanced opening trial balance)
CREATE OR REPLACE FUNCTION public.bmk_enter_opening_balances(t uuid, c uuid, p_fiscal_year_id uuid, p_as_of date, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); v_period uuid; v_j uuid;
        v_dr numeric; v_cr numeric; ln jsonb; v_no int := 0;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.fiscal_years WHERE id=p_fiscal_year_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Fiscal year not found' USING errcode='22023'; END IF;
  SELECT id INTO v_period FROM bmk.fiscal_periods
    WHERE tenant_id=t AND company_id=c AND fiscal_year_id=p_fiscal_year_id AND is_open AND p_as_of BETWEEN starts_on AND ends_on
    ORDER BY starts_on LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open period for that date in the year' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'debit')::numeric),0), coalesce(sum((x->>'credit')::numeric),0)
    INTO v_dr, v_cr FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) x;
  IF v_dr <= 0 OR v_dr <> v_cr THEN RAISE EXCEPTION 'Opening balances must be positive and balanced (debit % <> credit %)', v_dr, v_cr USING errcode='22023'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),NULL,v_period,p_as_of,'Opening balances',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_j;
  FOR ln IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    v_no := v_no + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_j,v_no,(ln->>'account_id')::uuid,coalesce((ln->>'debit')::numeric,0),coalesce((ln->>'credit')::numeric,0));
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'ledger.opening_balances','journal_entry',v_j,gen_random_uuid(),now());
  RETURN v_j;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb) TO authenticated;

-- Close a fiscal year: close P&L to retained earnings, carry balance-sheet forward to next year.
CREATE OR REPLACE FUNCTION public.bmk_close_fiscal_year(t uuid, c uuid, p_fiscal_year_id uuid, p_retained_earnings_account_id uuid, p_next_fiscal_year_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post');
        v_ends date; v_closed boolean; v_last_period uuid; v_next_period uuid; v_next_start date;
        v_jc uuid; v_jb uuid; rec record; v_no int; v_net numeric := 0; v_bf numeric := 0;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT ends_on, closed INTO v_ends, v_closed FROM bmk.fiscal_years WHERE id=p_fiscal_year_id AND tenant_id=t AND company_id=c;
  IF v_ends IS NULL THEN RAISE EXCEPTION 'Fiscal year not found' USING errcode='22023'; END IF;
  IF v_closed THEN RAISE EXCEPTION 'Fiscal year already closed' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_retained_earnings_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Retained earnings account not found' USING errcode='22023'; END IF;
  SELECT id INTO v_last_period FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND fiscal_year_id=p_fiscal_year_id ORDER BY starts_on DESC LIMIT 1;
  SELECT id, starts_on INTO v_next_period, v_next_start FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND fiscal_year_id=p_next_fiscal_year_id AND is_open ORDER BY starts_on LIMIT 1;
  IF v_next_period IS NULL THEN RAISE EXCEPTION 'Next fiscal year has no open period' USING errcode='22023'; END IF;

  -- (1) closing journal in the year being closed: neutralize each P&L leaf, net to retained earnings
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),NULL,v_last_period,v_ends,'Year-end close',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_jc;
  v_no := 0;
  FOR rec IN
    SELECT a.id, sum(jl.debit - jl.credit) AS bal
    FROM bmk.chart_of_accounts a
    JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED'
    JOIN bmk.fiscal_periods fp ON fp.id=je.period_id AND fp.fiscal_year_id=p_fiscal_year_id
    WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('REVENUE','EXPENSE')
    GROUP BY a.id HAVING sum(jl.debit - jl.credit) <> 0
  LOOP
    v_no := v_no + 1; v_net := v_net + rec.bal;    -- rec.bal = debit-credit; expenses +, revenue -
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_jc,v_no, rec.id, CASE WHEN rec.bal < 0 THEN -rec.bal ELSE 0 END, CASE WHEN rec.bal > 0 THEN rec.bal ELSE 0 END);
  END LOOP;
  -- net income = -v_net ; book to RE as the balancing line (profit -> credit RE)
  v_no := v_no + 1;
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES (t,c,v_jc,v_no, p_retained_earnings_account_id, CASE WHEN v_net < 0 THEN 0 ELSE v_net END, CASE WHEN v_net < 0 THEN -v_net ELSE 0 END);

  -- (2) brought-forward opening journal in the next year's first period: all balance-sheet leaves
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),NULL,v_next_period,v_next_start,'Balances brought forward',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_jb;
  v_no := 0;
  FOR rec IN
    SELECT a.id, sum(jl.debit - jl.credit) AS bal
    FROM bmk.chart_of_accounts a
    JOIN bmk.journal_lines jl ON jl.account_id=a.id AND jl.tenant_id=t AND jl.company_id=c
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED'
    JOIN bmk.fiscal_periods fp ON fp.id=je.period_id AND fp.fiscal_year_id=p_fiscal_year_id
    WHERE a.tenant_id=t AND a.company_id=c AND a.account_category IN ('ASSET','LIABILITY','EQUITY')
    GROUP BY a.id HAVING sum(jl.debit - jl.credit) <> 0
  LOOP
    v_no := v_no + 1; v_bf := v_bf + rec.bal;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_jb,v_no, rec.id, CASE WHEN rec.bal > 0 THEN rec.bal ELSE 0 END, CASE WHEN rec.bal < 0 THEN -rec.bal ELSE 0 END);
  END LOOP;
  IF v_no = 0 THEN DELETE FROM bmk.journal_entries WHERE id=v_jb; END IF;  -- nothing to carry

  -- (3) lock the closed year's periods and mark the year closed
  UPDATE bmk.fiscal_periods SET is_open=false WHERE tenant_id=t AND company_id=c AND fiscal_year_id=p_fiscal_year_id;
  UPDATE bmk.fiscal_years SET closed=true WHERE id=p_fiscal_year_id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'ledger.year_close','fiscal_year',p_fiscal_year_id,gen_random_uuid(),now());
  RETURN jsonb_build_object('net_income', -v_net, 'closing_journal', v_jc, 'brought_forward_journal', v_jb, 'bf_balance_check', v_bf);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_close_fiscal_year(uuid,uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_close_fiscal_year(uuid,uuid,uuid,uuid,uuid) TO authenticated;
