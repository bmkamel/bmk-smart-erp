-- ===== 0083 — Lovable Security 18-finding scope (live audit, registry 88) =====
-- Real findings fixed here: branch scope on AP/AR invoice posting, stock
-- transfer/movement posting+creation and transfer approval; tenant/company
-- scoping in education promotion/attendance/results/fee billing; write
-- permission + module gate + scoped references for allocations and purchase
-- orders; record-branch scope on SO save/confirm and on AP/AR draft edits;
-- 'gl' module gate on dimensional balances and open-items workspace;
-- bmk.fx_rate restricted to tenant members and ungranted from clients.
-- Already closed, untouched: invitation claim, recurring, classifications,
-- asset categories, rates write, open balances (grant revoked), SO
-- deliver/invoice, 0041 (panel reads stale files for several of these).
-- Additive/idempotent: function redefinitions + one write permission only.

INSERT INTO bmk.permissions(code) VALUES ('procurement.manage')
ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code,permission_code) VALUES
  ('company_admin','procurement.manage'),('system_admin','procurement.manage'),
  ('journal_maker','procurement.manage')
ON CONFLICT (role_code,permission_code) DO NOTHING;


-- bmk_post_ap_invoice: actor must cover the invoice branch; journal/audit take the record branch.
CREATE OR REPLACE FUNCTION public.bmk_post_ap_invoice(t uuid, c uuid, b uuid, p_invoice_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid; inv bmk.ap_invoices%rowtype;
        v_ap_acct uuid; v_period uuid; v_journal uuid; v_n int := 0; ln record;
BEGIN
  PERFORM bmk.require_module(t,c,'ap');
  SELECT * INTO inv FROM bmk.ap_invoices WHERE id=p_invoice_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF inv.id IS NULL THEN RAISE EXCEPTION 'Invoice not found' USING errcode='42501'; END IF;
  v_actor := bmk.actor_can_branch(t,c,'ap.post',inv.branch_id);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF inv.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only draft invoices can be posted' USING errcode='22023'; END IF;

  SELECT payable_account_id INTO v_ap_acct FROM bmk.suppliers WHERE id=inv.supplier_id AND tenant_id=t AND company_id=c;
  IF v_ap_acct IS NULL THEN RAISE EXCEPTION 'Supplier has no payable control account' USING errcode='22023'; END IF;
  IF inv.tax_amount > 0 AND inv.tax_account_id IS NULL THEN RAISE EXCEPTION 'Tax account required when tax amount is set' USING errcode='22023'; END IF;

  SELECT id INTO v_period FROM bmk.fiscal_periods
    WHERE tenant_id=t AND company_id=c AND is_open AND inv.invoice_date BETWEEN starts_on AND ends_on
    ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period for the invoice date' USING errcode='22023'; END IF;

  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),inv.branch_id,v_period,inv.invoice_date,'AP invoice '||inv.invoice_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now())
    RETURNING id INTO v_journal;

  -- Dr expense lines
  FOR ln IN SELECT account_id, amount FROM bmk.ap_invoice_lines WHERE tenant_id=t AND company_id=c AND invoice_id=inv.id ORDER BY line_no LOOP
    v_n := v_n + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_journal,v_n,ln.account_id,ln.amount,0);
  END LOOP;
  -- Dr tax
  IF inv.tax_amount > 0 THEN
    v_n := v_n + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_journal,v_n,inv.tax_account_id,inv.tax_amount,0);
  END IF;
  -- Cr payable control (total)
  v_n := v_n + 1;
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES (t,c,v_journal,v_n,v_ap_acct,0,inv.total);

  UPDATE bmk.ap_invoices SET status='POSTED', journal_id=v_journal WHERE id=inv.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,inv.branch_id,v_actor,'ap.invoice.post','ap_invoice',inv.id,gen_random_uuid(),now());
  RETURN v_journal;
END $function$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_ap_invoice(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_ap_invoice(uuid,uuid,uuid,uuid) TO authenticated;


-- bmk_post_ar_invoice: actor must cover the invoice branch; journal/audit take the record branch.
CREATE OR REPLACE FUNCTION public.bmk_post_ar_invoice(t uuid, c uuid, b uuid, p_invoice_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid; inv bmk.ar_invoices%rowtype;
        v_ar_acct uuid; v_period uuid; v_journal uuid; v_n int := 0; ln record;
BEGIN
  PERFORM bmk.require_module(t,c,'ar');
  SELECT * INTO inv FROM bmk.ar_invoices WHERE id=p_invoice_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF inv.id IS NULL THEN RAISE EXCEPTION 'Invoice not found' USING errcode='42501'; END IF;
  v_actor := bmk.actor_can_branch(t,c,'ar.post',inv.branch_id);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF inv.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only draft invoices can be posted' USING errcode='22023'; END IF;

  SELECT receivable_account_id INTO v_ar_acct FROM bmk.customers WHERE id=inv.customer_id AND tenant_id=t AND company_id=c;
  IF v_ar_acct IS NULL THEN RAISE EXCEPTION 'Customer has no receivable control account' USING errcode='22023'; END IF;
  IF inv.tax_amount > 0 AND inv.tax_account_id IS NULL THEN RAISE EXCEPTION 'Tax account required when tax amount is set' USING errcode='22023'; END IF;

  SELECT id INTO v_period FROM bmk.fiscal_periods
    WHERE tenant_id=t AND company_id=c AND is_open AND inv.invoice_date BETWEEN starts_on AND ends_on
    ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period for the invoice date' USING errcode='22023'; END IF;

  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),inv.branch_id,v_period,inv.invoice_date,'AR invoice '||inv.invoice_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now())
    RETURNING id INTO v_journal;

  -- Dr receivable control (total)
  v_n := v_n + 1;
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES (t,c,v_journal,v_n,v_ar_acct,inv.total,0);
  -- Cr revenue lines
  FOR ln IN SELECT account_id, amount FROM bmk.ar_invoice_lines WHERE tenant_id=t AND company_id=c AND invoice_id=inv.id ORDER BY line_no LOOP
    v_n := v_n + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_journal,v_n,ln.account_id,0,ln.amount);
  END LOOP;
  -- Cr tax
  IF inv.tax_amount > 0 THEN
    v_n := v_n + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_journal,v_n,inv.tax_account_id,0,inv.tax_amount);
  END IF;

  UPDATE bmk.ar_invoices SET status='POSTED', journal_id=v_journal WHERE id=inv.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,inv.branch_id,v_actor,'ar.invoice.post','ar_invoice',inv.id,gen_random_uuid(),now());
  RETURN v_journal;
