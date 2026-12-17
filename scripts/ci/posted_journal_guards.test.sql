-- Disposable PostgreSQL 16 fixture. The first DO commits so the second
-- statement can test changes attempted after the posted journal's transaction.
\set ON_ERROR_STOP on
DO $seed$
DECLARE
  t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); p1 uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); capital uuid:=gen_random_uuid(); j uuid:=gen_random_uuid(); bad_j uuid;
  draft_j uuid:=gen_random_uuid(); denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'GUARD-'||t::text,'Disposable journal guard test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,p1,fy,'01',DATE '2026-01-01',DATE '2026-01-31',true),
          (t,c,p2,fy,'02',DATE '2026-02-01',DATE '2026-02-28',false);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,cash,'1000','Cash',true,true,'ASSET','D'),
          (t,c,capital,'3000','Capital',true,true,'EQUITY','C');
  denied:=false;
  BEGIN INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,status,request_key)
    VALUES(t,c,gen_random_uuid(),p1,DATE '2026-02-01','POSTED',gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Out-of-period direct posting accepted'; END IF;
  denied:=false;
  BEGIN INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,status,request_key)
    VALUES(t,c,gen_random_uuid(),p2,DATE '2026-02-15','POSTED',gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Closed-period direct posting accepted'; END IF;
  denied:=false;
  BEGIN INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,status,request_key)
    VALUES(t,c,gen_random_uuid(),gen_random_uuid(),DATE '2026-01-15','POSTED',gen_random_uuid());
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Foreign period direct posting accepted'; END IF;
  bad_j:=gen_random_uuid(); denied:=false;
  BEGIN
    INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,status,request_key)
      VALUES(t,c,bad_j,p1,DATE '2026-01-15','POSTED',gen_random_uuid());
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES(t,c,bad_j,1,cash,10,0),(t,c,bad_j,2,capital,0,9);
    SET CONSTRAINTS bmk.bmk_posted_journal_balanced IMMEDIATE;
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Unbalanced direct posting accepted'; END IF;
  bad_j:=gen_random_uuid(); denied:=false;
  BEGIN
    INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,status,request_key)
      VALUES(t,c,bad_j,p1,DATE '2026-01-15','POSTED',gen_random_uuid());
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES(t,c,bad_j,1,cash,10.001,0),(t,c,bad_j,2,capital,0,10.001);
    SET CONSTRAINTS bmk.bmk_posted_journal_balanced IMMEDIATE;
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Sub-cent direct posting accepted'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,status,request_key)
    VALUES(t,c,j,p1,DATE '2026-01-15','POSTED',gen_random_uuid());
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES(t,c,j,1,cash,10,0),(t,c,j,2,capital,0,10);
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,status,request_key)
    VALUES(t,c,draft_j,p1,DATE '2026-02-15','DRAFT',gen_random_uuid());
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES(t,c,draft_j,1,cash,5,0),(t,c,draft_j,2,capital,0,5);
  denied:=false;
  BEGIN UPDATE bmk.journal_entries SET status='POSTED' WHERE id=draft_j;
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Invalid draft transition accepted'; END IF;
  UPDATE bmk.journal_entries SET entry_date=DATE '2026-01-20',status='POSTED' WHERE id=draft_j;
  PERFORM set_config('test.guard_t',t::text,false);
  PERFORM set_config('test.guard_c',c::text,false);
  PERFORM set_config('test.guard_j',j::text,false);
  RAISE NOTICE 'PASS: valid direct posting and draft transition; invalid period/date, balance and precision blocked';
END $seed$;

DO $verify$
DECLARE
  t uuid:=current_setting('test.guard_t')::uuid; c uuid:=current_setting('test.guard_c')::uuid;
  j uuid:=current_setting('test.guard_j')::uuid; denied boolean; n int;
BEGIN
  denied:=false;
  BEGIN UPDATE bmk.journal_entries SET description='Changed' WHERE id=j;
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Posted journal update accepted'; END IF;
  denied:=false;
  BEGIN DELETE FROM bmk.journal_entries WHERE id=j;
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Posted journal delete accepted'; END IF;
  denied:=false;
  BEGIN UPDATE bmk.journal_lines SET debit=11 WHERE journal_id=j AND line_no=1;
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Posted line update accepted'; END IF;
  denied:=false;
  BEGIN DELETE FROM bmk.journal_lines WHERE journal_id=j AND line_no=1;
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Posted line delete accepted'; END IF;
  denied:=false;
  BEGIN INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    SELECT t,c,j,3,account_id,1,0 FROM bmk.journal_lines WHERE journal_id=j AND line_no=1;
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Posted line append after commit accepted'; END IF;
  SELECT count(*) INTO n FROM bmk.journal_lines WHERE journal_id=j;
  IF n<>2 THEN RAISE EXCEPTION 'Posted journal lines changed'; END IF;
  denied:=false;
  BEGIN EXECUTE 'TRUNCATE bmk.journal_lines';
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Journal line truncate accepted'; END IF;
  denied:=false;
  BEGIN EXECUTE 'TRUNCATE bmk.journal_entries';
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Journal entry truncate accepted'; END IF;
  RAISE NOTICE 'PASS: posted entry and lines immutable after commit, including truncate';
