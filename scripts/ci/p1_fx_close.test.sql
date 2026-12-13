-- P1 RPC acceptance tests. Run only against a throwaway DB after scripts/ci/apply_chain.sh.
-- All fixtures are rolled back; auth.uid() uses the committed test.uid fixture.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); fy uuid:=gen_random_uuid();
  p1 uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid();
  a_cash uuid:=gen_random_uuid(); a_gain uuid:=gen_random_uuid(); a_loss uuid:=gen_random_uuid(); a_eq uuid:=gen_random_uuid();
  bank uuid:=gen_random_uuid(); j uuid:=gen_random_uuid(); j2 uuid; draft uuid:=gen_random_uuid();
  m uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); p uuid:=gen_random_uuid();
  am uuid:=gen_random_uuid(); ak uuid:=gen_random_uuid(); ap uuid:=gen_random_uuid();
  r uuid; r2 uuid; close_id uuid; q jsonb; task text; n numeric; denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'TEST-FX-'||t::text,'P1 disposable fixture');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Test group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'CO','Test company','AED');
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,p1,fy,'01',DATE '2026-01-01',DATE '2026-01-31',true),(t,c,p2,fy,'02',DATE '2026-02-01',DATE '2026-02-28',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side,open_item_managed)
    VALUES(t,c,a_cash,'1000','USD bank',true,true,'ASSET','D',false),
          (t,c,a_gain,'4000','FX gain',true,true,'REVENUE','C',false),
          (t,c,a_loss,'5000','FX loss',true,true,'EXPENSE','D',false),
          (t,c,a_eq,'3000','Capital',true,true,'EQUITY','C',false);
  INSERT INTO bmk.cash_accounts(tenant_id,company_id,id,code,name,gl_account_id,currency,active)
    VALUES(t,c,bank,'USD-BANK','USD bank',a_cash,'USD',true);
  INSERT INTO bmk.exchange_rates(tenant_id,company_id,from_code,to_code,rate_date,rate)
    VALUES(t,c,'USD','AED',DATE '2026-01-31',3.8),(t,c,'USD','AED',DATE '2026-02-28',3.6);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t,current_date-1,current_date+10,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'gl',true);
  INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES(t,c,'gl',true);
  INSERT INTO auth.users(id,email) VALUES(am,'maker-'||am::text||'@example.invalid'),(ak,'checker-'||ak::text||'@example.invalid'),(ap,'poster-'||ap::text||'@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(m,'Maker'),(k,'Checker'),(p,'Poster');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(am,m),(ak,k),(ap,p);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,m,true),(t,k,true),(t,p,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id)
    VALUES(t,m,'journal_maker',c),(t,m,'journal_checker',c),(t,k,'journal_checker',c),(t,k,'journal_poster',c),(t,p,'journal_poster',c);
  -- Seed source journal explicitly as fixture only, including foreign transaction currency metadata.
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,description,status,request_key,created_by,approved_by,posted_by,posted_at)
    VALUES(t,c,j,p1,DATE '2026-01-15','FX test source','POSTED',gen_random_uuid(),m,k,p,now());
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,txn_currency,txn_rate,txn_debit,txn_credit)
    VALUES(t,c,j,1,a_cash,370,0,'USD',3.7,100,0),(t,c,j,2,a_eq,0,370,'USD',3.7,0,100);
  IF has_function_privilege('authenticated','bmk.fx_cash_snapshot(uuid,uuid,uuid,date,uuid,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.bmk_prepare_fx_revaluation(uuid,uuid,uuid,date,uuid,uuid)','EXECUTE')
    OR has_table_privilege('authenticated','bmk.fx_revaluation_runs','SELECT')
    OR has_table_privilege('authenticated','bmk.period_close_cases','SELECT')
    THEN RAISE EXCEPTION 'Private function/table grant regression'; END IF;

  -- Shared posting primitive: reject invalid dates, hidden rounding differences and caller spoofing.
  PERFORM set_config('test.uid',ap::text,true);
  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,p1,DATE '2026-02-02','Out of period',p,'test',NULL,
    jsonb_build_array(jsonb_build_object('account_id',a_cash,'debit',10,'credit',0),
                      jsonb_build_object('account_id',a_eq,'debit',0,'credit',10)));
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Out-of-period journal accepted'; END IF;
  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,p1,DATE '2026-01-20','Rounding gap',p,'test',NULL,
    jsonb_build_array(jsonb_build_object('account_id',a_cash,'debit',10.001,'credit',0),
                      jsonb_build_object('account_id',a_eq,'debit',0,'credit',10)));
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Sub-cent imbalance accepted'; END IF;
  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,p1,DATE '2026-01-20','Spoofed actor',m,'test',NULL,
    jsonb_build_array(jsonb_build_object('account_id',a_cash,'debit',10,'credit',0),
                      jsonb_build_object('account_id',a_eq,'debit',0,'credit',10)));
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Spoofed posting actor accepted'; END IF;
  IF has_function_privilege('authenticated','bmk.post_balanced_journal(uuid,uuid,uuid,uuid,date,text,uuid,text,uuid,jsonb)','EXECUTE')
    THEN RAISE EXCEPTION 'Shared posting function exposed to authenticated'; END IF;
  RAISE NOTICE 'PASS: shared posting date, precision, actor and private grants';

  PERFORM set_config('test.uid',am::text,true);
  r:=public.bmk_prepare_fx_revaluation(t,c,bank,DATE '2026-01-31',a_gain,a_loss);
  q:=public.bmk_fx_revaluation_workspace(t,c);
  IF (q->'runs'->0->>'difference')::numeric IS DISTINCT FROM 10 THEN RAISE EXCEPTION 'FX preview must be +10: %',q; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_prepare_fx_revaluation(t,c,bank,DATE '2026-01-31',a_gain,a_loss);
    EXCEPTION WHEN unique_violation THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Duplicate run accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_fx_revaluation_action(t,c,r,'approve');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Maker self-approval accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_fx_revaluation_workspace(gen_random_uuid(),c);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant workspace accepted'; END IF;
  PERFORM set_config('test.uid',ak::text,true);
  q:=public.bmk_fx_revaluation_action(t,c,r,'approve');
  IF q->>'status' IS DISTINCT FROM 'APPROVED' THEN RAISE EXCEPTION 'Approval failed: %',q; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_fx_revaluation_action(t,c,r,'post');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Approver allowed to post'; END IF;
  PERFORM set_config('test.uid',ap::text,true);
  UPDATE bmk.exchange_rates SET rate=3.81 WHERE tenant_id=t AND company_id=c AND rate_date=DATE '2026-01-31';
  denied:=false;
  BEGIN PERFORM public.bmk_fx_revaluation_action(t,c,r,'post');
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Changed rate did not invalidate approved snapshot'; END IF;
  UPDATE bmk.exchange_rates SET rate=3.8 WHERE tenant_id=t AND company_id=c AND rate_date=DATE '2026-01-31';
  q:=public.bmk_fx_revaluation_action(t,c,r,'post'); j2:=(q->>'journal_id')::uuid;
  IF q->>'status' IS DISTINCT FROM 'POSTED' OR j2 IS NULL THEN RAISE EXCEPTION 'Posting failed: %',q; END IF;
  q:=public.bmk_fx_revaluation_action(t,c,r,'post');
  IF (q->>'journal_id')::uuid IS DISTINCT FROM j2 THEN RAISE EXCEPTION 'Retry duplicated journal'; END IF;
  SELECT sum(jl.debit-jl.credit) INTO n FROM bmk.journal_lines jl WHERE jl.tenant_id=t AND jl.company_id=c AND jl.journal_id=j2 AND jl.account_id=a_cash;
  IF n IS DISTINCT FROM 10 THEN RAISE EXCEPTION 'Gain direction incorrect: %',n; END IF;
  SELECT sum(jl.debit-jl.credit) INTO n FROM bmk.journal_lines jl WHERE jl.tenant_id=t AND jl.company_id=c AND jl.journal_id=j2 AND jl.account_id=a_gain;
  IF n IS DISTINCT FROM -10 THEN RAISE EXCEPTION 'Gain account credit incorrect: %',n; END IF;

  PERFORM set_config('test.uid',am::text,true);
  r2:=public.bmk_prepare_fx_revaluation(t,c,bank,DATE '2026-02-28',a_gain,a_loss);
  q:=public.bmk_fx_revaluation_workspace(t,c);
  IF (q->'runs'->0->>'difference')::numeric IS DISTINCT FROM -20 THEN RAISE EXCEPTION 'Prior valuation must be included in carrying amount: %',q; END IF;
  PERFORM set_config('test.uid',ak::text,true); PERFORM public.bmk_fx_revaluation_action(t,c,r2,'approve');
  PERFORM set_config('test.uid',ap::text,true); q:=public.bmk_fx_revaluation_action(t,c,r2,'post');
  SELECT sum(jl.debit-jl.credit) INTO n FROM bmk.journal_lines jl WHERE jl.tenant_id=t AND jl.company_id=c AND jl.journal_id=(q->>'journal_id')::uuid AND jl.account_id=a_loss;
  IF n IS DISTINCT FROM 20 THEN RAISE EXCEPTION 'Loss account debit incorrect: %',n; END IF;
  SELECT sum(jl.debit-jl.credit) INTO n FROM bmk.journal_lines jl WHERE jl.tenant_id=t AND jl.company_id=c AND jl.account_id=a_cash;
  IF n IS DISTINCT FROM 360 THEN RAISE EXCEPTION 'Cash carrying balance must be 360: %',n; END IF;

  UPDATE bmk.company_module_activations SET enabled=false WHERE tenant_id=t AND company_id=c AND module_code='gl';
  denied:=false;
  BEGIN PERFORM public.bmk_fx_revaluation_workspace(t,c);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Disabled GL module bypass'; END IF;
  UPDATE bmk.company_module_activations SET enabled=true WHERE tenant_id=t AND company_id=c AND module_code='gl';
  UPDATE bmk.tenant_subscriptions SET status='SUSPENDED' WHERE tenant_id=t;
  denied:=false;
  BEGIN PERFORM public.bmk_fx_revaluation_workspace(t,c);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Suspended subscription bypass'; END IF;
  UPDATE bmk.tenant_subscriptions SET status='ACTIVE' WHERE tenant_id=t;
  RAISE NOTICE 'PASS: FX gain/loss, prior carrying balance, duplicate/retry, stale rate, SoD, tenant and entitlement tests';

  PERFORM set_config('test.uid',am::text,true);
  close_id:=public.bmk_start_period_close(t,c,p1);
  IF public.bmk_start_period_close(t,c,p1) IS DISTINCT FROM close_id THEN RAISE EXCEPTION 'Close start not idempotent'; END IF;
  PERFORM set_config('test.uid',ak::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_review_period_close(t,c,close_id);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Incomplete checklist accepted'; END IF;
  PERFORM set_config('test.uid',am::text,true);
  FOR task IN SELECT ct.task_code FROM bmk.period_close_tasks ct WHERE ct.case_id=close_id LOOP
    PERFORM public.bmk_attest_period_close_task(t,c,close_id,task,'Synthetic fixture evidence only');
  END LOOP;
  denied:=false;
  BEGIN PERFORM public.bmk_review_period_close(t,c,close_id);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Close maker self-review accepted'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,description,status,request_key,created_by)
    VALUES(t,c,draft,p1,DATE '2026-01-20','Blocking test draft','DRAFT',gen_random_uuid(),m);
  PERFORM set_config('test.uid',ak::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_review_period_close(t,c,close_id);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Pending journal did not block close review'; END IF;
  DELETE FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c AND id=draft; -- disposable fixture only
  q:=public.bmk_review_period_close(t,c,close_id);
  IF q->>'status' IS DISTINCT FROM 'REVIEWED' OR (q->>'period_locked')::boolean IS DISTINCT FROM false
    OR NOT EXISTS(SELECT 1 FROM bmk.fiscal_periods fp WHERE fp.id=p1 AND fp.is_open)
    THEN RAISE EXCEPTION 'Readiness must not lock period: %',q; END IF;
  q:=public.bmk_period_close_workspace(t,c,p1);
  IF (q->'cases'->0->>'status') IS DISTINCT FROM 'REVIEWED' THEN RAISE EXCEPTION 'Reviewed case not returned: %',q; END IF;
  PERFORM set_config('test.uid',am::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_attest_period_close_task(t,c,close_id,'BANK_RECONCILIATION','Change after review');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Reviewed checklist was mutable'; END IF;
  RAISE NOTICE 'PASS: period close preparation, evidence gate, independent review, draft blocking, and no real period lock';
END $test$;
ROLLBACK;
