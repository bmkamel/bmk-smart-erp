-- Year close and comparative reporting regression. Disposable data rolls back.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  fy1 uuid:=gen_random_uuid(); fy2 uuid:=gen_random_uuid(); p1 uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); capital uuid:=gen_random_uuid(); sales uuid:=gen_random_uuid(); retained uuid:=gen_random_uuid();
  j uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); au uuid:=gen_random_uuid();
  before_cash numeric; after_cash numeric; result jsonb; report_2026 jsonb; report_2027 jsonb; denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'YC-'||t::text,'Year close test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy1,'2026',DATE '2026-01-01',DATE '2026-12-31',false),
          (t,c,fy2,'2027',DATE '2027-01-01',DATE '2027-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,p1,fy1,'2026',DATE '2026-01-01',DATE '2026-12-31',true),
          (t,c,p2,fy2,'2027',DATE '2027-01-01',DATE '2027-12-31',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,cash,'1000','Cash',true,true,'ASSET','D'),
          (t,c,capital,'3000','Capital',true,true,'EQUITY','C'),
          (t,c,retained,'3100','Retained',true,true,'EQUITY','C'),
          (t,c,sales,'4000','Sales',true,true,'REVENUE','C');
  INSERT INTO auth.users(id,email) VALUES(au,'year-close@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(u,'Year closer');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(au,u);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,u,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES(t,u,'journal_poster',c),(t,u,'ledger_reader',c);
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,description,status,request_key,created_by,approved_by,posted_by,posted_at)
    VALUES(t,c,j,p1,DATE '2026-12-15','Source','POSTED',gen_random_uuid(),u,u,u,now());
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES(t,c,j,1,cash,110,0),(t,c,j,2,capital,0,100),(t,c,j,3,sales,0,10);
  SELECT sum(jl.debit-jl.credit) INTO before_cash FROM bmk.journal_lines jl
    JOIN bmk.journal_entries je ON je.id=jl.journal_id WHERE jl.account_id=cash AND je.status='POSTED' AND je.entry_date<=DATE '2026-12-31';
  PERFORM set_config('test.uid',au::text,true);
  report_2026:=public.bmk_financial_statements(t,c,DATE '2026-01-01',DATE '2026-12-31');
  IF (report_2026->'income_statement'->>'net_income')::numeric IS DISTINCT FROM 10
    THEN RAISE EXCEPTION 'Pre-close income wrong: %',report_2026; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_close_fiscal_year(t,c,fy1,cash,fy2);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Non-equity retained account accepted'; END IF;
  UPDATE bmk.fiscal_years SET starts_on=DATE '2027-01-02' WHERE id=fy2;
  denied:=false;
  BEGIN PERFORM public.bmk_close_fiscal_year(t,c,fy1,retained,fy2);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Noncontiguous next year accepted'; END IF;
  UPDATE bmk.fiscal_years SET starts_on=DATE '2027-01-01' WHERE id=fy2;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,description,status,request_key,created_by)
    VALUES(t,c,gen_random_uuid(),p1,DATE '2026-12-16','Pending','DRAFT',gen_random_uuid(),u);
  denied:=false;
  BEGIN PERFORM public.bmk_close_fiscal_year(t,c,fy1,retained,fy2);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Pending journal did not block close'; END IF;
  DELETE FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c AND status='DRAFT';
  PERFORM set_config('test.uid',gen_random_uuid()::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_close_fiscal_year(t,c,fy1,retained,fy2);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Unauthorized year close accepted'; END IF;
  PERFORM set_config('test.uid',au::text,true);
  result:=public.bmk_close_fiscal_year(t,c,fy1,retained,fy2);
  SELECT sum(jl.debit-jl.credit) INTO after_cash FROM bmk.journal_lines jl
    JOIN bmk.journal_entries je ON je.id=jl.journal_id WHERE jl.account_id=cash AND je.status='POSTED' AND je.entry_date<=DATE '2027-01-01';
  report_2026:=public.bmk_financial_statements(t,c,DATE '2026-01-01',DATE '2026-12-31');
  report_2027:=public.bmk_financial_statements(t,c,DATE '2027-01-01',DATE '2027-01-01');
  IF after_cash IS DISTINCT FROM before_cash OR result->>'brought_forward_journal' IS NOT NULL
    THEN RAISE EXCEPTION 'Cumulative balance doubled by brought-forward journal: before %, after %, result %',before_cash,after_cash,result; END IF;
  IF (report_2026->'income_statement'->>'net_income')::numeric IS DISTINCT FROM 10
    OR (report_2026->'balance_sheet'->>'assets')::numeric IS DISTINCT FROM 110
    OR (report_2026->'balance_sheet'->>'balanced')::boolean IS DISTINCT FROM true
    THEN RAISE EXCEPTION 'Closed-year comparative report wrong: %',report_2026; END IF;
  IF (report_2027->'balance_sheet'->>'assets')::numeric IS DISTINCT FROM 110
    OR (report_2027->'balance_sheet'->>'equity_total')::numeric IS DISTINCT FROM 110
    OR (report_2027->'balance_sheet'->>'balanced')::boolean IS DISTINCT FROM true
    OR (report_2027->'income_statement'->>'net_income')::numeric IS DISTINCT FROM 0
    THEN RAISE EXCEPTION 'Next-year opening report wrong: %',report_2027; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.fiscal_years fy WHERE fy.id=fy1 AND fy.closed AND fy.close_journal_id=(result->>'closing_journal')::uuid)
    THEN RAISE EXCEPTION 'Year close journal not linked'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_close_fiscal_year(t,c,fy1,retained,fy2);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Duplicate year close accepted'; END IF;
  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,p1,DATE '2026-12-20','After close',u,'test',NULL,
    jsonb_build_array(jsonb_build_object('account_id',cash,'debit',1,'credit',0),
                      jsonb_build_object('account_id',capital,'debit',0,'credit',1)));
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Posted into closed year'; END IF;
  RAISE NOTICE 'PASS: cumulative cash, comparative income, balanced opening, closed period, entitlement and invalid close guards';
END $test$;
ROLLBACK;
