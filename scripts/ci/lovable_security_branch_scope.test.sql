-- 0076 Lovable Security branch/module scope regression. Rollback-only; run by
-- apply_chain.sh after the full migration chain in disposable PostgreSQL.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  ba uuid:=gen_random_uuid(); bb uuid:=gen_random_uuid();
  auth_u uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); maker uuid:=gen_random_uuid();
  supplier uuid:=gen_random_uuid(); customer uuid:=gen_random_uuid(); item uuid:=gen_random_uuid();
  wh1 uuid:=gen_random_uuid(); wh2 uuid:=gen_random_uuid();
  po_draft_b uuid:=gen_random_uuid(); po_b uuid:=gen_random_uuid(); po_a uuid:=gen_random_uuid();
  so_b uuid:=gen_random_uuid(); transfer_b uuid:=gen_random_uuid(); transfer_a uuid:=gen_random_uuid();
  denied boolean; ws jsonb; nums text;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'LS-'||left(t::text,8),'Lovable security test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'LS-G','Group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
    VALUES(t,c,g,'LS-C','Company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES
    (t,c,ba,'LS-A','Branch A'),(t,c,bb,'LS-B','Branch B');
  INSERT INTO auth.users(id,email) VALUES(auth_u,'ls-'||auth_u::text||'@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(u,'Branch A actor'),(maker,'Maker');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(auth_u,u);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,u,true);
  -- Actor is authorised in branch A only, with every permission these RPCs need.
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id,branch_id)
  SELECT t,u,rc,c,ba FROM (VALUES('company_admin'),('journal_poster'),('journal_checker')) AS r(rc);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id,branch_id) VALUES(t,u,'ledger_reader',c,NULL);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t,current_date-1,current_date+30,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES
    (t,'inventory',true),(t,'procurement',true),(t,'sales',true),(t,'ap',true),(t,'ar',true);
  -- gl deliberately NOT entitled: chart workspace must refuse (finding 5).
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name) VALUES(t,c,supplier,'LS-S','Supplier');
  INSERT INTO bmk.customers(tenant_id,company_id,id,code,name) VALUES(t,c,customer,'LS-CU','Customer');
  INSERT INTO bmk.items(tenant_id,company_id,id,sku,name,item_type,tracked)
    VALUES(t,c,item,'LS-SKU','Item','GOODS',true);
  INSERT INTO bmk.warehouses(tenant_id,company_id,id,branch_id,code,name) VALUES
    (t,c,wh1,bb,'LS-W1','Warehouse B1'),(t,c,wh2,bb,'LS-W2','Warehouse B2');
  INSERT INTO bmk.purchase_orders(tenant_id,company_id,id,branch_id,po_number,supplier_id,order_date,status) VALUES
    (t,c,po_draft_b,bb,'LS-PO-DRAFT-B',supplier,current_date,'DRAFT'),
    (t,c,po_b,bb,'LS-PO-B',supplier,current_date,'APPROVED'),
    (t,c,po_a,ba,'LS-PO-A',supplier,current_date,'DRAFT');
  INSERT INTO bmk.purchase_order_lines(tenant_id,company_id,po_id,line_no,description,quantity,unit_price,line_amount)
    VALUES(t,c,po_a,1,'Line',1,10,10),(t,c,po_draft_b,1,'Line',1,10,10);
  INSERT INTO bmk.sales_orders(tenant_id,company_id,id,branch_id,so_number,customer_id,order_date,status)
    VALUES(t,c,so_b,bb,'LS-SO-B',customer,current_date,'CONFIRMED');
  INSERT INTO bmk.stock_transfers(tenant_id,company_id,id,branch_id,transfer_number,request_key,transfer_date,
      item_id,from_warehouse_id,to_warehouse_id,quantity,status,created_by) VALUES
    (t,c,transfer_b,bb,'LS-TR-B',gen_random_uuid(),current_date,item,wh1,wh2,1,'DRAFT',maker),
    (t,c,transfer_a,ba,'LS-TR-A',gen_random_uuid(),current_date,item,wh1,wh2,1,'DRAFT',maker);
  INSERT INTO bmk.ap_invoices(tenant_id,company_id,branch_id,supplier_id,invoice_number,invoice_date) VALUES
    (t,c,ba,supplier,'LS-AP-A',current_date),(t,c,bb,supplier,'LS-AP-B',current_date),
    (t,c,NULL,supplier,'LS-AP-CO',current_date);
  INSERT INTO bmk.ar_invoices(tenant_id,company_id,branch_id,customer_id,invoice_number,invoice_date) VALUES
    (t,c,ba,customer,'LS-AR-A',current_date),(t,c,bb,customer,'LS-AR-B',current_date),
    (t,c,NULL,customer,'LS-AR-CO',current_date);
  PERFORM set_config('test.uid',auth_u::text,true);

  -- 1: approve another branch's transfer (supplying own branch A).
  denied:=false;
  BEGIN PERFORM public.bmk_approve_stock_transfer(t,c,ba,transfer_b);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied OR (SELECT status FROM bmk.stock_transfers WHERE id=transfer_b)<>'DRAFT' THEN
    RAISE EXCEPTION 'branch A approved branch B transfer'; END IF;
  PERFORM public.bmk_approve_stock_transfer(t,c,ba,transfer_a);

  -- 2: four commercial paths on another branch's order.
  denied:=false;
  BEGIN PERFORM public.bmk_receive_po(t,c,ba,po_b,current_date,NULL,'[]'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'branch A received branch B PO'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_invoice_po(t,c,ba,po_b,'LS-INV-PO',current_date,NULL,0,NULL,'[]'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'branch A invoiced branch B PO'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_deliver_so(t,c,ba,so_b,current_date,NULL,'[]'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'branch A delivered branch B SO'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_invoice_so(t,c,ba,so_b,'LS-INV-SO',current_date,NULL,0,'[]'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'branch A invoiced branch B SO'; END IF;

  -- 3: approve another branch's PO (incl. company-admin bypass path).
  denied:=false;
  BEGIN PERFORM public.bmk_approve_po(t,c,ba,po_draft_b);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied OR (SELECT status FROM bmk.purchase_orders WHERE id=po_draft_b)<>'DRAFT' THEN
    RAISE EXCEPTION 'branch A approved branch B PO'; END IF;
  PERFORM public.bmk_approve_po(t,c,ba,po_a);

  -- 4: invoice lists show own branch + company-wide only, never branch B.
  ws:=public.bmk_ap_workspace(t,c,ba);
  SELECT string_agg(x->>'invoice_number',',' ORDER BY x->>'invoice_number') INTO nums
    FROM jsonb_array_elements(ws->'invoices') x;
  IF nums<>'LS-AP-A,LS-AP-CO' THEN RAISE EXCEPTION 'AP workspace leaked branches: %',nums; END IF;
  ws:=public.bmk_ar_workspace(t,c,ba);
  SELECT string_agg(x->>'invoice_number',',' ORDER BY x->>'invoice_number') INTO nums
    FROM jsonb_array_elements(ws->'invoices') x;
  IF nums<>'LS-AR-A,LS-AR-CO' THEN RAISE EXCEPTION 'AR workspace leaked branches: %',nums; END IF;

  -- 5: chart of accounts refused while gl module is not entitled.
  denied:=false;
  BEGIN PERFORM public.bmk_chart_workspace(t,c);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'chart workspace read with gl module disabled'; END IF;
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'gl',true);
  PERFORM public.bmk_chart_workspace(t,c);

  RAISE NOTICE 'PASS: 0076 branch/module scope (transfer, PO/SO paths, PO approval, AP/AR lists, chart gl gate)';
END $test$;
ROLLBACK;