END $function$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_ar_invoice(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_ar_invoice(uuid,uuid,uuid,uuid) TO authenticated;


-- bmk_post_stock_transfer: transfer + both warehouse branches; journal/movements/audit take the record branch.
CREATE OR REPLACE FUNCTION public.bmk_post_stock_transfer(t uuid,c uuid,b uuid,p_transfer_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_inventory_actor uuid;
  v_journal_actor uuid;
  v_transfer bmk.stock_transfers%rowtype;
  v_item bmk.items%rowtype;
  v_source bmk.item_stock%rowtype;
  v_destination bmk.item_stock%rowtype;
  v_warehouse uuid;
  v_period uuid;
  v_journal uuid;
  v_source_move uuid := gen_random_uuid();
  v_destination_move uuid := gen_random_uuid();
  v_value numeric(20,4);
  v_value_before numeric;
  v_value_after numeric;
  v_destination_avg numeric(20,4);
  v_lines jsonb;
BEGIN
  PERFORM bmk.require_module(t,c,'inventory');
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO v_transfer FROM bmk.stock_transfers x
    WHERE x.id=p_transfer_id AND x.tenant_id=t AND x.company_id=c FOR UPDATE;
  IF v_transfer.id IS NULL THEN RAISE EXCEPTION 'Transfer not found in this company' USING errcode='42501'; END IF;
  v_inventory_actor := bmk.actor_can_branch(t,c,'inventory.post',v_transfer.branch_id);
  v_journal_actor := bmk.actor_can_branch(t,c,'journal.post',v_transfer.branch_id);
  IF v_inventory_actor IS NULL OR v_journal_actor IS NULL OR v_inventory_actor<>v_journal_actor THEN
    RAISE EXCEPTION 'Inventory posting and journal posting permissions are both required' USING errcode='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM bmk.warehouses w WHERE w.id IN (v_transfer.from_warehouse_id,v_transfer.to_warehouse_id)
      AND w.tenant_id=t AND w.company_id=c AND w.branch_id IS NOT NULL
      AND bmk.actor_can_branch(t,c,'inventory.post',w.branch_id) IS NULL) THEN
    RAISE EXCEPTION 'Access denied for transfer warehouse branch' USING errcode='42501';
  END IF;
  IF v_transfer.status='POSTED' THEN RETURN v_transfer.journal_id; END IF;
  IF v_transfer.status<>'APPROVED' THEN RAISE EXCEPTION 'Only approved transfers can be posted' USING errcode='22023'; END IF;
  IF v_inventory_actor=v_transfer.created_by OR v_inventory_actor=v_transfer.approved_by THEN
    RAISE EXCEPTION 'Transfer poster must differ from maker and checker' USING errcode='42501';
  END IF;
  SELECT * INTO v_item FROM bmk.items i WHERE i.id=v_transfer.item_id AND i.tenant_id=t AND i.company_id=c
    AND i.active AND i.tracked;
  IF v_item.id IS NULL OR v_item.inventory_account_id IS NULL THEN
    RAISE EXCEPTION 'Active tracked item with inventory account not found' USING errcode='22023';
  END IF;
  IF (SELECT count(*) FROM bmk.warehouses w WHERE w.id IN (v_transfer.from_warehouse_id,v_transfer.to_warehouse_id)
      AND w.tenant_id=t AND w.company_id=c AND w.active)<>2 THEN
    RAISE EXCEPTION 'Transfer warehouse is no longer active in this company' USING errcode='22023';
  END IF;
  SELECT id INTO v_period FROM bmk.fiscal_periods fp WHERE fp.tenant_id=t AND fp.company_id=c AND fp.is_open
    AND v_transfer.transfer_date BETWEEN fp.starts_on AND fp.ends_on ORDER BY fp.starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period for transfer date' USING errcode='22023'; END IF;

  -- Create the destination balance row if needed, then lock both locations in stable order.
  FOR v_warehouse IN
    SELECT w.id FROM bmk.warehouses w WHERE w.id IN (v_transfer.from_warehouse_id,v_transfer.to_warehouse_id)
      AND w.tenant_id=t AND w.company_id=c ORDER BY w.id
  LOOP
    INSERT INTO bmk.item_stock(tenant_id,company_id,item_id,warehouse_id,on_hand,avg_cost)
      VALUES(t,c,v_transfer.item_id,v_warehouse,0,0) ON CONFLICT(item_id,warehouse_id) DO NOTHING;
    PERFORM 1 FROM bmk.item_stock s WHERE s.tenant_id=t AND s.company_id=c
      AND s.item_id=v_transfer.item_id AND s.warehouse_id=v_warehouse FOR UPDATE;
  END LOOP;
  SELECT * INTO v_source FROM bmk.item_stock s WHERE s.tenant_id=t AND s.company_id=c
    AND s.item_id=v_transfer.item_id AND s.warehouse_id=v_transfer.from_warehouse_id;
  SELECT * INTO v_destination FROM bmk.item_stock s WHERE s.tenant_id=t AND s.company_id=c
    AND s.item_id=v_transfer.item_id AND s.warehouse_id=v_transfer.to_warehouse_id;
  IF v_source.on_hand<v_transfer.quantity THEN RAISE EXCEPTION 'Transfer exceeds source stock on hand' USING errcode='22023'; END IF;
  SELECT coalesce(sum(s.on_hand*s.avg_cost),0) INTO v_value_before FROM bmk.item_stock s
    WHERE s.tenant_id=t AND s.company_id=c AND s.item_id=v_transfer.item_id;

  v_value:=round(v_transfer.quantity*v_source.avg_cost,4);
  IF v_value<=0 THEN RAISE EXCEPTION 'Zero-value stock cannot be transferred; receive or adjust its value first' USING errcode='22023'; END IF;
  v_destination_avg:=CASE WHEN v_destination.on_hand+v_transfer.quantity>0
    THEN round((v_destination.on_hand*v_destination.avg_cost+v_value)/(v_destination.on_hand+v_transfer.quantity),4)
    ELSE 0 END;
  UPDATE bmk.item_stock SET on_hand=v_source.on_hand-v_transfer.quantity
    WHERE tenant_id=t AND company_id=c AND item_id=v_transfer.item_id AND warehouse_id=v_transfer.from_warehouse_id;
  UPDATE bmk.item_stock SET on_hand=v_destination.on_hand+v_transfer.quantity,avg_cost=v_destination_avg
    WHERE tenant_id=t AND company_id=c AND item_id=v_transfer.item_id AND warehouse_id=v_transfer.to_warehouse_id;
  SELECT coalesce(sum(s.on_hand*s.avg_cost),0) INTO v_value_after FROM bmk.item_stock s
    WHERE s.tenant_id=t AND s.company_id=c AND s.item_id=v_transfer.item_id;
  IF v_value_after<>v_value_before THEN
    RAISE EXCEPTION 'Warehouse transfer would change total stock valuation at four-decimal precision' USING errcode='22023';
  END IF;

  v_lines:=jsonb_build_array(
    jsonb_build_object('account_id',v_item.inventory_account_id,'debit',v_value::text,'credit','0'),
    jsonb_build_object('account_id',v_item.inventory_account_id,'debit','0','credit',v_value::text)
  );
  v_journal:=bmk.post_balanced_journal(t,c,v_transfer.branch_id,v_period,v_transfer.transfer_date,
    'Inventory transfer '||v_transfer.transfer_number,v_journal_actor,'stock_transfer',v_transfer.id,v_lines);

  INSERT INTO bmk.stock_movements(tenant_id,company_id,id,branch_id,movement_number,movement_date,item_id,warehouse_id,
    movement_type,quantity,unit_cost,value,offset_account_id,reference,status,journal_id,created_by)
  VALUES
    (t,c,v_source_move,v_transfer.branch_id,v_transfer.transfer_number||'-OUT',v_transfer.transfer_date,v_transfer.item_id,v_transfer.from_warehouse_id,
      'ISSUE',v_transfer.quantity,v_source.avg_cost,v_value,v_item.inventory_account_id,'Transfer '||v_transfer.transfer_number||' out','POSTED',v_journal,v_inventory_actor),
    (t,c,v_destination_move,v_transfer.branch_id,v_transfer.transfer_number||'-IN',v_transfer.transfer_date,v_transfer.item_id,v_transfer.to_warehouse_id,
      'RECEIPT',v_transfer.quantity,v_source.avg_cost,v_value,v_item.inventory_account_id,'Transfer '||v_transfer.transfer_number||' in','POSTED',v_journal,v_inventory_actor);

  UPDATE bmk.stock_transfers SET status='POSTED',posted_by=v_inventory_actor,source_movement_id=v_source_move,
    destination_movement_id=v_destination_move,journal_id=v_journal,value=v_value WHERE id=v_transfer.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_transfer.branch_id,v_inventory_actor,'inventory.transfer.post','stock_transfer',v_transfer.id,gen_random_uuid(),now());
  RETURN v_journal;
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_post_stock_transfer(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_stock_transfer(uuid,uuid,uuid,uuid) TO authenticated;


-- bmk_create_stock_movement: warehouse branch must be within the actor scope.
CREATE OR REPLACE FUNCTION public.bmk_create_stock_movement(t uuid, c uuid, b uuid, p_item_id uuid, p_warehouse_id uuid, p_date date,
  p_type text, p_quantity numeric, p_unit_cost numeric, p_offset_account_id uuid, p_number text, p_reference text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'inventory.manage'); v_id uuid; it bmk.items%rowtype; v_wh_branch uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  IF p_type NOT IN ('RECEIPT','ISSUE','ADJUST') THEN RAISE EXCEPTION 'Invalid movement type' USING errcode='22023'; END IF;
  SELECT * INTO it FROM bmk.items WHERE id=p_item_id AND tenant_id=t AND company_id=c;
  IF it.id IS NULL THEN RAISE EXCEPTION 'Item not found' USING errcode='22023'; END IF;
  IF NOT it.tracked THEN RAISE EXCEPTION 'Item is not stock-tracked' USING errcode='22023'; END IF;
  SELECT branch_id INTO v_wh_branch FROM bmk.warehouses WHERE id=p_warehouse_id AND tenant_id=t AND company_id=c;
  IF NOT FOUND THEN RAISE EXCEPTION 'Warehouse not found' USING errcode='22023'; END IF;
  IF v_wh_branch IS NOT NULL AND bmk.actor_can_branch(t,c,'inventory.manage',v_wh_branch) IS NULL THEN
    RAISE EXCEPTION 'Access denied for warehouse branch' USING errcode='42501'; END IF;
  IF coalesce(p_quantity,0) = 0 THEN RAISE EXCEPTION 'Quantity must be non-zero' USING errcode='22023'; END IF;
  IF p_type IN ('RECEIPT','ISSUE') AND p_quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be positive' USING errcode='22023'; END IF;
  IF p_type = 'RECEIPT' AND coalesce(p_unit_cost,0) < 0 THEN RAISE EXCEPTION 'Unit cost must be non-negative' USING errcode='22023'; END IF;
  IF p_offset_account_id IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_offset_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'A valid offset account is required' USING errcode='22023'; END IF;
  INSERT INTO bmk.stock_movements(tenant_id,company_id,id,branch_id,movement_number,movement_date,item_id,warehouse_id,movement_type,quantity,unit_cost,offset_account_id,reference,status,created_by)
    VALUES (t,c,gen_random_uuid(),b,p_number,p_date,p_item_id,p_warehouse_id,p_type,p_quantity,coalesce(p_unit_cost,0),p_offset_account_id,p_reference,'DRAFT',v_actor) RETURNING id INTO v_id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'inventory.movement.create','stock_movement',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_create_stock_movement(uuid,uuid,uuid,uuid,uuid,date,text,numeric,numeric,uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_create_stock_movement(uuid,uuid,uuid,uuid,uuid,date,text,numeric,numeric,uuid,text,text) TO authenticated;


-- bmk_post_stock_movement: movement + warehouse branch; journal/audit take the record branch.
CREATE OR REPLACE FUNCTION public.bmk_post_stock_movement(t uuid, c uuid, b uuid, p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid; m bmk.stock_movements%rowtype;
        it bmk.items%rowtype; st bmk.item_stock%rowtype; v_period uuid; v_j uuid;
        v_inbound boolean; v_qty numeric; v_value numeric; v_new_onhand numeric; v_new_avg numeric; v_eff_cost numeric;
BEGIN
  PERFORM bmk.require_module(t,c,'inventory');
  SELECT * INTO m FROM bmk.stock_movements WHERE id=p_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Movement not found' USING errcode='42501'; END IF;
  v_actor := bmk.actor_can_branch(t,c,'inventory.post',m.branch_id);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.warehouses w WHERE w.id=m.warehouse_id AND w.tenant_id=t AND w.company_id=c
      AND w.branch_id IS NOT NULL AND bmk.actor_can_branch(t,c,'inventory.post',w.branch_id) IS NULL) THEN
    RAISE EXCEPTION 'Access denied for warehouse branch' USING errcode='42501'; END IF;
  IF m.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only draft movements can be posted' USING errcode='22023'; END IF;
  SELECT * INTO it FROM bmk.items WHERE id=m.item_id AND tenant_id=t AND company_id=c;
  IF it.inventory_account_id IS NULL THEN RAISE EXCEPTION 'Item has no inventory account' USING errcode='22023'; END IF;
  SELECT id INTO v_period FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND is_open AND m.movement_date BETWEEN starts_on AND ends_on ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period' USING errcode='22023'; END IF;

  -- lock / create the per-location stock row
  SELECT * INTO st FROM bmk.item_stock WHERE item_id=m.item_id AND warehouse_id=m.warehouse_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF st.item_id IS NULL THEN
    INSERT INTO bmk.item_stock(tenant_id,company_id,item_id,warehouse_id,on_hand,avg_cost) VALUES (t,c,m.item_id,m.warehouse_id,0,0);
    st.on_hand := 0; st.avg_cost := 0;
  END IF;

  v_inbound := (m.movement_type = 'RECEIPT') OR (m.movement_type = 'ADJUST' AND m.quantity > 0);
  v_qty := abs(m.quantity);

  IF v_inbound THEN
    v_eff_cost := m.unit_cost;
    v_value := v_qty * v_eff_cost;
    v_new_onhand := st.on_hand + v_qty;
    v_new_avg := CASE WHEN v_new_onhand > 0 THEN (st.on_hand*st.avg_cost + v_value) / v_new_onhand ELSE st.avg_cost END;
  ELSE
    IF v_qty > st.on_hand THEN RAISE EXCEPTION 'Issue exceeds quantity on hand' USING errcode='22023'; END IF;
    v_eff_cost := st.avg_cost;                 -- outbound costed at current moving average
    v_value := v_qty * v_eff_cost;
    v_new_onhand := st.on_hand - v_qty;
    v_new_avg := st.avg_cost;
  END IF;

  UPDATE bmk.item_stock SET on_hand=v_new_onhand, avg_cost=v_new_avg
    WHERE item_id=m.item_id AND warehouse_id=m.warehouse_id AND tenant_id=t AND company_id=c;

  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),m.branch_id,v_period,m.movement_date,'Stock '||m.movement_type||' '||m.movement_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_j;
  IF v_inbound THEN
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,it.inventory_account_id,v_value,0),(t,c,v_j,2,m.offset_account_id,0,v_value);
  ELSE
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,m.offset_account_id,v_value,0),(t,c,v_j,2,it.inventory_account_id,0,v_value);
  END IF;

  UPDATE bmk.stock_movements SET status='POSTED', journal_id=v_j, value=v_value, unit_cost=v_eff_cost WHERE id=m.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,m.branch_id,v_actor,'inventory.movement.post','stock_movement',m.id,gen_random_uuid(),now());
  RETURN v_j;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_stock_movement(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_stock_movement(uuid,uuid,uuid,uuid) TO authenticated;


-- bmk_approve_stock_transfer: NULL-branch transfer only for company-wide checker.
CREATE OR REPLACE FUNCTION public.bmk_approve_stock_transfer(t uuid,c uuid,b uuid,p_transfer_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid; v_transfer bmk.stock_transfers%rowtype;
BEGIN
  PERFORM bmk.require_module(t,c,'inventory');
  SELECT * INTO v_transfer FROM bmk.stock_transfers x
    WHERE x.id=p_transfer_id AND x.tenant_id=t AND x.company_id=c FOR UPDATE;
  IF v_transfer.id IS NULL THEN RAISE EXCEPTION 'Transfer not found in this company' USING errcode='42501'; END IF;
  -- A company-wide (NULL-branch) transfer needs a company-wide checker assignment.
  v_actor := bmk.actor_can_branch(t,c,'journal.check',v_transfer.branch_id);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF v_transfer.status<>'DRAFT' THEN RAISE EXCEPTION 'Only draft transfers can be approved' USING errcode='22023'; END IF;
  IF v_transfer.created_by=v_actor THEN RAISE EXCEPTION 'Transfer maker cannot approve it' USING errcode='42501'; END IF;
  UPDATE bmk.stock_transfers SET status='APPROVED',approved_by=v_actor WHERE id=v_transfer.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_transfer.branch_id,v_actor,'inventory.transfer.approve','stock_transfer',v_transfer.id,gen_random_uuid(),now());
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_approve_stock_transfer(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_approve_stock_transfer(uuid,uuid,uuid,uuid) TO authenticated;


-- bmk_promote_students: years/student/grade/section scoped; enrollment update tenant/company-bound.
CREATE OR REPLACE FUNCTION public.bmk_promote_students(t uuid, c uuid, p_from_year uuid, p_to_year uuid, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE x jsonb; v_student uuid; v_grade uuid; v_section uuid; v_action text; v_cap int; v_used int; v_done int := 0; v_skipped int := 0; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_from_year = p_to_year THEN RAISE EXCEPTION 'from and to academic years must differ' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.academic_years WHERE id=p_from_year AND tenant_id=t AND company_id=c)
     OR NOT EXISTS (SELECT 1 FROM bmk.academic_years WHERE id=p_to_year AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Academic year outside company' USING errcode='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) LOOP
    v_student := (x->>'student_id')::uuid; v_grade := (x->>'to_grade_level_id')::uuid; v_section := (x->>'to_section_id')::uuid;
    v_action := upper(coalesce(nullif(x->>'action',''),'PROMOTED'));
    IF v_action NOT IN ('PROMOTED','REPEATED') THEN RAISE EXCEPTION 'Invalid action %', v_action USING errcode='22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM bmk.students WHERE id=v_student AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Student outside company' USING errcode='22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM bmk.grade_levels WHERE id=v_grade AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Grade level outside company' USING errcode='22023'; END IF;
    IF v_section IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.sections WHERE id=v_section AND tenant_id=t AND company_id=c AND academic_year_id=p_to_year AND grade_level_id=v_grade) THEN RAISE EXCEPTION 'Section outside company/year/grade' USING errcode='22023'; END IF;
    -- must have a from-year enrollment; skip if already has a to-year one (idempotent re-run)
    IF NOT EXISTS (SELECT 1 FROM bmk.enrollments WHERE student_id=v_student AND academic_year_id=p_from_year AND tenant_id=t AND company_id=c) THEN v_skipped := v_skipped+1; CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM bmk.enrollments WHERE student_id=v_student AND academic_year_id=p_to_year AND tenant_id=t AND company_id=c) THEN v_skipped := v_skipped+1; CONTINUE; END IF;
    IF v_section IS NOT NULL THEN
      SELECT capacity INTO v_cap FROM bmk.sections WHERE id=v_section AND tenant_id=t AND company_id=c;
      IF v_cap IS NOT NULL AND v_cap > 0 THEN SELECT count(*) INTO v_used FROM bmk.enrollments WHERE section_id=v_section AND tenant_id=t AND company_id=c AND status IN ('ENROLLED','REPEATED'); IF v_used >= v_cap THEN RAISE EXCEPTION 'Section is full (capacity %) for student %', v_cap, v_student USING errcode='22023'; END IF; END IF;
    END IF;
    -- preserve prior record: mark its status, do not delete
    UPDATE bmk.enrollments SET status=v_action WHERE student_id=v_student AND academic_year_id=p_from_year AND tenant_id=t AND company_id=c;
    INSERT INTO bmk.enrollments(tenant_id,company_id,student_id,academic_year_id,grade_level_id,section_id,status,enrolled_on,created_by)
      VALUES (t,c,v_student,p_to_year,v_grade,v_section,'ENROLLED',current_date,auth.uid());
    v_done := v_done+1;
  END LOOP;
  RETURN jsonb_build_object('promoted', v_done, 'skipped', v_skipped);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_promote_students(uuid,uuid,uuid,uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_promote_students(uuid,uuid,uuid,uuid,jsonb) TO authenticated;


-- bmk_record_attendance: section/student scoped; conflict update cannot overwrite another company.
CREATE OR REPLACE FUNCTION public.bmk_record_attendance(t uuid, c uuid, p_section uuid, p_date date, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE x jsonb; v_n int := 0; v_status text; v_student uuid; v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF NOT EXISTS (SELECT 1 FROM bmk.sections WHERE id=p_section AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Section outside company' USING errcode='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) LOOP
    v_status := upper(coalesce(nullif(x->>'status',''),'PRESENT'));
    IF v_status NOT IN ('PRESENT','ABSENT','LATE','EXCUSED') THEN RAISE EXCEPTION 'Invalid status %', v_status USING errcode='22023'; END IF;
    v_student := (x->>'student_id')::uuid;
    IF NOT EXISTS (SELECT 1 FROM bmk.students WHERE id=v_student AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Student outside company' USING errcode='22023'; END IF;
    INSERT INTO bmk.attendance(tenant_id,company_id,section_id,student_id,attendance_date,status,note,recorded_by)
      VALUES (t,c,p_section,v_student,p_date,v_status,nullif(x->>'note',''),auth.uid())
      ON CONFLICT (section_id, student_id, attendance_date) DO UPDATE SET status=excluded.status, note=excluded.note, recorded_by=excluded.recorded_by, recorded_at=now()
      WHERE bmk.attendance.tenant_id=t AND bmk.attendance.company_id=c
      RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Attendance row outside company' USING errcode='42501'; END IF;
    v_n := v_n+1;
  END LOOP;
  RETURN jsonb_build_object('recorded', v_n);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_record_attendance(uuid,uuid,uuid,date,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_record_attendance(uuid,uuid,uuid,date,jsonb) TO authenticated;


-- bmk_enter_result: student scoped; existing result read/update tenant/company-bound.
CREATE OR REPLACE FUNCTION public.bmk_enter_result(t uuid, c uuid, p_assessment uuid, p_student uuid, p_marks numeric, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE asm bmk.assessments%rowtype; v_id uuid; v_old numeric; v_grade text; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  SELECT * INTO asm FROM bmk.assessments WHERE id=p_assessment AND tenant_id=t AND company_id=c;
  IF asm.id IS NULL THEN RAISE EXCEPTION 'Assessment not found' USING errcode='22023'; END IF;
  IF asm.status = 'PUBLISHED' THEN RAISE EXCEPTION 'Results are published and locked' USING errcode='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.students WHERE id=p_student AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Student outside company' USING errcode='22023'; END IF;
  IF p_marks IS NOT NULL AND (p_marks < 0 OR p_marks > asm.max_marks) THEN RAISE EXCEPTION 'Marks % out of range [0, %]', p_marks, asm.max_marks USING errcode='22023'; END IF;
  v_grade := bmk.default_grade(CASE WHEN asm.max_marks>0 THEN p_marks/asm.max_marks*100 ELSE NULL END);
  SELECT id, marks INTO v_id, v_old FROM bmk.student_results WHERE assessment_id=p_assessment AND student_id=p_student AND tenant_id=t AND company_id=c;
  IF v_id IS NULL THEN
    INSERT INTO bmk.student_results(tenant_id,company_id,assessment_id,student_id,marks,grade,entered_by) VALUES (t,c,p_assessment,p_student,p_marks,v_grade,auth.uid()) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.student_results SET marks=p_marks, grade=v_grade, entered_by=auth.uid(), entered_at=now() WHERE id=v_id AND tenant_id=t AND company_id=c;
  END IF;
  IF v_old IS DISTINCT FROM p_marks THEN
    INSERT INTO bmk.result_audit(tenant_id,company_id,student_result_id,assessment_id,student_id,old_marks,new_marks,changed_by,reason) VALUES (t,c,v_id,p_assessment,p_student,v_old,p_marks,auth.uid(),nullif(p_reason,''));
  END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_enter_result(uuid,uuid,uuid,uuid,numeric,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_enter_result(uuid,uuid,uuid,uuid,numeric,text) TO authenticated;


-- bmk_bill_student_fee: academic year (and tax account) scoped before billing.
CREATE OR REPLACE FUNCTION public.bmk_bill_student_fee(t uuid, c uuid, b uuid, p_student uuid, p_year uuid, p_fee_item uuid, p_amount numeric, p_invoice_number text, p_invoice_date date, p_due_date date, p_tax_account uuid, p_tax_amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE st bmk.students%rowtype; fi bmk.fee_items%rowtype; v_amt numeric; v_inv uuid; v_sf uuid; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF NOT EXISTS (SELECT 1 FROM bmk.academic_years WHERE id=p_year AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Academic year outside company' USING errcode='22023'; END IF;
  IF p_tax_account IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_tax_account AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Tax account outside company' USING errcode='22023'; END IF;
  SELECT * INTO st FROM bmk.students WHERE id=p_student AND tenant_id=t AND company_id=c;
  IF st.id IS NULL THEN RAISE EXCEPTION 'Student not found' USING errcode='22023'; END IF;
  IF st.customer_id IS NULL THEN RAISE EXCEPTION 'Student has no linked AR customer; link one before billing' USING errcode='22023'; END IF;
  SELECT * INTO fi FROM bmk.fee_items WHERE id=p_fee_item AND tenant_id=t AND company_id=c AND active;
  IF fi.id IS NULL THEN RAISE EXCEPTION 'Fee item not found' USING errcode='22023'; END IF;
  IF fi.revenue_account_id IS NULL THEN RAISE EXCEPTION 'Fee item has no revenue account' USING errcode='22023'; END IF;
  v_amt := coalesce(p_amount, fi.amount);
  v_inv := public.bmk_save_ar_invoice(t,c,b, NULL, st.customer_id, p_invoice_number, coalesce(p_invoice_date,current_date), NULL, p_tax_account, coalesce(p_tax_amount,0),
             jsonb_build_array(jsonb_build_object('account_id', fi.revenue_account_id, 'description', 'Fee: '||fi.name||' ('||st.student_no||')', 'amount', v_amt)));
  PERFORM public.bmk_post_ar_invoice(t,c,b,v_inv);
  INSERT INTO bmk.student_fees(tenant_id,company_id,student_id,academic_year_id,fee_item_id,amount,due_date,status,ar_invoice_id,created_by)
    VALUES (t,c,p_student,p_year,p_fee_item,v_amt,p_due_date,'BILLED',v_inv,auth.uid()) RETURNING id INTO v_sf;
  RETURN jsonb_build_object('student_fee_id', v_sf, 'ar_invoice_id', v_inv, 'amount', v_amt::text);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_bill_student_fee(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text,date,date,uuid,numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_bill_student_fee(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text,date,date,uuid,numeric) TO authenticated;


-- bmk_save_allocation: admin/masterdata.manage + 'gl' gate + scoped account/cost centers.
CREATE OR REPLACE FUNCTION public.bmk_save_allocation(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_source_account uuid, p_source_cc uuid, p_targets jsonb, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_sum numeric; x jsonb; BEGIN
  IF NOT bmk.can_admin_company(auth.uid(),t,c) AND bmk.journal_actor(t,c,NULL,'masterdata.manage') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  IF p_source_account IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_source_account AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Source account outside company' USING errcode='22023'; END IF;
  IF p_source_cc IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.cost_centers WHERE id=p_source_cc AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Source cost center outside company' USING errcode='22023'; END IF;
  SELECT coalesce(sum((el->>'pct')::numeric),0) INTO v_sum FROM jsonb_array_elements(coalesce(p_targets,'[]'::jsonb)) el;
  IF round(v_sum,6) <> 100 THEN RAISE EXCEPTION 'Target percentages must sum to 100 (got %)', v_sum USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.allocation_rules(tenant_id,company_id,code,name,source_account_id,source_cost_center_id,active) VALUES (t,c,p_code,p_name,p_source_account,p_source_cc,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.allocation_rules SET code=p_code,name=p_name,source_account_id=p_source_account,source_cost_center_id=p_source_cc,active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Allocation rule not found' USING errcode='42501'; END IF;
  END IF;
  DELETE FROM bmk.allocation_targets WHERE rule_id=v_id AND tenant_id=t AND company_id=c;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_targets,'[]'::jsonb)) LOOP
    IF NOT EXISTS (SELECT 1 FROM bmk.cost_centers WHERE id=(x->>'target_cost_center_id')::uuid AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Target cost center outside company' USING errcode='22023'; END IF;
    INSERT INTO bmk.allocation_targets(tenant_id,company_id,rule_id,target_cost_center_id,pct) VALUES (t,c,v_id,(x->>'target_cost_center_id')::uuid,(x->>'pct')::numeric);
  END LOOP;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_allocation(uuid,uuid,uuid,text,text,uuid,uuid,jsonb,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_allocation(uuid,uuid,uuid,text,text,uuid,uuid,jsonb,boolean) TO authenticated;


-- bmk_save_po: procurement.manage/admin + 'procurement' gate + scoped supplier/item/account/tax; edit bound to record branch.
CREATE OR REPLACE FUNCTION public.bmk_save_po(t uuid, c uuid, b uuid, p_id uuid, p_supplier uuid, p_po_number text, p_order_date date, p_currency text, p_notes text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid; v_id uuid; v_branch uuid; x jsonb; v_no int := 0; v_sub numeric := 0; v_tax numeric := 0; v_rate numeric; v_amt numeric; v_dec int; v_disp text; BEGIN
  PERFORM bmk.require_module(t,c,'procurement');
  IF p_id IS NULL THEN
    v_actor := bmk.journal_actor(t,c,b,'procurement.manage');
  ELSE
    SELECT branch_id INTO v_branch FROM bmk.purchase_orders WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT';
    IF NOT FOUND THEN RAISE EXCEPTION 'PO not found or not editable (must be DRAFT)' USING errcode='42501'; END IF;
    v_actor := bmk.actor_can_branch(t,c,'procurement.manage',v_branch);
  END IF;
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_supplier IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.suppliers WHERE id=p_supplier AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Supplier outside company' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  IF p_id IS NULL THEN
    INSERT INTO bmk.purchase_orders(tenant_id,company_id,branch_id,po_number,supplier_id,order_date,currency,status,notes,created_by) VALUES (t,c,b,p_po_number,p_supplier,p_order_date,nullif(p_currency,''),'DRAFT',nullif(p_notes,''),auth.uid()) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'po'); IF v_disp IS NOT NULL THEN UPDATE bmk.purchase_orders SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.purchase_orders SET supplier_id=p_supplier,po_number=p_po_number,order_date=p_order_date,currency=nullif(p_currency,''),notes=nullif(p_notes,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'PO not found or not editable (must be DRAFT)' USING errcode='42501'; END IF;
    DELETE FROM bmk.purchase_order_lines WHERE po_id=v_id AND tenant_id=t AND company_id=c;
  END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    v_no := v_no+1; v_amt := round(coalesce((x->>'quantity')::numeric,0) * coalesce((x->>'unit_price')::numeric,0), v_dec);
    IF nullif(x->>'item_id','') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.items WHERE id=nullif(x->>'item_id','')::uuid AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Item outside company' USING errcode='22023'; END IF;
    IF nullif(x->>'expense_account_id','') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=nullif(x->>'expense_account_id','')::uuid AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Expense account outside company' USING errcode='22023'; END IF;
    v_rate := 0; IF nullif(x->>'tax_code_id','') IS NOT NULL THEN SELECT rate_percent INTO v_rate FROM bmk.tax_codes WHERE id=nullif(x->>'tax_code_id','')::uuid AND tenant_id=t AND company_id=c; IF v_rate IS NULL THEN RAISE EXCEPTION 'Tax code outside company' USING errcode='22023'; END IF; END IF;
    v_sub := v_sub + v_amt; v_tax := v_tax + round(v_amt * coalesce(v_rate,0)/100.0, v_dec);
    INSERT INTO bmk.purchase_order_lines(tenant_id,company_id,po_id,line_no,item_id,description,quantity,unit_price,line_amount,expense_account_id,tax_code_id) VALUES (t,c,v_id,v_no,nullif(x->>'item_id','')::uuid,nullif(x->>'description',''),coalesce((x->>'quantity')::numeric,0),coalesce((x->>'unit_price')::numeric,0),v_amt,nullif(x->>'expense_account_id','')::uuid,nullif(x->>'tax_code_id','')::uuid);
  END LOOP;
  UPDATE bmk.purchase_orders SET subtotal=v_sub, tax_amount=v_tax, total=v_sub+v_tax WHERE id=v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_po(uuid,uuid,uuid,uuid,uuid,text,date,text,text,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_po(uuid,uuid,uuid,uuid,uuid,text,date,text,text,jsonb) TO authenticated;


-- bmk_save_so: editing a DRAFT is bound to the record branch.
CREATE OR REPLACE FUNCTION public.bmk_save_so(t uuid, c uuid, b uuid, p_id uuid, p_customer uuid, p_so_number text, p_order_date date, p_currency text, p_notes text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid; v_id uuid; v_branch uuid; x jsonb; v_no int := 0; v_sub numeric := 0; v_tax numeric := 0; v_rate numeric; v_amt numeric; v_dec int; v_disp text; BEGIN
  PERFORM bmk.require_module(t,c,'sales');
  IF p_id IS NULL THEN
    v_actor := bmk.journal_actor(t,c,b,'sales.manage');
  ELSE
    SELECT branch_id INTO v_branch FROM bmk.sales_orders WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT';
    IF NOT FOUND THEN RAISE EXCEPTION 'SO not found or not editable (must be DRAFT)' USING errcode='42501'; END IF;
    v_actor := bmk.actor_can_branch(t,c,'sales.manage',v_branch);
  END IF;
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_customer IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.customers WHERE id=p_customer AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Customer outside company' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  IF p_id IS NULL THEN
    INSERT INTO bmk.sales_orders(tenant_id,company_id,branch_id,so_number,customer_id,order_date,currency,status,notes,created_by) VALUES (t,c,b,p_so_number,p_customer,p_order_date,nullif(p_currency,''),'DRAFT',nullif(p_notes,''),auth.uid()) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'so'); IF v_disp IS NOT NULL THEN UPDATE bmk.sales_orders SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.sales_orders SET customer_id=p_customer,so_number=p_so_number,order_date=p_order_date,currency=nullif(p_currency,''),notes=nullif(p_notes,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'SO not found or not editable (must be DRAFT)' USING errcode='42501'; END IF;
    DELETE FROM bmk.sales_order_lines WHERE so_id=v_id AND tenant_id=t AND company_id=c;
  END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    v_no := v_no+1; v_amt := round(coalesce((x->>'quantity')::numeric,0) * coalesce((x->>'unit_price')::numeric,0), v_dec);
    IF nullif(x->>'item_id','') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.items WHERE id=nullif(x->>'item_id','')::uuid AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Item outside company' USING errcode='22023'; END IF;
    IF nullif(x->>'revenue_account_id','') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=nullif(x->>'revenue_account_id','')::uuid AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Revenue account outside company' USING errcode='22023'; END IF;
    v_rate := 0; IF nullif(x->>'tax_code_id','') IS NOT NULL THEN SELECT rate_percent INTO v_rate FROM bmk.tax_codes WHERE id=nullif(x->>'tax_code_id','')::uuid AND tenant_id=t AND company_id=c; IF v_rate IS NULL THEN RAISE EXCEPTION 'Tax code outside company' USING errcode='22023'; END IF; END IF;
    v_sub := v_sub + v_amt; v_tax := v_tax + round(v_amt * coalesce(v_rate,0)/100.0, v_dec);
    INSERT INTO bmk.sales_order_lines(tenant_id,company_id,so_id,line_no,item_id,description,quantity,unit_price,line_amount,revenue_account_id,tax_code_id) VALUES (t,c,v_id,v_no,nullif(x->>'item_id','')::uuid,nullif(x->>'description',''),coalesce((x->>'quantity')::numeric,0),coalesce((x->>'unit_price')::numeric,0),v_amt,nullif(x->>'revenue_account_id','')::uuid,nullif(x->>'tax_code_id','')::uuid);
  END LOOP;
  UPDATE bmk.sales_orders SET subtotal=v_sub, tax_amount=v_tax, total=v_sub+v_tax WHERE id=v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_so(uuid,uuid,uuid,uuid,uuid,text,date,text,text,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_so(uuid,uuid,uuid,uuid,uuid,text,date,text,text,jsonb) TO authenticated;


-- bmk_confirm_so: confirming a DRAFT is bound to the record branch.
CREATE OR REPLACE FUNCTION public.bmk_confirm_so(t uuid, c uuid, b uuid, p_so uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid; v_id uuid; v_branch uuid;
BEGIN
  PERFORM bmk.require_module(t,c,'sales');
  SELECT branch_id INTO v_branch FROM bmk.sales_orders WHERE id=p_so AND tenant_id=t AND company_id=c AND status='DRAFT';
  IF NOT FOUND THEN RAISE EXCEPTION 'SO not found or not in DRAFT' USING errcode='22023'; END IF;
  v_actor := bmk.actor_can_branch(t,c,'ar.manage',v_branch);
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN
    RAISE EXCEPTION 'Access denied' USING errcode='42501';
  END IF;
  UPDATE bmk.sales_orders SET status='CONFIRMED'
    WHERE id=p_so AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'SO not found or not in DRAFT' USING errcode='22023'; END IF;
END $function$;
REVOKE EXECUTE ON FUNCTION public.bmk_confirm_so(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_confirm_so(uuid,uuid,uuid,uuid) TO authenticated;


-- bmk_save_ap_invoice: editing a DRAFT is bound to the record branch.
CREATE OR REPLACE FUNCTION public.bmk_save_ap_invoice(t uuid, c uuid, b uuid, p_id uuid, p_supplier_id uuid, p_number text, p_date date, p_currency text, p_tax_account_id uuid, p_tax_amount numeric, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := NULL::uuid; v_id uuid; v_branch uuid; v_sub numeric; ln jsonb; v_n int := 0;
BEGIN
  PERFORM bmk.require_module(t,c,'ap');
  IF p_id IS NULL THEN
    v_actor := bmk.journal_actor(t,c,b,'ap.manage');
  ELSE
    SELECT branch_id INTO v_branch FROM bmk.ap_invoices WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT';
    IF NOT FOUND THEN RAISE EXCEPTION 'Draft invoice not found' USING errcode='42501'; END IF;
    v_actor := bmk.actor_can_branch(t,c,'ap.manage',v_branch);
  END IF;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) < 1 THEN
    RAISE EXCEPTION 'At least one line required' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v_sub FROM jsonb_array_elements(p_lines) x;
  IF v_sub <= 0 THEN RAISE EXCEPTION 'Invoice subtotal must be positive' USING errcode='22023'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO bmk.ap_invoices(tenant_id,company_id,id,branch_id,supplier_id,invoice_number,invoice_date,currency,status,subtotal,tax_amount,total,tax_account_id,created_by)
      VALUES (t,c,gen_random_uuid(),b,p_supplier_id,p_number,p_date,p_currency,'DRAFT',v_sub,coalesce(p_tax_amount,0),v_sub+coalesce(p_tax_amount,0),p_tax_account_id,v_actor)
      RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.ap_invoices SET supplier_id=p_supplier_id, invoice_number=p_number, invoice_date=p_date, currency=p_currency,
      subtotal=v_sub, tax_amount=coalesce(p_tax_amount,0), total=v_sub+coalesce(p_tax_amount,0), tax_account_id=p_tax_account_id
      WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Draft invoice not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.ap_invoice_lines WHERE tenant_id=t AND company_id=c AND invoice_id=v_id;
  END IF;

  FOR ln IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_n := v_n + 1;
    INSERT INTO bmk.ap_invoice_lines(tenant_id,company_id,invoice_id,line_no,account_id,description,amount)
      VALUES (t,c,v_id,v_n,(ln->>'account_id')::uuid,coalesce(ln->>'description',''),coalesce((ln->>'amount')::numeric,0));
  END LOOP;
  RETURN v_id;
END $function$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_ap_invoice(uuid,uuid,uuid,uuid,uuid,text,date,text,uuid,numeric,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_ap_invoice(uuid,uuid,uuid,uuid,uuid,text,date,text,uuid,numeric,jsonb) TO authenticated;


-- bmk_save_ar_invoice: editing a DRAFT is bound to the record branch.
CREATE OR REPLACE FUNCTION public.bmk_save_ar_invoice(t uuid, c uuid, b uuid, p_id uuid, p_customer_id uuid, p_number text, p_date date, p_currency text, p_tax_account_id uuid, p_tax_amount numeric, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := NULL::uuid; v_id uuid; v_branch uuid; v_sub numeric; ln jsonb; v_n int := 0;
BEGIN
  PERFORM bmk.require_module(t,c,'ar');
  IF p_id IS NULL THEN
    v_actor := bmk.journal_actor(t,c,b,'ar.manage');
  ELSE
    SELECT branch_id INTO v_branch FROM bmk.ar_invoices WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT';
    IF NOT FOUND THEN RAISE EXCEPTION 'Draft invoice not found' USING errcode='42501'; END IF;
    v_actor := bmk.actor_can_branch(t,c,'ar.manage',v_branch);
  END IF;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) < 1 THEN
    RAISE EXCEPTION 'At least one line required' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v_sub FROM jsonb_array_elements(p_lines) x;
  IF v_sub <= 0 THEN RAISE EXCEPTION 'Invoice subtotal must be positive' USING errcode='22023'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO bmk.ar_invoices(tenant_id,company_id,id,branch_id,customer_id,invoice_number,invoice_date,currency,status,subtotal,tax_amount,total,tax_account_id,created_by)
      VALUES (t,c,gen_random_uuid(),b,p_customer_id,p_number,p_date,p_currency,'DRAFT',v_sub,coalesce(p_tax_amount,0),v_sub+coalesce(p_tax_amount,0),p_tax_account_id,v_actor)
      RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.ar_invoices SET customer_id=p_customer_id, invoice_number=p_number, invoice_date=p_date, currency=p_currency,
      subtotal=v_sub, tax_amount=coalesce(p_tax_amount,0), total=v_sub+coalesce(p_tax_amount,0), tax_account_id=p_tax_account_id
      WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Draft invoice not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.ar_invoice_lines WHERE tenant_id=t AND company_id=c AND invoice_id=v_id;
  END IF;

  FOR ln IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_n := v_n + 1;
    INSERT INTO bmk.ar_invoice_lines(tenant_id,company_id,invoice_id,line_no,account_id,description,amount)
      VALUES (t,c,v_id,v_n,(ln->>'account_id')::uuid,coalesce(ln->>'description',''),coalesce((ln->>'amount')::numeric,0));
  END LOOP;
  RETURN v_id;
END $function$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_ar_invoice(uuid,uuid,uuid,uuid,uuid,text,date,text,uuid,numeric,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_ar_invoice(uuid,uuid,uuid,uuid,uuid,text,date,text,uuid,numeric,jsonb) TO authenticated;


-- bmk_save_ap_payment: editing a DRAFT is bound to the record branch.
CREATE OR REPLACE FUNCTION public.bmk_save_ap_payment(t uuid, c uuid, b uuid, p_id uuid, p_supplier_id uuid, p_number text, p_date date, p_cash_account_id uuid, p_currency text, p_amount numeric, p_allocations jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := NULL::uuid; v_id uuid; v_branch uuid; a jsonb; v_alloc numeric;
BEGIN
  PERFORM bmk.require_module(t,c,'treasury');
  IF p_id IS NULL THEN
    v_actor := bmk.journal_actor(t,c,b,'treasury.manage');
  ELSE
    SELECT branch_id INTO v_branch FROM bmk.ap_payments WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT';
    IF NOT FOUND THEN RAISE EXCEPTION 'Draft payment not found' USING errcode='42501'; END IF;
    v_actor := bmk.actor_can_branch(t,c,'treasury.manage',v_branch);
  END IF;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF coalesce(p_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be positive' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v_alloc FROM jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) x;
  IF v_alloc > p_amount THEN RAISE EXCEPTION 'Allocations exceed payment amount' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.ap_payments(tenant_id,company_id,id,branch_id,supplier_id,payment_number,payment_date,cash_account_id,currency,amount,status,created_by)
      VALUES (t,c,gen_random_uuid(),b,p_supplier_id,p_number,p_date,p_cash_account_id,p_currency,p_amount,'DRAFT',v_actor) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.ap_payments SET supplier_id=p_supplier_id,payment_number=p_number,payment_date=p_date,cash_account_id=p_cash_account_id,currency=p_currency,amount=p_amount
      WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Draft payment not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.ap_payment_allocations WHERE tenant_id=t AND company_id=c AND payment_id=v_id;
  END IF;
  FOR a IN SELECT * FROM jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) LOOP
    INSERT INTO bmk.ap_payment_allocations(tenant_id,company_id,payment_id,invoice_id,amount)
      VALUES (t,c,v_id,(a->>'invoice_id')::uuid,coalesce((a->>'amount')::numeric,0));
  END LOOP;
  RETURN v_id;
END $function$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_ap_payment(uuid,uuid,uuid,uuid,uuid,text,date,uuid,text,numeric,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_ap_payment(uuid,uuid,uuid,uuid,uuid,text,date,uuid,text,numeric,jsonb) TO authenticated;


-- bmk_save_ar_receipt: editing a DRAFT is bound to the record branch.
CREATE OR REPLACE FUNCTION public.bmk_save_ar_receipt(t uuid, c uuid, b uuid, p_id uuid, p_customer_id uuid, p_number text, p_date date, p_cash_account_id uuid, p_currency text, p_amount numeric, p_allocations jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := NULL::uuid; v_id uuid; v_branch uuid; a jsonb; v_alloc numeric;
BEGIN
  PERFORM bmk.require_module(t,c,'treasury');
  IF p_id IS NULL THEN
    v_actor := bmk.journal_actor(t,c,b,'treasury.manage');
  ELSE
    SELECT branch_id INTO v_branch FROM bmk.ar_receipts WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT';
    IF NOT FOUND THEN RAISE EXCEPTION 'Draft receipt not found' USING errcode='42501'; END IF;
    v_actor := bmk.actor_can_branch(t,c,'treasury.manage',v_branch);
  END IF;
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF coalesce(p_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be positive' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v_alloc FROM jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) x;
  IF v_alloc > p_amount THEN RAISE EXCEPTION 'Allocations exceed receipt amount' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.ar_receipts(tenant_id,company_id,id,branch_id,customer_id,receipt_number,receipt_date,cash_account_id,currency,amount,status,created_by)
      VALUES (t,c,gen_random_uuid(),b,p_customer_id,p_number,p_date,p_cash_account_id,p_currency,p_amount,'DRAFT',v_actor) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.ar_receipts SET customer_id=p_customer_id,receipt_number=p_number,receipt_date=p_date,cash_account_id=p_cash_account_id,currency=p_currency,amount=p_amount
      WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Draft receipt not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.ar_receipt_allocations WHERE tenant_id=t AND company_id=c AND receipt_id=v_id;
  END IF;
  FOR a IN SELECT * FROM jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) LOOP
    INSERT INTO bmk.ar_receipt_allocations(tenant_id,company_id,receipt_id,invoice_id,amount)
      VALUES (t,c,v_id,(a->>'invoice_id')::uuid,coalesce((a->>'amount')::numeric,0));
  END LOOP;
  RETURN v_id;
END $function$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_ar_receipt(uuid,uuid,uuid,uuid,uuid,text,date,uuid,text,numeric,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_ar_receipt(uuid,uuid,uuid,uuid,uuid,text,date,uuid,text,numeric,jsonb) TO authenticated;


-- bmk_balances_by_dimension: 'gl' module gate.
CREATE OR REPLACE FUNCTION public.bmk_balances_by_dimension(t uuid, c uuid, p_from date, p_to date, p_dim text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_rows jsonb; BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  IF p_dim IS NULL OR p_dim NOT IN ('cost_center','profit_center','department','segment','functional_area') THEN
    RAISE EXCEPTION 'Invalid dimension' USING errcode='22023';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('key', k, 'debit', dr::text, 'credit', cr::text, 'balance', (dr-cr)::text) ORDER BY k), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT CASE p_dim
             WHEN 'cost_center' THEN jl.cost_center_id::text
             WHEN 'profit_center' THEN jl.profit_center_id::text
             WHEN 'department' THEN jl.department_id::text
             WHEN 'segment' THEN jl.segment::text
             WHEN 'functional_area' THEN jl.functional_area::text
           END AS k,
           coalesce(sum(jl.debit),0) AS dr, coalesce(sum(jl.credit),0) AS cr
    FROM bmk.journal_lines jl
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
    WHERE jl.tenant_id=t AND jl.company_id=c
    GROUP BY 1
  ) g;
  RETURN jsonb_build_object('dimension', p_dim, 'from', p_from, 'to', p_to, 'rows', v_rows);
END $function$;
REVOKE EXECUTE ON FUNCTION public.bmk_balances_by_dimension(uuid,uuid,date,date,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_balances_by_dimension(uuid,uuid,date,date,text) TO authenticated;


-- bmk_open_items_workspace: GL open items, so the 'gl' module gate applies.
CREATE OR REPLACE FUNCTION public.bmk_open_items_workspace(t uuid, c uuid, p_account_id uuid, p_only_open boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'oi_accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.open_item_managed AND a.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',o.id,'account_id',o.account_id,'partner_type',o.partner_type,'partner_id',o.partner_id,
        'entry_date',o.entry_date,'document_no',o.document_no,'amount',o.amount::text,'currency',o.currency,
        'open',o.open) ORDER BY o.entry_date, o.document_no)
      FROM bmk.open_items o
      WHERE o.tenant_id=t AND o.company_id=c
        AND (p_account_id IS NULL OR o.account_id=p_account_id)
        AND (NOT coalesce(p_only_open,true) OR o.open)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_open_items_workspace(uuid,uuid,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_open_items_workspace(uuid,uuid,uuid,boolean) TO authenticated;


-- bmk.fx_rate: tenant members only, and no client grant (no client caller;
-- internal SECURITY DEFINER callers run as owner and keep working).
CREATE OR REPLACE FUNCTION bmk.fx_rate(t uuid, p_from text, p_to text, p_as_of date)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT CASE WHEN NOT EXISTS (
      SELECT 1 FROM bmk.user_identities i
      JOIN bmk.tenant_memberships m ON m.user_id=i.user_id AND m.active AND m.tenant_id=t
      WHERE i.auth_user_id=auth.uid())
    THEN NULL::numeric
    WHEN p_from = p_to THEN 1::numeric ELSE (
    SELECT rate FROM bmk.exchange_rates
    WHERE tenant_id=t AND from_code=p_from AND to_code=p_to AND rate_date <= p_as_of
    ORDER BY rate_date DESC LIMIT 1) END
$fn$;
REVOKE ALL ON FUNCTION bmk.fx_rate(uuid,text,text,date) FROM PUBLIC, anon, authenticated;
