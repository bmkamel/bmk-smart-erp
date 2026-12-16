-- Disposable PostgreSQL CI only. All candidate objects and rows are rolled back.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $guard$;
BEGIN;
\ir candidates/opening_balance_workflow.sql
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); t2 uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); c3 uuid:=gen_random_uuid(); c4 uuid:=gen_random_uuid();
  auth_m uuid:=gen_random_uuid(); auth_k uuid:=gen_random_uuid(); auth_p uuid:=gen_random_uuid();
  auth_r uuid:=gen_random_uuid(); auth_o uuid:=gen_random_uuid();
  u_m uuid:=gen_random_uuid(); u_k uuid:=gen_random_uuid(); u_p uuid:=gen_random_uuid();
  u_r uuid:=gen_random_uuid(); u_o uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); fy2 uuid:=gen_random_uuid(); fy3 uuid:=gen_random_uuid(); fy4 uuid:=gen_random_uuid();
  period uuid:=gen_random_uuid(); period2 uuid:=gen_random_uuid(); period3 uuid:=gen_random_uuid(); period4 uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); equity uuid:=gen_random_uuid(); cash2 uuid:=gen_random_uuid(); equity2 uuid:=gen_random_uuid();
  cash4 uuid:=gen_random_uuid(); equity4 uuid:=gen_random_uuid();
  req_key uuid:=gen_random_uuid(); req_id uuid; req_key2 uuid:=gen_random_uuid(); req2 uuid;
  v_journal_id uuid; lines jsonb; result jsonb; denied boolean; v_debit numeric; v_credit numeric;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'OB-UAT-'||t::text,'Opening balance UAT'),(t2,'OB-UAT-'||t2::text,'Foreign tenant');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'OB-UAT','Opening balance UAT');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
    VALUES(t,c,g,'OB-UAT','Opening balance UAT','AED'),(t,c2,g,'OB-OTHER','Other company','AED'),
      (t,c4,g,'OB-LEGACY','Legacy opening balance company','AED'),
      (t2,c3,gen_random_uuid(),'OB-FOREIGN','Foreign company','AED');
  INSERT INTO auth.users(id) VALUES(auth_m),(auth_k),(auth_p),(auth_r),(auth_o);
  INSERT INTO bmk.users(id) VALUES(u_m),(u_k),(u_p),(u_r),(u_o);
  INSERT INTO bmk.user_identities(auth_user_id,user_id)
    VALUES(auth_m,u_m),(auth_k,u_k),(auth_p,u_p),(auth_r,u_r),(auth_o,u_o);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active)
    VALUES(t,u_m,true),(t,u_k,true),(t,u_p,true),(t,u_r,true),(t2,u_o,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES
    (t,u_m,'journal_maker',c),(t,u_k,'journal_checker',c),(t,u_p,'journal_poster',c),
    (t,u_m,'journal_maker',c2),(t,u_m,'journal_maker',c4),(t,u_p,'journal_poster',c4),
    (t,u_r,'ledger_reader',c),(t2,u_o,'journal_maker',c3);
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'FY-OB-UAT',DATE '2026-01-01',DATE '2026-12-31',false),
      (t,c2,fy2,'FY-OB-OTHER',DATE '2026-01-01',DATE '2026-12-31',false),
      (t,c4,fy4,'FY-OB-LEGACY',DATE '2026-01-01',DATE '2026-12-31',false),
      (t2,c3,fy3,'FY-OB-FOREIGN',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,period,fy,'P-OB-UAT',DATE '2026-01-01',DATE '2026-12-31',true),
      (t,c2,period2,fy2,'P-OB-OTHER',DATE '2026-01-01',DATE '2026-12-31',true),
      (t,c4,period4,fy4,'P-OB-LEGACY',DATE '2026-01-01',DATE '2026-12-31',true),
      (t2,c3,period3,fy3,'P-OB-FOREIGN',DATE '2026-01-01',DATE '2026-12-31',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,cash,'OB100','Opening cash',true,true,'ASSET','D'),
      (t,c,equity,'OB300','Opening equity',true,true,'EQUITY','C'),
      (t,c2,cash2,'OB200','Other company cash',true,true,'ASSET','D'),
      (t,c2,equity2,'OB300','Other company equity',true,true,'EQUITY','C'),
      (t,c4,cash4,'OB100','Legacy opening cash',true,true,'ASSET','D'),
      (t,c4,equity4,'OB300','Legacy opening equity',true,true,'EQUITY','C');
  lines:=jsonb_build_array(jsonb_build_object('account_id',cash,'debit','1250.00','credit','0'),
    jsonb_build_object('account_id',equity,'debit','0','credit','1250.00'));

  -- Fail closed on malformed, unbalanced, duplicate-account, overprecision, and foreign IDs.
  PERFORM set_config('test.uid',auth_m::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash,'debit','5','credit','0'),
      jsonb_build_object('account_id',equity,'debit','0','credit','4')),gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied OR EXISTS(SELECT 1 FROM bmk.opening_balance_requests WHERE tenant_id=t AND company_id=c)
    THEN RAISE EXCEPTION 'Unbalanced input created an opening request'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash,'debit','5','credit','0'),
      jsonb_build_object('account_id',cash,'debit','0','credit','5')),gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Duplicate account lines were accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash,'debit','5.001','credit','0'),
      jsonb_build_object('account_id',equity,'debit','0','credit','5.001')),gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Currency overprecision was accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash,'debit','1e3','credit','0'),
      jsonb_build_object('account_id',equity,'debit','0','credit','1000')),gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Exponent-form amount text was accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash,'debit',repeat('9',81),'credit','0'),
      jsonb_build_object('account_id',equity,'debit','0','credit',repeat('9',81))),gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Unbounded amount text was accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c2,fy2,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash2,'debit','5','credit','0'),
      jsonb_build_object('account_id',cash,'debit','0','credit','5')),gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-company account was accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c3,fy3,DATE '2026-01-01',lines,gen_random_uuid());
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant request was accepted'; END IF;

  result:=public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',lines,req_key);
  req_id:=(result->>'request_id')::uuid;
  IF result->>'status'<>'SUBMITTED' OR req_id IS NULL THEN RAISE EXCEPTION 'Maker request failed: %',result; END IF;
  result:=public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',lines,req_key);
  IF result->>'request_id'<>req_id::text THEN RAISE EXCEPTION 'Retry created a second request'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',lines,gen_random_uuid());
    EXCEPTION WHEN unique_violation THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Second active request for a fiscal year was accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash,'debit','1251','credit','0'),
      jsonb_build_object('account_id',equity,'debit','0','credit','1251')),req_key);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Changed payload reused an idempotency key'; END IF;

  denied:=false;
  BEGIN PERFORM public.bmk_action_opening_balance_request(t,c,req_id,'approve',NULL);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Maker approved their own opening balances'; END IF;
  PERFORM set_config('test.uid',auth_k::text,true);
  result:=public.bmk_opening_balance_workspace(t,c);
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(result->'requests') q
      WHERE q->>'id'=req_id::text AND q->>'can_approve'='true')
    THEN RAISE EXCEPTION 'Checker workspace did not show the pending request'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_action_opening_balance_request(t,c,req_id,'reject','   ');
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Rejection without a reason was accepted'; END IF;
  result:=public.bmk_action_opening_balance_request(t,c,req_id,'approve',NULL);
  IF result->>'status'<>'APPROVED' THEN RAISE EXCEPTION 'Independent checker approval failed: %',result; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_action_opening_balance_request(t,c,req_id,'post',NULL);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Checker posted their own approval'; END IF;

  -- Snapshot changes or a closed year/period block posting without a journal side effect.
  UPDATE bmk.fiscal_periods SET is_open=false WHERE tenant_id=t AND company_id=c AND id=period;
  PERFORM set_config('test.uid',auth_p::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_action_opening_balance_request(t,c,req_id,'post',NULL);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied OR EXISTS(SELECT 1 FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c)
    THEN RAISE EXCEPTION 'Closed period did not block posting atomically'; END IF;
  UPDATE bmk.fiscal_periods SET is_open=true WHERE tenant_id=t AND company_id=c AND id=period;
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,gen_random_uuid(),cash,'OB100-CHILD','Cash child',true,true,'ASSET','D');
  denied:=false;
  BEGIN PERFORM public.bmk_action_opening_balance_request(t,c,req_id,'post',NULL);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Changed non-leaf account snapshot was posted'; END IF;
  DELETE FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code='OB100-CHILD';

  result:=public.bmk_action_opening_balance_request(t,c,req_id,'post',NULL);
  v_journal_id:=(result->>'journal_id')::uuid;
  IF result->>'status'<>'POSTED' OR v_journal_id IS NULL THEN RAISE EXCEPTION 'Poster failed: %',result; END IF;
  IF NOT EXISTS(SELECT 1 FROM bmk.opening_balance_requests r WHERE r.tenant_id=t AND r.company_id=c AND r.id=req_id
      AND r.requested_by=u_m AND r.approved_by=u_k AND r.posted_by=u_p AND r.journal_id=v_journal_id)
    THEN RAISE EXCEPTION 'Maker/checker/poster actor evidence was not retained'; END IF;
  SELECT sum(jl.debit),sum(jl.credit) INTO v_debit,v_credit FROM bmk.journal_lines jl
    WHERE jl.tenant_id=t AND jl.company_id=c AND jl.journal_id=v_journal_id;
  IF v_debit IS DISTINCT FROM 1250::numeric OR v_credit IS DISTINCT FROM 1250::numeric
    THEN RAISE EXCEPTION 'Posted opening journal did not tie: % / %',v_debit,v_credit; END IF;
  result:=public.bmk_action_opening_balance_request(t,c,req_id,'post',NULL);
  IF result->>'journal_id'<>v_journal_id::text OR
      (SELECT count(*) FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c)<>1
    THEN RAISE EXCEPTION 'Repeated post duplicated the journal'; END IF;
  PERFORM set_config('test.uid',auth_m::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c,fy,DATE '2026-01-01',lines,gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied OR (SELECT count(*) FROM bmk.opening_balance_requests WHERE tenant_id=t AND company_id=c)<>1
    THEN RAISE EXCEPTION 'A new request key duplicated already posted opening balances'; END IF;

  -- Reproduce a pre-existing journal from the old one-actor writer and ensure the
  -- request lifecycle refuses a second opening balance for that year.
  PERFORM set_config('test.uid',auth_p::text,true);
  PERFORM public.bmk_enter_opening_balances(t,c4,fy4,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash4,'debit','75','credit','0'),
      jsonb_build_object('account_id',equity4,'debit','0','credit','75')));
  PERFORM set_config('test.uid',auth_m::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_request_opening_balances(t,c4,fy4,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash4,'debit','75','credit','0'),
      jsonb_build_object('account_id',equity4,'debit','0','credit','75')),gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied OR EXISTS(SELECT 1 FROM bmk.opening_balance_requests WHERE tenant_id=t AND company_id=c4)
    THEN RAISE EXCEPTION 'Existing legacy opening balances were duplicated'; END IF;

  PERFORM set_config('test.uid',auth_m::text,true);
  result:=public.bmk_request_opening_balances(t,c2,fy2,DATE '2026-01-01',
    jsonb_build_array(jsonb_build_object('account_id',cash2,'debit','20','credit','0'),
      jsonb_build_object('account_id',equity2,'debit','0','credit','20')),req_key2);
  req2:=(result->>'request_id')::uuid;
  result:=public.bmk_action_opening_balance_request(t,c2,req2,'cancel','wrong company context');
  IF result->>'status'<>'CANCELLED' THEN RAISE EXCEPTION 'Scoped maker cancellation failed'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_action_opening_balance_request(t,c,req_id,'cancel','late cancel');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Posted request was cancellable'; END IF;

  IF has_table_privilege('authenticated','bmk.opening_balance_requests','SELECT')
    OR has_table_privilege('authenticated','bmk.opening_balance_requests','INSERT')
    OR has_table_privilege('anon','bmk.opening_balance_requests','SELECT')
    THEN RAISE EXCEPTION 'API role can access request internals directly'; END IF;
  IF has_function_privilege('authenticated','bmk.opening_balance_snapshot(uuid,uuid,uuid,date,jsonb,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.bmk_request_opening_balances(uuid,uuid,uuid,date,jsonb,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.bmk_action_opening_balance_request(uuid,uuid,uuid,text,text)','EXECUTE')
    THEN RAISE EXCEPTION 'Internal or anonymous opening balance function grant is too broad'; END IF;
  IF has_function_privilege('authenticated','public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb)','EXECUTE')
    THEN RAISE EXCEPTION 'Legacy one-actor opening balance writer remains executable'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_opening_balance_workspace(gen_random_uuid(),c);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant workspace read was accepted'; END IF;
  RAISE NOTICE 'PASS opening balance lifecycle: scope, exact balance, idempotency, distinct maker/checker/poster, atomic posting, and ACL';
END $test$;
ROLLBACK;
