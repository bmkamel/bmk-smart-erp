-- 0078 Lovable Security six-finding regression. Rollback-only.
\set ON_ERROR_STOP on
BEGIN;
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); g1 uuid:=gen_random_uuid(); g2 uuid:=gen_random_uuid();
  c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid();
  b1 uuid:=gen_random_uuid(); b2 uuid:=gen_random_uuid();
  auth_admin uuid:=gen_random_uuid(); admin_u uuid:=gen_random_uuid();
  auth_former uuid:=gen_random_uuid(); former_u uuid:=gen_random_uuid();
  auth_invitee uuid:=gen_random_uuid(); invitee_u uuid:=gen_random_uuid();
  supplier uuid:=gen_random_uuid(); customer uuid:=gen_random_uuid();
  denied boolean; ws jsonb; n int; assessment uuid:=gen_random_uuid();
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'LS6-'||left(t::text,8),'Security six');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g1,'G1','Group 1'),(t,g2,'G2','Group 2');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t,c1,g1,'C1','Company 1','AED'),(t,c2,g2,'C2','Company 2','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES(t,c1,b1,'B1','Branch 1'),(t,c1,b2,'B2','Branch 2');
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
    (auth_admin,'admin6@example.invalid',now()),
    (auth_former,'former6@example.invalid',now()),
    (auth_invitee,'invitee6@example.invalid',now());
  INSERT INTO bmk.users(id,display_name) VALUES(admin_u,'Admin'),(former_u,'Former'),(invitee_u,'Invitee');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES
    (auth_admin,admin_u),(auth_former,former_u),(auth_invitee,invitee_u);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES
    (t,admin_u,true),(t,former_u,false),(t,invitee_u,false);
  -- Active company admin in c1; former/deleted collaborator still has stale roles.
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id,company_id,branch_id) VALUES
    (t,admin_u,'company_admin',g1,c1,NULL),
    (t,admin_u,'ledger_reader',g1,c1,NULL),
    (t,former_u,'company_admin',g1,c1,NULL),
    (t,former_u,'group_admin',g1,NULL,NULL);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t,current_date-1,current_date+30,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES
    (t,'procurement',true),(t,'sales',true),(t,'ap',true),(t,'ar',true),
    (t,'fixed_assets',true),(t,'education',true);
  -- GL deliberately absent/disabled.
  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,code,name,active)
    VALUES(t,c1,'1000','Cash',true);
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name) VALUES(t,c1,supplier,'S1','Supplier');
  INSERT INTO bmk.customers(tenant_id,company_id,id,code,name) VALUES(t,c1,customer,'CU1','Customer');
  INSERT INTO bmk.purchase_orders(tenant_id,company_id,branch_id,po_number,supplier_id,order_date,status) VALUES
    (t,c1,b1,'PO-B1',supplier,current_date,'APPROVED'),
    (t,c1,b2,'PO-B2',supplier,current_date,'APPROVED');
  INSERT INTO bmk.sales_orders(tenant_id,company_id,branch_id,so_number,customer_id,order_date,status) VALUES
    (t,c1,b1,'SO-B1',customer,current_date,'CONFIRMED'),
    (t,c1,b2,'SO-B2',customer,current_date,'CONFIRMED');
  INSERT INTO bmk.subjects(tenant_id,company_id,id,code,name)
    VALUES(t,c1,gen_random_uuid(),'SUB1','Subject');
  INSERT INTO bmk.assessments(tenant_id,company_id,id,subject_id,code,name,max_marks,status)
    SELECT t,c1,assessment,id,'A1','Assessment',100,'DRAFT' FROM bmk.subjects WHERE company_id=c1;

  -- 1: company admin invites operational role only into own company.
  PERFORM set_config('test.uid',auth_admin::text,true);
  PERFORM public.bmk_invite_admin(t,'new6@example.invalid','ledger_reader',c1);
  denied:=false;
  BEGIN PERFORM public.bmk_invite_admin(t,'other6@example.invalid','ledger_reader',c2);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'company admin invited into another company'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_invite_admin(t,'admin2@example.invalid','company_admin',c1);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'company admin invited another company admin'; END IF;

  -- 2/6: remaining 0041 workspaces are branch-filtered and hide disabled GL chart.
  ws:=public.bmk_procurement_workspace(t,c1,b1);
  IF ws::text LIKE '%PO-B2%' OR jsonb_array_length(ws->'accounts')<>0 THEN
    RAISE EXCEPTION 'procurement workspace leaked branch/chart: %',ws; END IF;
  ws:=public.bmk_sales_workspace(t,c1,b1);
  IF ws::text LIKE '%SO-B2%' OR jsonb_array_length(ws->'accounts')<>0 THEN
    RAISE EXCEPTION 'sales workspace leaked branch/chart: %',ws; END IF;
  ws:=public.bmk_assets_workspace(t,c1);
  IF jsonb_array_length(ws->'accounts')<>0 THEN RAISE EXCEPTION 'assets workspace leaked disabled chart'; END IF;
  ws:=public.bmk_ap_workspace(t,c1,b1);
  IF jsonb_array_length(ws->'accounts')<>0 THEN RAISE EXCEPTION 'AP workspace leaked disabled chart'; END IF;
  ws:=public.bmk_ar_workspace(t,c1,b1);
  IF jsonb_array_length(ws->'accounts')<>0 THEN RAISE EXCEPTION 'AR workspace leaked disabled chart'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_chart_workspace(t,c1);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'disabled chart workspace readable'; END IF;

  -- Explicit company disable also wins without a subscription row.
  DELETE FROM bmk.tenant_subscriptions WHERE tenant_id=t;
  INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled)
    VALUES(t,c1,'gl',false);
  IF bmk.company_module_enabled(t,c1,'gl') THEN
    RAISE EXCEPTION 'explicit GL disable ignored for unmanaged tenant'; END IF;

  -- 3/4/5: former manager/deleted collaborator cannot change settings/posting
  -- policy or approve/publish education results (0011/0046), despite stale roles.
  PERFORM set_config('test.uid',auth_former::text,true);
  IF bmk.can_admin_company(auth_former,t,c1) OR bmk.has_role(auth_former,t,c1,'company_admin') THEN
    RAISE EXCEPTION 'inactive collaborator retained admin role'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_set_company_settings(t,c1,'AE','VAT','GREGORIAN');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'former admin changed company settings'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_set_company_posting_policy(t,c1,'direct');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'former admin changed posting policy'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_approve_assessment(t,c1,assessment);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'deleted collaborator approved assessment'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_publish_assessment(t,c1,assessment);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'deleted collaborator published assessment'; END IF;

  -- Expired/revoked invites cannot reactivate a removed collaborator; fresh can.
  INSERT INTO bmk.admin_invites(tenant_id,email,role_code,company_id,expires_at) VALUES
    (t,'invitee6@example.invalid','ledger_reader',c1,now()-interval '1 day');
  INSERT INTO bmk.admin_invites(tenant_id,email,role_code,company_id,expires_at,revoked_at) VALUES
    (t,'invitee6@example.invalid','journal_maker',c1,now()+interval '1 day',now());
  PERFORM set_config('test.uid',auth_invitee::text,true);
  n:=public.bmk_claim_invite();
  IF n<>0 OR (SELECT active FROM bmk.tenant_memberships WHERE tenant_id=t AND user_id=invitee_u) THEN
    RAISE EXCEPTION 'expired/revoked invite reactivated collaborator'; END IF;
  -- 0080: claim revalidates inviter authority, so the fresh invite must come
  -- from the still-authorised company admin.
  INSERT INTO bmk.admin_invites(tenant_id,email,role_code,company_id,created_by,expires_at) VALUES
    (t,'invitee6@example.invalid','ledger_reader',c1,auth_admin,now()+interval '1 day');
  n:=public.bmk_claim_invite();
  IF n<>1 OR NOT (SELECT active FROM bmk.tenant_memberships WHERE tenant_id=t AND user_id=invitee_u) THEN
    RAISE EXCEPTION 'fresh invite did not reactivate collaborator'; END IF;

  RAISE NOTICE 'PASS: 0078 six-finding scope';
END $test$;
ROLLBACK;
