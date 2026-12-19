\set ON_ERROR_STOP on
BEGIN;
\ir candidates/commercial_invoice_amount_match.sql
DO $test$
DECLARE
 t uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
 u uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); supplier uuid:=gen_random_uuid(); customer uuid:=gen_random_uuid();
 item uuid:=gen_random_uuid(); other_t uuid:=gen_random_uuid(); other_c uuid:=gen_random_uuid(); other_item uuid:=gen_random_uuid();
 revenue uuid:=gen_random_uuid(); expense uuid:=gen_random_uuid(); amount_so uuid; amount_so_line uuid;
 amount_po uuid; amount_po_line uuid; denied_count integer;
 po uuid; so uuid; pl uuid; sl uuid; gr uuid:=gen_random_uuid(); dl uuid:=gen_random_uuid(); empty_po uuid; empty_so uuid; denied boolean;
BEGIN
 INSERT INTO bmk.tenants(id,code,name) VALUES(t,'COMM-'||t::text,'Commercial test'),(other_t,'OTHER-'||other_t::text,'Other tenant');
 INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Group');
 INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES(t,c,g,'C','Company','AED'),(other_t,other_c,NULL,'X','Other','AED');
 INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES(t,c,b,'B','Branch');
 INSERT INTO auth.users(id) VALUES(a);
 INSERT INTO bmk.users(id) VALUES(u);
 INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(a,u);
 INSERT INTO bmk.tenant_memberships(tenant_id,user_id) VALUES(t,u);
 INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id)
 VALUES(t,u,'company_admin',c),(t,u,'ledger_reader',c),(t,u,'journal_poster',c);
 PERFORM set_config('test.uid',a::text,true);
 INSERT INTO bmk.suppliers(tenant_id,company_id,id,code,name) VALUES(t,c,supplier,'S','Supplier');
 INSERT INTO bmk.customers(tenant_id,company_id,id,code,name) VALUES(t,c,customer,'C','Customer');
 INSERT INTO bmk.items(tenant_id,company_id,id,sku,name,tracked) VALUES(t,c,item,'I','Tracked item',true),(other_t,other_c,other_item,'X','Other item',true);
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,revenue,'4001','Commercial revenue',true,true,'REVENUE','C'),
       (t,c,expense,'5001','Commercial expense',true,true,'EXPENSE','D');
 denied:=false;
 BEGIN PERFORM public.bmk_save_po(t,c,b,NULL,supplier,'BAD',current_date,'AED',NULL,'[{"quantity":-1,"unit_price":2}]');
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'negative PO quantity accepted'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_save_so(t,c,b,NULL,customer,'BAD',current_date,'AED',NULL,'[{"quantity":1,"unit_price":-2}]');
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'negative SO price accepted'; END IF;
 empty_po:=public.bmk_save_po(t,c,b,NULL,supplier,'EMPTY',current_date,'AED',NULL,'[]');
 empty_so:=public.bmk_save_so(t,c,b,NULL,customer,'EMPTY',current_date,'AED',NULL,'[]');
 denied:=false;
 BEGIN PERFORM public.bmk_approve_po(t,c,b,empty_po); EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'empty PO approved'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_confirm_so(t,c,b,empty_so); EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'empty SO confirmed'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_save_po(t,c,b,NULL,supplier,'FOREIGN',current_date,'AED',NULL,jsonb_build_array(jsonb_build_object('item_id',other_item,'quantity',1,'unit_price',2)));
 EXCEPTION WHEN check_violation OR sqlstate '22023' THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'cross-tenant item accepted'; END IF;
 po:=public.bmk_save_po(t,c,b,NULL,supplier,'PO1',current_date,'AED',NULL,jsonb_build_array(jsonb_build_object('item_id',item,'quantity',2,'unit_price',10)));
 so:=public.bmk_save_so(t,c,b,NULL,customer,'SO1',current_date,'AED',NULL,jsonb_build_array(jsonb_build_object('item_id',item,'quantity',2,'unit_price',15)));
 PERFORM public.bmk_approve_po(t,c,b,po); PERFORM public.bmk_confirm_so(t,c,b,so);
 SELECT id INTO pl FROM bmk.purchase_order_lines WHERE po_id=po;
 SELECT id INTO sl FROM bmk.sales_order_lines WHERE so_id=so;
 denied:=false;
 BEGIN UPDATE bmk.purchase_order_lines SET received_qty=3 WHERE id=pl; EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'PO overreceipt accepted'; END IF;
 denied:=false;
 BEGIN UPDATE bmk.sales_order_lines SET delivered_qty=3 WHERE id=sl; EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'SO overdelivery accepted'; END IF;
 denied:=false;
 BEGIN UPDATE bmk.purchase_order_lines SET invoiced_qty=1 WHERE id=pl; EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'unreceived tracked PO invoiced'; END IF;
 denied:=false;
 BEGIN UPDATE bmk.sales_order_lines SET invoiced_qty=1 WHERE id=sl; EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'undelivered tracked SO invoiced'; END IF;
 UPDATE bmk.purchase_order_lines SET received_qty=1,invoiced_qty=1 WHERE id=pl;
 UPDATE bmk.sales_order_lines SET delivered_qty=1,invoiced_qty=1 WHERE id=sl;
 denied:=false;
 BEGIN UPDATE bmk.purchase_order_lines SET quantity=3 WHERE id=pl; EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'approved PO line mutable'; END IF;
 denied:=false;
 BEGIN DELETE FROM bmk.sales_order_lines WHERE id=sl;
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'approved SO line deleted'; END IF;
 INSERT INTO bmk.goods_receipts(tenant_id,company_id,id,po_id,receipt_date) VALUES(t,c,gr,po,current_date);
 INSERT INTO bmk.deliveries(tenant_id,company_id,id,so_id,delivery_date) VALUES(t,c,dl,so,current_date);
 denied:=false;
 BEGIN INSERT INTO bmk.goods_receipt_lines(tenant_id,company_id,receipt_id,po_line_id,item_id,quantity,unit_cost)
   VALUES(t,c,gr,pl,item,1,10);
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'tracked receipt without stock posting accepted'; END IF;
 denied:=false;
 BEGIN INSERT INTO bmk.delivery_lines(tenant_id,company_id,delivery_id,so_line_id,item_id,quantity)
   VALUES(t,c,dl,sl,item,1);
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'tracked delivery without stock posting accepted'; END IF;
 IF (SELECT received_qty FROM bmk.purchase_order_lines WHERE id=pl)<>1 OR (SELECT delivered_qty FROM bmk.sales_order_lines WHERE id=sl)<>1 THEN RAISE EXCEPTION 'valid progress lost'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_save_po(other_t,other_c,NULL,NULL,supplier,'CROSS',current_date,'AED',NULL,'[]');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'cross-tenant RPC accepted'; END IF;
 IF has_function_privilege('authenticated', 'public.bmk_invoice_so_unchecked_amount_candidate(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.bmk_invoice_po_unchecked_amount_candidate(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb)', 'EXECUTE') THEN
   RAISE EXCEPTION 'renamed unchecked invoice RPC is still executable by authenticated';
 END IF;

 -- Approved source lines are the price authority. Malformed client amounts must
 -- be denied before an invoice or progress update can survive.
 amount_so:=public.bmk_save_so(t,c,b,NULL,customer,'SO-AMOUNT-GUARD',current_date,'AED',NULL,
   jsonb_build_array(jsonb_build_object('item_id',NULL,'description','Service','quantity','2.0000',
     'unit_price','15.00','revenue_account_id',revenue)));
 SELECT id INTO amount_so_line FROM bmk.sales_order_lines WHERE so_id=amount_so;
 PERFORM public.bmk_confirm_so(t,c,b,amount_so);
 denied:=false;
 BEGIN PERFORM public.bmk_invoice_so(t,c,b,amount_so,'AR-AMOUNT-MISMATCH',current_date,NULL,0,
   jsonb_build_array(jsonb_build_object('so_line_id',amount_so_line,'quantity','2.0000','amount','29.99')));
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 SELECT count(*) INTO denied_count FROM bmk.ar_invoices
   WHERE tenant_id=t AND company_id=c AND invoice_number='AR-AMOUNT-MISMATCH';
 IF NOT denied OR denied_count<>0 OR (SELECT invoiced_qty FROM bmk.sales_order_lines WHERE id=amount_so_line)<>0 THEN
   RAISE EXCEPTION 'O2C accepted a mismatched source price or left partial state';
 END IF;

 amount_po:=public.bmk_save_po(t,c,b,NULL,supplier,'PO-AMOUNT-GUARD',current_date,'AED',NULL,
   jsonb_build_array(jsonb_build_object('item_id',NULL,'description','Service','quantity','2.0000',
     'unit_price','10.00','expense_account_id',expense)));
 SELECT id INTO amount_po_line FROM bmk.purchase_order_lines WHERE po_id=amount_po;
 PERFORM public.bmk_approve_po(t,c,b,amount_po);
 denied:=false;
 BEGIN PERFORM public.bmk_invoice_po(t,c,b,amount_po,'AP-AMOUNT-MISMATCH',current_date,NULL,0,expense,
   jsonb_build_array(jsonb_build_object('po_line_id',amount_po_line,'quantity','2.0000','amount','20.01')));
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 SELECT count(*) INTO denied_count FROM bmk.ap_invoices
   WHERE tenant_id=t AND company_id=c AND invoice_number='AP-AMOUNT-MISMATCH';
 IF NOT denied OR denied_count<>0 OR (SELECT invoiced_qty FROM bmk.purchase_order_lines WHERE id=amount_po_line)<>0 THEN
   RAISE EXCEPTION 'P2P accepted a mismatched source price or left partial state';
 END IF;
 INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
   VALUES(t,current_date-1,current_date+1,'ACTIVE');
 denied:=false;
 BEGIN PERFORM public.bmk_save_account(t,c,NULL,'9900','Disabled GL account',NULL,'ASSET',true);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'company admin bypassed disabled GL entitlement'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_save_lease(t,c,NULL,'LEASE-DISABLED','Disabled lease',NULL,NULL,NULL,current_date,12,100,1,0,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'company admin bypassed disabled fixed_assets entitlement'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_approve_po(t,c,b,empty_po);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'PO approval bypassed disabled module'; END IF;
 denied:=false;
 BEGIN PERFORM public.bmk_confirm_so(t,c,b,empty_so);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'SO confirmation bypassed disabled module'; END IF;

 RAISE NOTICE 'PASS: PO/SO RPC validation, tenant scope, quantity caps, and commercial invoice amount match';
END $test$;
ROLLBACK;
