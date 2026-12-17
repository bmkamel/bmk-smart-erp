-- VAT return (0068): tagged lines, untagged lines on a tax code's account with the base
-- derived from the rate, no double-count when codes share an account, draft exclusion, and
-- post_balanced_journal persisting optional tax_code_id/tax_base.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); period_id uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); revenue uuid:=gen_random_uuid(); expense uuid:=gen_random_uuid();
  vat_out_acct uuid:=gen_random_uuid(); vat_in_acct uuid:=gen_random_uuid(); vat_shared_acct uuid:=gen_random_uuid();
  out_code uuid:=gen_random_uuid(); out_dup_code uuid:=gen_random_uuid(); in_code uuid:=gen_random_uuid();
  sh_out_code uuid:=gen_random_uuid(); sh_in_code uuid:=gen_random_uuid();
  j_tagged uuid:=gen_random_uuid(); j_untagged_out uuid:=gen_random_uuid(); j_untagged_in uuid:=gen_random_uuid();
  j_shared_out uuid:=gen_random_uuid(); j_shared_in uuid:=gen_random_uuid(); j_draft uuid:=gen_random_uuid();
  actor uuid:=gen_random_uuid(); auth_actor uuid:=gen_random_uuid();
  posted_j uuid; result jsonb; by_code_tax numeric; out_line jsonb; denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'VAT-'||t::text,'VAT return test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,period_id,fy,'2026',DATE '2026-01-01',DATE '2026-12-31',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,cash,'1000','Cash',true,true,'ASSET','D'),
          (t,c,revenue,'4000','Revenue',true,true,'REVENUE','C'),
          (t,c,expense,'5000','Expense',true,true,'EXPENSE','D'),
          (t,c,vat_out_acct,'2110','VAT output',true,true,'LIABILITY','C'),
          (t,c,vat_in_acct,'1160','VAT input',true,true,'ASSET','D'),
          (t,c,vat_shared_acct,'2120','VAT control',true,true,'LIABILITY','C');
  -- OUT5 and OUT5B share the output account (untagged line must count once, under OUT5);
  -- SH-OUT/SH-IN share one control account (side decides the kind).
  INSERT INTO bmk.tax_codes(tenant_id,company_id,id,code,name,rate_percent,active,kind,account_id)
    VALUES(t,c,out_code,'OUT5','Output 5%',5,true,'OUTPUT',vat_out_acct),
          (t,c,out_dup_code,'OUT5B','Output 5% duplicate account',5,true,'OUTPUT',vat_out_acct),
          (t,c,in_code,'IN5','Input 5%',5,true,'INPUT',vat_in_acct),
          (t,c,sh_out_code,'SH-OUT','Shared output 5%',5,true,'OUTPUT',vat_shared_acct),
          (t,c,sh_in_code,'SH-IN','Shared input 5%',5,true,'INPUT',vat_shared_acct);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t,current_date-1,current_date+10,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'gl',true);
  INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES(t,c,'gl',true);
  INSERT INTO auth.users(id,email) VALUES(auth_actor,'vat-'||auth_actor::text||'@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(actor,'Poster');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(auth_actor,actor);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,actor,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id)
    VALUES(t,actor,'journal_poster',c),(t,actor,'ledger_reader',c);
  PERFORM set_config('test.uid',auth_actor::text,true);

  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,period_id,entry_date,description,status,request_key,created_by,approved_by,posted_by,posted_at)
    VALUES(t,c,j_tagged,period_id,DATE '2026-02-10','Tagged sale','POSTED',gen_random_uuid(),actor,actor,actor,now()),
          (t,c,j_untagged_out,period_id,DATE '2026-02-11','Untagged sale','POSTED',gen_random_uuid(),actor,actor,actor,now()),
          (t,c,j_untagged_in,period_id,DATE '2026-02-12','Untagged purchase','POSTED',gen_random_uuid(),actor,actor,actor,now()),
          (t,c,j_shared_out,period_id,DATE '2026-02-13','Shared-account sale','POSTED',gen_random_uuid(),actor,actor,actor,now()),
          (t,c,j_shared_in,period_id,DATE '2026-02-14','Shared-account purchase','POSTED',gen_random_uuid(),actor,actor,actor,now()),
          (t,c,j_draft,period_id,DATE '2026-02-15','Draft sale','DRAFT',gen_random_uuid(),actor,NULL,NULL,NULL);
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,tax_code_id,tax_base)
    VALUES(t,c,j_tagged,1,cash,1050,0,NULL,NULL),
          (t,c,j_tagged,2,revenue,0,1000,NULL,NULL),
          (t,c,j_tagged,3,vat_out_acct,0,50,out_code,1000),
          (t,c,j_untagged_out,1,cash,525,0,NULL,NULL),
          (t,c,j_untagged_out,2,revenue,0,500,NULL,NULL),
          (t,c,j_untagged_out,3,vat_out_acct,0,25,NULL,NULL),
          (t,c,j_untagged_in,1,expense,200,0,NULL,NULL),
          (t,c,j_untagged_in,2,vat_in_acct,10,0,NULL,NULL),
          (t,c,j_untagged_in,3,cash,0,210,NULL,NULL),
          (t,c,j_shared_out,1,cash,210,0,NULL,NULL),
          (t,c,j_shared_out,2,revenue,0,200,NULL,NULL),
          (t,c,j_shared_out,3,vat_shared_acct,0,10,NULL,NULL),
          (t,c,j_shared_in,1,expense,80,0,NULL,NULL),
          (t,c,j_shared_in,2,vat_shared_acct,4,0,NULL,NULL),
          (t,c,j_shared_in,3,cash,0,84,NULL,NULL),
          (t,c,j_draft,1,cash,20979,0,NULL,NULL),
          (t,c,j_draft,2,revenue,0,19980,NULL,NULL),
          (t,c,j_draft,3,vat_out_acct,0,999,NULL,NULL);

  -- Posting primitive persists the optional tag/base.
  posted_j:=bmk.post_balanced_journal(t,c,NULL,period_id,DATE '2026-02-20','Posted tagged sale',
    actor,'test',NULL,jsonb_build_array(
      jsonb_build_object('account_id',cash,'debit',315,'credit',0),
      jsonb_build_object('account_id',revenue,'debit',0,'credit',300),
      jsonb_build_object('account_id',vat_out_acct,'debit',0,'credit',15,
        'tax_code_id',out_code,'tax_base',300)));
  IF NOT EXISTS (SELECT 1 FROM bmk.journal_lines
      WHERE journal_id=posted_j AND account_id=vat_out_acct
        AND tax_code_id=out_code AND tax_base=300)
    THEN RAISE EXCEPTION 'post_balanced_journal did not persist tax_code_id/tax_base'; END IF;

  -- A base without a code, and a code outside the company, are rejected.
  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,period_id,DATE '2026-02-21','Base without code',
      actor,'test',NULL,jsonb_build_array(
        jsonb_build_object('account_id',cash,'debit',105,'credit',0),
        jsonb_build_object('account_id',vat_out_acct,'debit',0,'credit',105,'tax_base',100)));
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'tax_base without tax_code_id accepted'; END IF;
  denied:=false;
  BEGIN PERFORM bmk.post_balanced_journal(t,c,NULL,period_id,DATE '2026-02-21','Foreign code',
      actor,'test',NULL,jsonb_build_array(
        jsonb_build_object('account_id',cash,'debit',105,'credit',0),
        jsonb_build_object('account_id',vat_out_acct,'debit',0,'credit',105,
          'tax_code_id',gen_random_uuid(),'tax_base',100)));
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'foreign tax_code_id accepted'; END IF;

  -- output: 50 tagged + 25 untagged (once, despite OUT5B) + 10 shared credit + 15 posted = 100
  -- output base: 1000 stored + 500 derived + 200 derived + 300 stored = 2000
  -- input: 10 untagged + 4 shared debit = 14; input base: 200 + 80 derived = 280; net 86.
  result:=public.bmk_vat_return(t,c,DATE '2026-02-01',DATE '2026-02-28');
  IF (result->>'output_tax')::numeric IS DISTINCT FROM 100
    OR (result->>'output_base')::numeric IS DISTINCT FROM 2000
    OR (result->>'input_tax')::numeric IS DISTINCT FROM 14
    OR (result->>'input_base')::numeric IS DISTINCT FROM 280
    OR (result->>'withholding')::numeric IS DISTINCT FROM 0
    OR (result->>'net_payable')::numeric IS DISTINCT FROM 86
    THEN RAISE EXCEPTION 'VAT return totals wrong (draft/double-count/derivation): %',result; END IF;
  SELECT value INTO out_line FROM jsonb_array_elements(result->'by_code') WHERE value->>'code'='OUT5';
  IF (out_line->>'tax')::numeric IS DISTINCT FROM 90
    OR (out_line->>'base')::numeric IS DISTINCT FROM 1800
    THEN RAISE EXCEPTION 'OUT5 by_code wrong: %',result->'by_code'; END IF;
  SELECT coalesce(sum((value->>'tax')::numeric),0) INTO by_code_tax
    FROM jsonb_array_elements(result->'by_code');
  IF by_code_tax IS DISTINCT FROM 114
    THEN RAISE EXCEPTION 'by_code does not reconcile to totals: %',result->'by_code'; END IF;
  RAISE NOTICE 'PASS: VAT tagged + untagged-by-account, derived base, no double-count, draft excluded, posting persists tag';
END $test$;
ROLLBACK;