END $verify$;
-- Universal posting primitive regression: keep the internal writer private and
-- prove valid, balanced posting plus fail-closed authorization/scope/precision.
DO $upe$
DECLARE
  t uuid:=gen_random_uuid(); t_other uuid:=gen_random_uuid();
  g uuid:=gen_random_uuid(); g_other uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); c_other uuid:=gen_random_uuid();
  b_other uuid:=gen_random_uuid(); auth_p uuid:=gen_random_uuid(); user_p uuid:=gen_random_uuid();
  auth_m uuid:=gen_random_uuid(); user_m uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); fy_other uuid:=gen_random_uuid();
  period_open uuid:=gen_random_uuid(); period_closed uuid:=gen_random_uuid(); period_other uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); equity uuid:=gen_random_uuid(); other_cash uuid:=gen_random_uuid();
  event_id uuid:=gen_random_uuid(); v_journal_id uuid; denied boolean; journal_count integer;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES
    (t,'UPE-'||t::text,'Posting primitive test'),(t_other,'UPE-OTHER-'||t_other::text,'Other tenant');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES
    (t,g,'G','Posting group'),(t_other,g_other,'G','Other group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t,c,g,'C','Posting company','AED'),(t_other,c_other,g_other,'C','Other company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name)
    VALUES(t_other,c_other,b_other,'OTHER','Other company branch');
  INSERT INTO auth.users(id) VALUES(auth_p),(auth_m);
  INSERT INTO bmk.users(id) VALUES(user_p),(user_m);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(auth_p,user_p),(auth_m,user_m);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,user_p,true),(t,user_m,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id)
    VALUES(t,user_p,'journal_poster',c),(t,user_m,'journal_maker',c);
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed) VALUES
    (t,c,fy,'FY-UPE',DATE '2026-01-01',DATE '2026-12-31',false),
    (t_other,c_other,fy_other,'FY-UPE-OTHER',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open) VALUES
    (t,c,period_open,fy,'OPEN',DATE '2026-01-01',DATE '2026-06-30',true),
    (t,c,period_closed,fy,'CLOSED',DATE '2026-07-01',DATE '2026-12-31',false),
    (t_other,c_other,period_other,fy_other,'OTHER',DATE '2026-01-01',DATE '2026-12-31',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side) VALUES
    (t,c,cash,'1000','Cash',true,true,'ASSET','D'),
    (t,c,equity,'3000','Equity',true,true,'EQUITY','C'),
    (t_other,c_other,other_cash,'1000','Other cash',true,true,'ASSET','D');

  PERFORM set_config('test.uid',auth_p::text,true);
  IF has_function_privilege('authenticated',
       'bmk.post_balanced_journal(uuid,uuid,uuid,uuid,date,text,uuid,text,uuid,jsonb)','EXECUTE')
     OR has_function_privilege('anon',
       'bmk.post_balanced_journal(uuid,uuid,uuid,uuid,date,text,uuid,text,uuid,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Internal balanced-posting primitive is directly executable by API roles';
  END IF;

  v_journal_id:=bmk.post_balanced_journal(t,c,NULL,period_open,DATE '2026-03-15','UPE valid',user_p,
    'upe_ci',event_id,jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',12.34,'credit',0),
      jsonb_build_object('account_id',equity,'debit',0,'credit',12.34)));
  IF NOT EXISTS (
    SELECT 1 FROM bmk.journal_entries je
    WHERE je.tenant_id=t AND je.company_id=c AND je.id=v_journal_id AND je.status='POSTED'
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.journal_lines jl WHERE jl.tenant_id=t AND jl.company_id=c
      AND jl.journal_id=v_journal_id GROUP BY jl.journal_id
    HAVING count(*)=2 AND sum(jl.debit)=12.34 AND sum(jl.credit)=12.34
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.audit_events ae WHERE ae.tenant_id=t AND ae.company_id=c
      AND ae.action='journal.post' AND ae.entity_type='upe_ci' AND ae.entity_id=event_id
  ) THEN RAISE EXCEPTION 'Valid UPE call did not create one balanced posted journal and audit record'; END IF;

  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,period_open,DATE '2026-03-15','UPE unbalanced',user_p,
    'upe_ci',gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',12,'credit',0),
      jsonb_build_object('account_id',equity,'debit',0,'credit',11)));
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'UPE accepted unbalanced lines'; END IF;

  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,period_open,DATE '2026-03-15','UPE subprecision',user_p,
    'upe_ci',gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',12.341,'credit',0),
      jsonb_build_object('account_id',equity,'debit',0,'credit',12.341)));
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'UPE accepted sub-currency precision'; END IF;

  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,period_open,DATE '2026-03-15','UPE foreign account',user_p,
    'upe_ci',gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',other_cash,'debit',12,'credit',0),
      jsonb_build_object('account_id',equity,'debit',0,'credit',12)));
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'UPE accepted an account from another tenant/company'; END IF;

  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,period_closed,DATE '2026-08-15','UPE closed period',user_p,
    'upe_ci',gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',12,'credit',0),
      jsonb_build_object('account_id',equity,'debit',0,'credit',12)));
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'UPE accepted a closed period'; END IF;

  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t_other,c_other,NULL,period_other,DATE '2026-03-15','UPE forged tenant',user_p,
    'upe_ci',gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',other_cash,'debit',12,'credit',0),
      jsonb_build_object('account_id',other_cash,'debit',0,'credit',12)));
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'UPE allowed an actor to post in another tenant'; END IF;

  PERFORM set_config('test.uid',auth_m::text,true);
  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,period_open,DATE '2026-03-15','UPE maker without poster',user_m,
    'upe_ci',gen_random_uuid(),jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',12,'credit',0),
      jsonb_build_object('account_id',equity,'debit',0,'credit',12)));
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Journal maker bypassed the poster permission'; END IF;

  SELECT count(*) INTO journal_count FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c;
  IF journal_count<>1 THEN RAISE EXCEPTION 'Rejected UPE calls left partial journal rows'; END IF;
  RAISE NOTICE 'PASS: UPE balances, currency precision, account/tenant scope, open-period, poster authorization, API ACL and atomic failures';
