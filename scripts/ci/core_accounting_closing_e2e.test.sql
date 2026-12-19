-- Group 2 (core accounting) composed closing journey, rollback-only.
-- One company walks the real RPC path end to end: chart of accounts ->
-- journal create/submit/approve/post with maker-checker-poster SoD ->
-- trial balance -> financial statements -> cash flow -> period-close
-- readiness (prepare/attest/independent review) -> fiscal year close ->
-- post-close statements. Exact-decimal expectations throughout; a draft
-- journal must stay invisible to every report. Disposable CI database only.
\set ON_ERROR_STOP on
BEGIN;
DO $e2e$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); fy_next uuid:=gen_random_uuid();
  period_id uuid:=gen_random_uuid(); period_next uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); capital uuid:=gen_random_uuid();
  retained uuid:=gen_random_uuid(); revenue uuid:=gen_random_uuid();
  expense uuid:=gen_random_uuid();
  maker uuid:=gen_random_uuid(); checker uuid:=gen_random_uuid(); poster uuid:=gen_random_uuid();
  maker_auth uuid:=gen_random_uuid(); checker_auth uuid:=gen_random_uuid(); poster_auth uuid:=gen_random_uuid();
  j uuid; close_id uuid; task text; q jsonb; denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'E2E-'||t::text,'Closing E2E test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES(t,c,b,'HQ','Head office');
  INSERT INTO bmk.currencies(code,decimals) VALUES('AED',2) ON CONFLICT(code) DO NOTHING;
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed) VALUES
    (t,c,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',false),
    (t,c,fy_next,'2027',DATE '2027-01-01',DATE '2027-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open) VALUES
    (t,c,period_id,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',true),
    (t,c,period_next,fy_next,'2027-01',DATE '2027-01-01',DATE '2027-01-31',true);
  INSERT INTO bmk.chart_of_accounts
    (tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side,cash_equivalent)
  VALUES
    (t,c,cash,'1000','Cash',true,true,'ASSET','D',true),
    (t,c,capital,'3000','Capital',true,true,'EQUITY','C',false),
    (t,c,retained,'3100','Retained earnings',true,true,'EQUITY','C',false),
    (t,c,revenue,'4000','Revenue',true,true,'REVENUE','C',false),
    (t,c,expense,'5000','Expense',true,true,'EXPENSE','D',false);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t,current_date-1,current_date+10,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'gl',true);
  INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES(t,c,'gl',true);
  INSERT INTO auth.users(id,email) VALUES
    (maker_auth,'e2e-maker-'||maker_auth::text||'@example.invalid'),
    (checker_auth,'e2e-checker-'||checker_auth::text||'@example.invalid'),
    (poster_auth,'e2e-poster-'||poster_auth::text||'@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(maker,'Maker'),(checker,'Checker'),(poster,'Poster');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES
    (maker_auth,maker),(checker_auth,checker),(poster_auth,poster);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,maker,true),(t,checker,true),(t,poster,true);
  -- Branch-scoped assignments drive the journal lifecycle; company-wide rows
  -- drive period/year close and reports (actor called with NULL branch).
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id,branch_id) VALUES
    (t,maker,'journal_maker',c,b),(t,checker,'journal_checker',c,b),(t,poster,'journal_poster',c,b);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES
    (t,maker,'journal_maker',c),(t,checker,'journal_checker',c),
    (t,poster,'journal_poster',c),(t,poster,'ledger_reader',c);

  -- Three posted journals through the governed lifecycle, plus one draft
  -- that must never reach a report.
  PERFORM set_config('test.uid',maker_auth::text,true);
  j:=public.bmk_create_journal(t,c,b,period_id,DATE '2026-02-01','Capital injection',
    gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',1000,'credit',0),
      jsonb_build_object('account_id',capital,'debit',0,'credit',1000)));
  PERFORM public.bmk_transition_journal(t,c,b,j,'submit');
  PERFORM set_config('test.uid',checker_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,j,'approve');
  PERFORM set_config('test.uid',poster_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,j,'post');

  PERFORM set_config('test.uid',maker_auth::text,true);
  j:=public.bmk_create_journal(t,c,b,period_id,DATE '2026-03-01','Cash sale',
    gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',400,'credit',0),
      jsonb_build_object('account_id',revenue,'debit',0,'credit',400)));
  PERFORM public.bmk_transition_journal(t,c,b,j,'submit');
  PERFORM set_config('test.uid',checker_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,j,'approve');
  PERFORM set_config('test.uid',poster_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,j,'post');

  PERFORM set_config('test.uid',maker_auth::text,true);
  j:=public.bmk_create_journal(t,c,b,period_id,DATE '2026-04-01','Rent paid',
    gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',expense,'debit',150,'credit',0),
      jsonb_build_object('account_id',cash,'debit',0,'credit',150)));
  PERFORM public.bmk_transition_journal(t,c,b,j,'submit');
  PERFORM set_config('test.uid',checker_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,j,'approve');
  PERFORM set_config('test.uid',poster_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,j,'post');

  PERFORM set_config('test.uid',maker_auth::text,true);
  PERFORM public.bmk_create_journal(t,c,b,period_id,DATE '2026-05-01','Unposted draft',
    gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',9999,'credit',0),
      jsonb_build_object('account_id',revenue,'debit',0,'credit',9999)));

  -- Trial balance: posted only, exact totals.
  PERFORM set_config('test.uid',poster_auth::text,true);
  q:=public.bmk_trial_balance_report(t,c,DATE '2026-01-01',DATE '2026-12-31');
  IF (q->>'total_debit')::numeric IS DISTINCT FROM 1550
     OR (q->>'total_credit')::numeric IS DISTINCT FROM 1550
     OR (q->>'balanced')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Trial balance wrong or draft leaked: %',q; END IF;

  -- Financial statements: net income 250, balance sheet balances at 1250.
  q:=public.bmk_financial_statements(t,c,DATE '2026-01-01',DATE '2026-12-31');
  IF (q->'income_statement'->>'revenue')::numeric IS DISTINCT FROM 400
     OR (q->'income_statement'->>'expense')::numeric IS DISTINCT FROM 150
     OR (q->'income_statement'->>'net_income')::numeric IS DISTINCT FROM 250
     OR (q->'balance_sheet'->>'assets')::numeric IS DISTINCT FROM 1250
     OR (q->'balance_sheet'->>'equity_total')::numeric IS DISTINCT FROM 1250
     OR (q->'balance_sheet'->>'balanced')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Financial statements wrong: %',q; END IF;

  -- Cash flow: operating 250 (400-150), financing 1000, reconciles to cash.
  q:=public.bmk_cash_flow_statement(t,c,DATE '2026-01-01',DATE '2026-12-31');
  IF (q->>'operating')::numeric IS DISTINCT FROM 250
     OR (q->>'financing')::numeric IS DISTINCT FROM 1000
     OR (q->>'net_change')::numeric IS DISTINCT FROM 1250
     OR (q->>'closing_cash')::numeric IS DISTINCT FROM 1250
     OR (q->>'reconciles')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Cash flow wrong: %',q; END IF;

  -- The draft blocks period-close review until it is gone; delete is not a
  -- product path, so prove the block, then reject it through the lifecycle.
  PERFORM set_config('test.uid',maker_auth::text,true);
  close_id:=public.bmk_start_period_close(t,c,period_id);
  FOREACH task IN ARRAY ARRAY[
    'BANK_RECONCILIATION','AR_AP_RECONCILIATION','INVENTORY_VALUATION','FIXED_ASSETS_LEASES',
    'FX_REVALUATION','ACCRUALS_PREPAYMENTS','TAX_RECONCILIATION','INTERCOMPANY_RECONCILIATION',
    'LEDGER_AND_REPORT_REVIEW','POSTING_CUTOFF'] LOOP
    PERFORM public.bmk_attest_period_close_task(t,c,close_id,task,'E2E evidence: '||task);
  END LOOP;
  PERFORM set_config('test.uid',checker_auth::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_review_period_close(t,c,close_id);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Close review passed with a pending draft journal'; END IF;

  SELECT je.id INTO j FROM bmk.journal_entries je
    WHERE je.tenant_id=t AND je.company_id=c AND je.status='DRAFT';
  PERFORM set_config('test.uid',maker_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,j,'submit');
  PERFORM set_config('test.uid',checker_auth::text,true);
  PERFORM public.bmk_reject_journal(t,c,b,j,'Draft raised in error; excluded from close');

  -- Preparer may not review own close case; independent checker may.
  PERFORM set_config('test.uid',maker_auth::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_review_period_close(t,c,close_id);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Preparer reviewed own period close'; END IF;
  PERFORM set_config('test.uid',checker_auth::text,true);
  q:=public.bmk_review_period_close(t,c,close_id);
  IF q->>'status' IS DISTINCT FROM 'REVIEWED'
     OR (q->'snapshot'->>'posted_journals')::bigint IS DISTINCT FROM 3
     OR (q->'snapshot'->>'automated_checks_pass')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Period close review wrong: %',q; END IF;

  -- Year close by poster: net income to retained earnings, year locked.
  PERFORM set_config('test.uid',poster_auth::text,true);
  q:=public.bmk_close_fiscal_year(t,c,fy,retained,fy_next);
  IF (q->>'net_income')::numeric IS DISTINCT FROM 250
     OR q->>'closing_journal' IS NULL THEN
    RAISE EXCEPTION 'Year close wrong: %',q; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.fiscal_years WHERE tenant_id=t AND company_id=c AND id=fy AND closed)
     OR EXISTS (SELECT 1 FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND id=period_id AND is_open) THEN
    RAISE EXCEPTION 'Year/period not locked after close'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_close_fiscal_year(t,c,fy,retained,fy_next);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Second year close accepted'; END IF;

  -- Post-close: income statement still reports 250 (close transfer excluded),
  -- balance sheet still balances, trial balance includes the close journal.
  q:=public.bmk_financial_statements(t,c,DATE '2026-01-01',DATE '2026-12-31');
  IF (q->'income_statement'->>'net_income')::numeric IS DISTINCT FROM 250
     OR (q->'balance_sheet'->>'equity_total')::numeric IS DISTINCT FROM 1250
     OR (q->'balance_sheet'->>'balanced')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Post-close statements wrong: %',q; END IF;
  q:=public.bmk_trial_balance_report(t,c,DATE '2026-01-01',DATE '2026-12-31');
  IF (q->>'total_debit')::numeric IS DISTINCT FROM 1950
     OR (q->>'total_credit')::numeric IS DISTINCT FROM 1950
     OR (q->>'balanced')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Post-close trial balance wrong: %',q; END IF;

  RAISE NOTICE 'PASS: core accounting closing E2E (lifecycle SoD, TB, FS, cash flow, period-close review, year close)';
END $e2e$;
ROLLBACK;
