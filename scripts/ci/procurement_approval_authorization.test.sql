-- Procurement approval authorization regression. Run after apply_chain.sh in a
-- disposable PostgreSQL database; all synthetic rows are rolled back.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); c_other uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  auth_maker uuid:=gen_random_uuid(); maker uuid:=gen_random_uuid();
  auth_approver uuid:=gen_random_uuid(); approver uuid:=gen_random_uuid();
  supplier uuid:=gen_random_uuid(); other_supplier uuid:=gen_random_uuid();
  po uuid; other_po uuid; denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'P2P-'||t::text,'Procurement approval test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'P2P-G','Procurement group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t,c,g,'P2P-C','Procurement company','AED'),
    (t,c_other,g,'P2P-X','Other company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES(t,c,b,'P2P-B','Procurement branch');

  INSERT INTO auth.users(id,email) VALUES
    (auth_maker,'p2p-maker-'||auth_maker::text||'@example.invalid'),
    (auth_approver,'p2p-approver-'||auth_approver::text||'@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(maker,'Procurement maker'),(approver,'Procurement approver');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES
    (auth_maker,maker),(auth_approver,approver);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,maker,true),(t,approver,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES
    (t,maker,'ledger_reader',c),(t,maker,'journal_maker',c),(t,approver,'company_admin',c);
  INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name) VALUES
    (t,c,supplier,'P2P-S','Procurement supplier'),
    (t,c_other,other_supplier,'P2P-X-S','Other supplier');

  -- A procurement maker (journal_maker: procurement.manage, 0083) may create a
  -- draft, but must not be able to cross the approval gate; ledger.read alone
  -- no longer writes purchase orders.
  PERFORM set_config('test.uid',auth_maker::text,true);
  PERFORM public.bmk_procurement_workspace(t,c,b);
  po:=public.bmk_save_po(t,c,b,NULL,supplier,'P2P-ORDER-001',DATE '2026-12-16','AED',NULL,
    jsonb_build_array(jsonb_build_object('item_id',NULL,'description','Office supplies','quantity','1','unit_price','25')));
  denied:=false;
  BEGIN
    PERFORM public.bmk_approve_po(t,c,b,po);
  EXCEPTION WHEN insufficient_privilege THEN
    denied:=true;
  END;
  IF NOT denied OR (SELECT status FROM bmk.purchase_orders WHERE id=po)<>'DRAFT' THEN
    RAISE EXCEPTION 'procurement maker approved a purchase order or changed its draft state';
  END IF;

  -- The authorized company approver can advance the same draft exactly once.
  PERFORM set_config('test.uid',auth_approver::text,true);
  PERFORM public.bmk_approve_po(t,c,b,po);
  IF (SELECT status FROM bmk.purchase_orders WHERE id=po)<>'APPROVED' THEN
    RAISE EXCEPTION 'authorized procurement approval did not advance the order';
  END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_approve_po(t,c,b,po);
  EXCEPTION WHEN sqlstate '22023' THEN
    denied:=true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'already-approved purchase order was approved a second time';
  END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_save_po(t,c,b,po,supplier,'P2P-ORDER-001',DATE '2026-12-16','AED',NULL,
      jsonb_build_array(jsonb_build_object('item_id',NULL,'description','Changed after approval','quantity','1','unit_price','1')));
  EXCEPTION WHEN insufficient_privilege THEN
    denied:=true;
  END;
  IF NOT denied OR (SELECT total FROM bmk.purchase_orders WHERE id=po)<>25 THEN
    RAISE EXCEPTION 'approved purchase order was editable or changed after a rejected edit';
  END IF;

  -- Even an authorized approver scoped to company c cannot approve a foreign-company PO.
  INSERT INTO bmk.purchase_orders(tenant_id,company_id,id,po_number,supplier_id,order_date,status)
    VALUES(t,c_other,gen_random_uuid(),'P2P-FOREIGN-001',other_supplier,DATE '2026-12-16','DRAFT')
    RETURNING id INTO other_po;
  denied:=false;
  BEGIN
    PERFORM public.bmk_approve_po(t,c_other,NULL,other_po);
  EXCEPTION WHEN insufficient_privilege THEN
    denied:=true;
  END;
  IF NOT denied OR (SELECT status FROM bmk.purchase_orders WHERE id=other_po)<>'DRAFT' THEN
    RAISE EXCEPTION 'company approver approved a purchase order outside its company scope';
  END IF;

  RAISE NOTICE 'PASS: procurement read/draft and approval permissions are company-scoped';
END $test$;
ROLLBACK;