END $upe$;

-- Roll back this isolated authorization fixture so CI leaves no test tenant behind.
BEGIN;
-- Branch-scoped manual-journal authorization: a checker assigned only to
-- branch B must not approve a submitted journal from sibling branch A.
DO $branch_scope$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  branch_a uuid:=gen_random_uuid(); branch_b uuid:=gen_random_uuid();
  auth_maker uuid:=gen_random_uuid(); user_maker uuid:=gen_random_uuid();
  auth_checker uuid:=gen_random_uuid(); user_checker uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); period_id uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); equity uuid:=gen_random_uuid();
  entry_id uuid; transition_result text; denied boolean;
  entry_status text; approved_actor uuid;
  balanced_lines jsonb;
BEGIN
  INSERT INTO bmk.tenants(id,code,name)
    VALUES(t,'BRANCH-SCOPE-'||t::text,'Disposable branch-role scope test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name)
    VALUES(t,g,'BRANCH-SCOPE-G','Branch scope group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
    VALUES(t,c,g,'BRANCH-SCOPE-C','Branch scope company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES
    (t,c,branch_a,'BRANCH-A','Branch A'),
    (t,c,branch_b,'BRANCH-B','Branch B');
  INSERT INTO auth.users(id) VALUES(auth_maker),(auth_checker);
  INSERT INTO bmk.users(id) VALUES(user_maker),(user_checker);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES
    (auth_maker,user_maker),(auth_checker,user_checker);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES
    (t,user_maker,true),(t,user_checker,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id,branch_id) VALUES
    (t,user_maker,'journal_maker',c,branch_a),
    (t,user_checker,'journal_checker',c,branch_b);
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'BRANCH-FY',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,period_id,fy,'BRANCH-P01',DATE '2026-01-01',DATE '2026-12-31',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
    VALUES
      (t,c,cash,'BRANCH-1000','Cash',true,true,'ASSET','D'),
      (t,c,equity,'BRANCH-3000','Equity',true,true,'EQUITY','C');
  balanced_lines:=jsonb_build_array(
    jsonb_build_object('account_id',cash,'debit',12.34,'credit',0),
    jsonb_build_object('account_id',equity,'debit',0,'credit',12.34));

  PERFORM set_config('test.uid',auth_maker::text,true);
  entry_id:=public.bmk_create_journal(
    t,c,branch_a,period_id,DATE '2026-06-10','Branch A journal',gen_random_uuid(),balanced_lines);
  transition_result:=public.bmk_transition_journal(t,c,branch_a,entry_id,'submit');
  IF transition_result IS DISTINCT FROM 'SUBMITTED' THEN
    RAISE EXCEPTION 'Branch A maker could not submit its journal';
  END IF;

  PERFORM set_config('test.uid',auth_checker::text,true);
  IF bmk.journal_actor(t,c,branch_b,'journal.check') IS DISTINCT FROM user_checker
     OR bmk.journal_actor(t,c,branch_a,'journal.check') IS NOT NULL THEN
    RAISE EXCEPTION 'Branch checker permission was not isolated to its assigned branch';
  END IF;

  denied:=false;
  BEGIN
    PERFORM public.bmk_transition_journal(t,c,branch_a,entry_id,'approve');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'Branch B checker approved Branch A journal using Branch A scope';
  END IF;

  denied:=false;
  BEGIN
    PERFORM public.bmk_transition_journal(t,c,branch_b,entry_id,'approve');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'Branch B checker accessed Branch A journal by changing branch parameter';
  END IF;

  SELECT status,approved_by INTO entry_status,approved_actor
    FROM bmk.journal_entries
    WHERE tenant_id=t AND company_id=c AND id=entry_id;
  IF entry_status IS DISTINCT FROM 'SUBMITTED' OR approved_actor IS NOT NULL THEN
    RAISE EXCEPTION 'Rejected cross-branch approval changed journal state';
  END IF;
  RAISE NOTICE 'PASS: branch-A maker submits; branch-B checker is denied direct and parameter-tampered approval';
END $branch_scope$;

-- FIN-001 regression: a five-level COA must allow detail posting only.
-- Every header deliberately keeps is_postable=true at fixture insertion time;
-- the journal-line trigger must still reject it because it has children.
DO $coa_leaf_hierarchy$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); c_other uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); period_id uuid:=gen_random_uuid();
  root_id uuid:=gen_random_uuid(); level2_id uuid:=gen_random_uuid();
  level3_id uuid:=gen_random_uuid(); level4_id uuid:=gen_random_uuid();
  leaf_id uuid:=gen_random_uuid(); other_account_id uuid:=gen_random_uuid();
  journal_id uuid:=gen_random_uuid(); denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name)
    VALUES(t,'COA-LEAF-'||t::text,'Disposable COA hierarchy test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name)
    VALUES(t,g,'COA-G','COA hierarchy group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t,c,g,'COA-C','COA hierarchy company','AED'),
    (t,c_other,g,'COA-C-OTHER','Other company in same tenant','AED');
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'COA-FY',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,period_id,fy,'COA-P01',DATE '2026-01-01',DATE '2026-12-31',true);

  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
    VALUES
      (t,c,root_id,NULL,'COA-1','Root header',true,true,'ASSET','D'),
      (t,c,level2_id,root_id,'COA-1-1','Level 2 header',true,true,'ASSET','D'),
      (t,c,level3_id,level2_id,'COA-1-1-1','Level 3 header',true,true,'ASSET','D'),
      (t,c,level4_id,level3_id,'COA-1-1-1-1','Level 4 header',true,true,'ASSET','D'),
      (t,c,leaf_id,level4_id,'COA-1-1-1-1-1','Level 5 detail',true,true,'ASSET','D'),
      (t,c_other,other_account_id,NULL,'COA-OTHER','Other-company account',true,true,'ASSET','D');

  IF NOT (
    SELECT count(*)=5
    FROM bmk.chart_of_accounts a
    WHERE a.tenant_id=t AND a.company_id=c
  ) OR NOT EXISTS (
    SELECT 1 FROM bmk.chart_of_accounts a
    WHERE a.tenant_id=t AND a.company_id=c AND a.id=leaf_id AND a.parent_id=level4_id
  ) THEN
    RAISE EXCEPTION 'Five-level COA fixture was not created';
  END IF;

  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,status,request_key)
    VALUES(t,c,journal_id,period_id,DATE '2026-06-30','DRAFT',gen_random_uuid());

  -- A detail account at depth five remains eligible for a journal line.
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES(t,c,journal_id,1,leaf_id,1,0);

  denied:=false;
  BEGIN
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES(t,c,journal_id,2,root_id,1,0);
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'COA root/header accepted a journal line'; END IF;

  denied:=false;
  BEGIN
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES(t,c,journal_id,3,level4_id,1,0);
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Depth-four header accepted a journal line'; END IF;

  denied:=false;
  BEGIN
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES(t,c,journal_id,4,other_account_id,1,0);
  EXCEPTION WHEN foreign_key_violation THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Journal line accepted an account from another company'; END IF;

  RAISE NOTICE 'PASS: FIN-001 five-level hierarchy, leaf-only posting, and same-company account scope';
END $coa_leaf_hierarchy$;

ROLLBACK;
