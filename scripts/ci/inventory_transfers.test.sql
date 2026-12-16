-- Rollback-only end-to-end UAT for 0062: maker/checker/poster, company isolation,
-- atomic two-location stock movement, canonical GL journal, retries and failure recovery.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); other_t uuid:=gen_random_uuid(); g uuid:=gen_random_uuid(); other_g uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); other_c uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); other_b uuid:=gen_random_uuid();
  a_maker uuid:=gen_random_uuid(); a_checker uuid:=gen_random_uuid(); a_poster uuid:=gen_random_uuid();
  u_maker uuid:=gen_random_uuid(); u_checker uuid:=gen_random_uuid(); u_poster uuid:=gen_random_uuid();
  item uuid:=gen_random_uuid(); other_item uuid:=gen_random_uuid(); inv_account uuid; source_wh uuid:=gen_random_uuid();
  destination_wh uuid:=gen_random_uuid(); other_wh uuid:=gen_random_uuid(); fy uuid; period uuid;
  transfer uuid; retry_id uuid; journal uuid; retry_journal uuid; failed_transfer uuid; req uuid:=gen_random_uuid();
  denied boolean; before_qty numeric; after_qty numeric; before_value numeric; after_value numeric;
  journal_debit numeric; journal_credit numeric; journal_count integer;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES(t,'IT-'||left(t::text,8),'Inventory transfer test'),(other_t,'OT-'||left(other_t::text,8),'Foreign test');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G-'||left(g::text,8),'Group'),(other_t,other_g,'G-'||left(other_g::text,8),'Other group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t,c,g,'C-'||left(c::text,8),'Company','AED'),(other_t,other_c,other_g,'C-'||left(other_c::text,8),'Other company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES
    (t,c,b,'B-'||left(b::text,8),'Branch'),(other_t,other_c,other_b,'B-'||left(other_b::text,8),'Foreign branch');
  INSERT INTO auth.users(id) VALUES(a_maker),(a_checker),(a_poster);
  INSERT INTO bmk.users(id) VALUES(u_maker),(u_checker),(u_poster);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(a_maker,u_maker),(a_checker,u_checker),(a_poster,u_poster);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id) VALUES(t,u_maker),(t,u_checker),(t,u_poster);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id) VALUES
    (t,u_maker,'company_admin',c),(t,u_maker,'journal_checker',c),
    (t,u_checker,'company_admin',c),(t,u_checker,'journal_checker',c),(t,u_checker,'journal_poster',c),
    (t,u_poster,'company_admin',c),(t,u_poster,'journal_poster',c);
  INSERT INTO bmk.currencies(code,decimals) VALUES('AED',2) ON CONFLICT(code) DO NOTHING;
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled) VALUES(t,'inventory',true),(t,'gl',true);
  INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled) VALUES(t,c,'inventory',true),(t,c,'gl',true);
  PERFORM set_config('test.uid',a_maker::text,true);
  PERFORM public.bmk_seed_accounts(t,c);
  SELECT id INTO inv_account FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code='1300';
  IF inv_account IS NULL THEN RAISE EXCEPTION 'Inventory account fixture missing'; END IF;
  fy:=public.bmk_setup_fiscal_year(t,c,'FY-TRANSFER',DATE '2026-01-01',DATE '2026-12-31');
  SELECT id INTO period FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND starts_on=DATE '2026-12-01';
  INSERT INTO bmk.items(tenant_id,company_id,id,sku,name,item_type,tracked,inventory_account_id)
    VALUES(t,c,item,'SKU-'||left(item::text,8),'Tracked item','GOODS',true,inv_account),
      (other_t,other_c,other_item,'SKU-'||left(other_item::text,8),'Foreign item','GOODS',true,gen_random_uuid());
  INSERT INTO bmk.warehouses(tenant_id,company_id,id,code,name) VALUES
    (t,c,source_wh,'WH-S-'||left(source_wh::text,8),'Source'),(t,c,destination_wh,'WH-D-'||left(destination_wh::text,8),'Destination'),
    (other_t,other_c,other_wh,'WH-X-'||left(other_wh::text,8),'Foreign');
  INSERT INTO bmk.item_stock(tenant_id,company_id,item_id,warehouse_id,on_hand,avg_cost) VALUES(t,c,item,source_wh,10,4.2);

  denied:=false;
  BEGIN PERFORM public.bmk_create_stock_transfer(t,c,b,item,source_wh,source_wh,DATE '2026-12-15',1,'BAD-SAME',NULL,gen_random_uuid());
  EXCEPTION WHEN check_violation OR invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Same-warehouse transfer was accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_create_stock_transfer(t,c,b,other_item,source_wh,destination_wh,DATE '2026-12-15',1,'BAD-ITEM',NULL,gen_random_uuid());
  EXCEPTION WHEN check_violation OR invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Foreign item was accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_create_stock_transfer(t,c,b,item,source_wh,other_wh,DATE '2026-12-15',1,'BAD-WH',NULL,gen_random_uuid());
  EXCEPTION WHEN check_violation OR invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Foreign warehouse was accepted'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_create_stock_transfer(t,c,b,item,source_wh,destination_wh,DATE '2026-12-15',0.00001,'BAD-PRECISION',NULL,gen_random_uuid());
  EXCEPTION WHEN check_violation OR invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Quantity beyond stock precision was accepted'; END IF;

  transfer:=public.bmk_create_stock_transfer(t,c,b,item,source_wh,destination_wh,DATE '2026-12-15',2.5,'TR-'||left(t::text,8),'UAT',req);
  retry_id:=public.bmk_create_stock_transfer(t,c,b,item,source_wh,destination_wh,DATE '2026-12-15',2.5,'TR-'||left(t::text,8),'UAT',req);
  IF transfer<>retry_id OR (SELECT count(*) FROM bmk.stock_transfers WHERE id=transfer)<>1 THEN
    RAISE EXCEPTION 'Create retry was not idempotent'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_create_stock_transfer(t,c,b,item,source_wh,destination_wh,DATE '2026-12-15',2.6,'TR-'||left(t::text,8),'UAT',req);
  EXCEPTION WHEN unique_violation THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Idempotency key was reused for different transfer data'; END IF;
  PERFORM set_config('test.uid',a_poster::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_post_stock_transfer(t,c,b,transfer); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Unapproved transfer was posted'; END IF;
  PERFORM set_config('test.uid',a_maker::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_approve_stock_transfer(t,c,b,transfer); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Maker approved own transfer'; END IF;
  PERFORM set_config('test.uid',a_checker::text,true);
  PERFORM public.bmk_approve_stock_transfer(t,c,b,transfer);
  denied:=false;
  BEGIN PERFORM public.bmk_post_stock_transfer(t,c,b,transfer); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Checker posted the transfer'; END IF;

  SELECT on_hand, on_hand*avg_cost INTO before_qty,before_value FROM bmk.item_stock WHERE item_id=item AND warehouse_id=source_wh;
  PERFORM set_config('test.uid',a_poster::text,true);
  journal:=public.bmk_post_stock_transfer(t,c,b,transfer);
  retry_journal:=public.bmk_post_stock_transfer(t,c,b,transfer);
  IF retry_journal IS DISTINCT FROM journal THEN RAISE EXCEPTION 'Post retry created a different journal'; END IF;
  SELECT sum(on_hand) INTO after_qty FROM bmk.item_stock WHERE tenant_id=t AND company_id=c AND item_id=item;
  SELECT sum(on_hand*avg_cost) INTO after_value FROM bmk.item_stock WHERE tenant_id=t AND company_id=c AND item_id=item;
  IF after_qty<>10 OR after_value<>before_value THEN
    RAISE EXCEPTION 'Transfer quantity/value did not reconcile: qty %, value % (before %)',after_qty,after_value,before_value;
  END IF;
  IF (SELECT on_hand FROM bmk.item_stock WHERE item_id=item AND warehouse_id=source_wh)<>7.5
    OR (SELECT on_hand FROM bmk.item_stock WHERE item_id=item AND warehouse_id=destination_wh)<>2.5 THEN
    RAISE EXCEPTION 'Transfer did not update both warehouse balances atomically'; END IF;
  SELECT sum(debit),sum(credit) INTO journal_debit,journal_credit FROM bmk.journal_lines WHERE journal_id=journal;
  IF journal IS NULL OR journal_debit<>10.5 OR journal_credit<>10.5 OR (SELECT status FROM bmk.journal_entries WHERE id=journal)<>'POSTED' THEN
    RAISE EXCEPTION 'Transfer journal is not balanced and linked'; END IF;
  IF (SELECT count(*) FROM bmk.stock_movements WHERE id IN (
      (SELECT source_movement_id FROM bmk.stock_transfers WHERE id=transfer),
      (SELECT destination_movement_id FROM bmk.stock_transfers WHERE id=transfer)) AND status='POSTED' AND journal_id=journal)<>2 THEN
    RAISE EXCEPTION 'Paired movement lineage is incomplete'; END IF;
  SELECT count(*) INTO journal_count FROM bmk.journal_entries WHERE company_id=c AND description='Inventory transfer TR-'||left(t::text,8);
  IF journal_count<>1 THEN RAISE EXCEPTION 'Duplicate GL journal created on retry'; END IF;

  PERFORM set_config('test.uid',a_maker::text,true);
  failed_transfer:=public.bmk_create_stock_transfer(t,c,b,item,source_wh,destination_wh,DATE '2026-12-15',99,'TR-FAIL-'||left(t::text,8),NULL,gen_random_uuid());
  PERFORM set_config('test.uid',a_checker::text,true);
  PERFORM public.bmk_approve_stock_transfer(t,c,b,failed_transfer);
  PERFORM set_config('test.uid',a_poster::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_post_stock_transfer(t,c,b,failed_transfer); EXCEPTION WHEN check_violation OR invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Insufficient stock transfer was posted'; END IF;
  IF (SELECT status FROM bmk.stock_transfers WHERE id=failed_transfer)<>'APPROVED'
    OR (SELECT on_hand FROM bmk.item_stock WHERE item_id=item AND warehouse_id=source_wh)<>7.5
    OR EXISTS (SELECT 1 FROM bmk.stock_movements WHERE reference LIKE 'Transfer TR-FAIL-'||left(t::text,8)||'%') THEN
    RAISE EXCEPTION 'Failed post changed transfer, stock or movement ledger'; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_stock_transfers_workspace(other_t,other_c,other_b); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant transfer workspace read was accepted'; END IF;
  IF has_table_privilege('authenticated','bmk.stock_transfers','SELECT')
    OR has_table_privilege('authenticated','bmk.stock_transfers','INSERT') THEN
    RAISE EXCEPTION 'Direct transfer table access was granted'; END IF;
  RAISE NOTICE 'PASS: inventory transfer, idempotency, maker/checker/poster, tenant isolation, stock/GL reconciliation and rollback';
END $test$;
ROLLBACK;
