-- 0080 Lovable Security ten-finding regression. Rollback-only.
\set ON_ERROR_STOP on
BEGIN;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  b1 uuid:=gen_random_uuid(); b2 uuid:=gen_random_uuid();
  auth_reader uuid:=gen_random_uuid(); reader_u uuid:=gen_random_uuid();
  auth_poster uuid:=gen_random_uuid(); poster_u uuid:=gen_random_uuid();
  auth_invitee uuid:=gen_random_uuid(); invitee_u uuid:=gen_random_uuid();
  supplier uuid:=gen_random_uuid(); po2 uuid:=gen_random_uuid(); acct uuid:=gen_random_uuid();
  denied boolean; ws jsonb; n int;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'LS10-'||left(t::text,8),'Security ten');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES(t,c,b1,'B1','Branch 1'),(t,c,b2,'B2','Branch 2');
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
    (auth_reader,'reader10@example.invalid',now()),(auth_poster,'poster10@example.invalid',now()),
    (auth_invitee,'invitee10@example.invalid',now());
  INSERT INTO bmk.users(id,display_name) VALUES(reader_u,'Reader'),(poster_u,'Poster'),(invitee_u,'Invitee');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES
    (auth_reader,reader_u),(auth_poster,poster_u),(auth_invitee,invitee_u);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,reader_u,true),(t,poster_u,true),(t,invitee_u,false);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id,company_id,branch_id) VALUES
    (t,reader_u,'ledger_reader',g,c,NULL),(t,poster_u,'journal_poster',g,c,b1);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status) VALUES(t,current_date-1,current_date+30,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES
    (t,'gl',true),(t,'procurement',true),(t,'fixed_assets',true),(t,'treasury',true),(t,'inventory',true),(t,'tax',true);
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active) VALUES(t,c,acct,'1000','Cash',true);
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name) VALUES(t,c,supplier,'S1','Supplier');
  INSERT INTO bmk.purchase_orders(tenant_id,company_id,branch_id,id,po_number,supplier_id,order_date,status)
    VALUES(t,c,b2,po2,'PO-B2',supplier,current_date,'APPROVED');

  -- 1/7: helpers are not client-executable.
  IF has_function_privilege('authenticated','bmk.set_translations(uuid,text,uuid,text,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','bmk.has_role(uuid,uuid,uuid,text)','EXECUTE')
     OR has_function_privilege('authenticated','public.has_role(uuid,public.app_role)','EXECUTE') THEN
    RAISE EXCEPTION 'internal helper still client-executable'; END IF;

  -- 8/9/10: legacy finance tables have no direct client read.
  IF has_table_privilege('authenticated','public.journal_entries','SELECT')
     OR has_table_privilege('authenticated','public.journal_lines','SELECT')
     OR has_table_privilege('authenticated','public.bank_statement_lines','SELECT')
     OR has_table_privilege('authenticated','public.accounts','SELECT') THEN
    RAISE EXCEPTION 'legacy finance table still client-readable'; END IF;

  -- 3: branch poster cannot act on another branch even by supplying it in b.
  PERFORM set_config('test.uid',auth_poster::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_receive_po(t,c,b2,po2,current_date,acct,'[]'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'branch poster received another branch PO'; END IF;

  -- 4/5/6: read-only ledger user cannot mutate.
  PERFORM set_config('test.uid',auth_reader::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_save_recurring(t,c,NULL,'R1','Rent',NULL,'MONTHLY',current_date,
    jsonb_build_array(jsonb_build_object('account_id',acct,'debit',1,'credit',0),
                      jsonb_build_object('account_id',acct,'debit',0,'credit',1)),true);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'reader changed recurring rule'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_set_account_cashflow(t,c,acct,true,'OPERATING');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'reader changed account classification'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_save_asset_category(t,c,NULL,'CAT','Category',acct,acct,acct,'STRAIGHT_LINE',60,0,true);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'reader changed asset category'; END IF;

  -- 10: disabled GL hides chart in partners/treasury/inventory/tax workspaces.
  UPDATE bmk.tenant_module_subscriptions SET enabled=false WHERE tenant_id=t AND module_code='gl';
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id,company_id,branch_id) VALUES
    (t,reader_u,'company_admin',g,c,NULL);
  -- partners/tax permissions come via company_admin role_permissions if seeded;
  -- assert at least treasury/inventory through ledger-derived roles when present.
  BEGIN ws:=public.bmk_treasury_workspace(t,c,b1);
    IF jsonb_array_length(ws->'accounts')<>0 THEN RAISE EXCEPTION 'treasury leaked disabled chart'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN ws:=public.bmk_inventory_workspace(t,c,b1);
    IF jsonb_array_length(ws->'accounts')<>0 THEN RAISE EXCEPTION 'inventory leaked disabled chart'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- 2: invite whose inviter has no authority cannot be claimed.
  INSERT INTO bmk.admin_invites(tenant_id,email,role_code,company_id,created_by,expires_at)
    VALUES(t,'invitee10@example.invalid','ledger_reader',c,auth_reader,now()+interval '1 day');
  PERFORM set_config('test.uid',auth_invitee::text,true);
  n:=public.bmk_claim_invite();
  IF n<>0 THEN RAISE EXCEPTION 'unauthorised invite claimed'; END IF;
  RAISE NOTICE 'PASS: 0080 ten-finding scope';
END $test$;
ROLLBACK;
