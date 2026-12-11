-- ===== 0041 — Complete per-module entitlement gating (SaaS-001b) =====
-- Extends 0040 (create entry) to the remaining procurement/sales/fixed-assets action RPCs and the module
-- read workspaces, so a managed tenant without the module enabled is blocked server-side on every path and
-- the module's data is not readable. No-op for tenants without a subscription row. Additive & idempotent.

-- ---- Procurement ----
CREATE OR REPLACE FUNCTION public.bmk_receive_po(t uuid, c uuid, b uuid, p_po uuid, p_receipt_date date, p_grni_account uuid, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE po bmk.purchase_orders%rowtype; v_gr uuid := gen_random_uuid(); x jsonb; pl bmk.purchase_order_lines%rowtype; it bmk.items%rowtype; v_mv uuid; v_qty numeric; v_wh uuid; v_count int := 0; v_fully boolean; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'procurement');
  SELECT * INTO po FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND status IN ('APPROVED','RECEIVED');
  IF po.id IS NULL THEN RAISE EXCEPTION 'PO not found or not approved' USING errcode='22023'; END IF;
  INSERT INTO bmk.goods_receipts(tenant_id,company_id,branch_id,id,po_id,receipt_date,created_by) VALUES (t,c,b,v_gr,p_po,p_receipt_date,auth.uid());
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    SELECT * INTO pl FROM bmk.purchase_order_lines WHERE id=(x->>'po_line_id')::uuid AND po_id=p_po;
    IF pl.id IS NULL THEN RAISE EXCEPTION 'PO line not found' USING errcode='22023'; END IF;
    v_qty := coalesce((x->>'quantity')::numeric,0); v_wh := (x->>'warehouse_id')::uuid;
    IF v_qty <= 0 THEN CONTINUE; END IF;
    IF pl.received_qty + v_qty > pl.quantity THEN RAISE EXCEPTION 'Receipt exceeds ordered quantity on line %', pl.line_no USING errcode='22023'; END IF;
    v_mv := NULL; it := NULL;
    IF pl.item_id IS NOT NULL THEN SELECT * INTO it FROM bmk.items WHERE id=pl.item_id AND tenant_id=t AND company_id=c; END IF;
    IF it.id IS NOT NULL AND it.tracked AND v_wh IS NOT NULL THEN
      v_mv := public.bmk_create_stock_movement(t,c,b, pl.item_id, v_wh, p_receipt_date, 'RECEIPT', v_qty, pl.unit_price, p_grni_account, NULL, 'PO '||po.po_number);
      PERFORM public.bmk_post_stock_movement(t,c,b,v_mv);
    END IF;
    INSERT INTO bmk.goods_receipt_lines(tenant_id,company_id,receipt_id,po_line_id,item_id,warehouse_id,quantity,unit_cost,stock_movement_id) VALUES (t,c,v_gr,pl.id,pl.item_id,v_wh,v_qty,pl.unit_price,v_mv);
    UPDATE bmk.purchase_order_lines SET received_qty=received_qty+v_qty WHERE id=pl.id;
    v_count := v_count+1;
  END LOOP;
  SELECT bool_and(received_qty >= quantity) INTO v_fully FROM bmk.purchase_order_lines WHERE po_id=p_po;
  UPDATE bmk.purchase_orders SET status='RECEIVED' WHERE id=p_po;
  RETURN jsonb_build_object('goods_receipt_id', v_gr, 'lines_received', v_count, 'fully_received', coalesce(v_fully,false));
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_invoice_po(t uuid, c uuid, b uuid, p_po uuid, p_invoice_number text, p_invoice_date date, p_tax_account uuid, p_tax_amount numeric, p_grni_account uuid, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE po bmk.purchase_orders%rowtype; x jsonb; pl bmk.purchase_order_lines%rowtype; it bmk.items%rowtype; v_inv uuid; v_lines jsonb := '[]'::jsonb; v_acct uuid; v_amt numeric; v_qty numeric; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'procurement');
  SELECT * INTO po FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND status IN ('RECEIVED','APPROVED','INVOICED');
  IF po.id IS NULL THEN RAISE EXCEPTION 'PO not found or not invoiceable' USING errcode='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    SELECT * INTO pl FROM bmk.purchase_order_lines WHERE id=(x->>'po_line_id')::uuid AND po_id=p_po;
    IF pl.id IS NULL THEN RAISE EXCEPTION 'PO line not found' USING errcode='22023'; END IF;
    v_qty := coalesce((x->>'quantity')::numeric, pl.quantity); v_amt := coalesce((x->>'amount')::numeric, round(v_qty*pl.unit_price,2));
    it := NULL; IF pl.item_id IS NOT NULL THEN SELECT * INTO it FROM bmk.items WHERE id=pl.item_id AND tenant_id=t AND company_id=c; END IF;
    v_acct := CASE WHEN it.id IS NOT NULL AND it.tracked THEN coalesce(p_grni_account, it.inventory_account_id) ELSE coalesce(pl.expense_account_id, it.cogs_account_id) END;
    IF v_acct IS NULL THEN RAISE EXCEPTION 'No charge account for line %', pl.line_no USING errcode='22023'; END IF;
    v_lines := v_lines || jsonb_build_object('account_id', v_acct, 'description', coalesce(pl.description,'PO '||po.po_number||' line '||pl.line_no), 'amount', v_amt);
    UPDATE bmk.purchase_order_lines SET invoiced_qty=invoiced_qty+v_qty WHERE id=pl.id;
  END LOOP;
  v_inv := public.bmk_save_ap_invoice(t,c,b, NULL, po.supplier_id, p_invoice_number, p_invoice_date, po.currency, p_tax_account, coalesce(p_tax_amount,0), v_lines);
  PERFORM public.bmk_post_ap_invoice(t,c,b,v_inv);
  UPDATE bmk.purchase_orders SET status='INVOICED' WHERE id=p_po;
  RETURN v_inv;
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_procurement_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'procurement');
  RETURN jsonb_build_object(
    'purchase_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id',po.id,'po_number',po.po_number,'display_code',po.display_code,'supplier_id',po.supplier_id,'order_date',po.order_date,'status',po.status,'subtotal',po.subtotal::text,'tax_amount',po.tax_amount::text,'total',po.total::text, 'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'line_no',l.line_no,'item_id',l.item_id,'description',l.description,'quantity',l.quantity::text,'unit_price',l.unit_price::text,'received_qty',l.received_qty::text,'invoiced_qty',l.invoiced_qty::text) ORDER BY l.line_no) FROM bmk.purchase_order_lines l WHERE l.po_id=po.id),'[]'::jsonb)) ORDER BY po.order_date DESC, po.po_number) FROM bmk.purchase_orders po WHERE po.tenant_id=t AND po.company_id=c), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'code',s.code,'name',s.name) ORDER BY s.code) FROM bmk.suppliers s WHERE s.tenant_id=t AND s.company_id=c AND s.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'tracked',i.tracked) ORDER BY i.sku) FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code) FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;

-- ---- Sales ----
CREATE OR REPLACE FUNCTION public.bmk_deliver_so(t uuid, c uuid, b uuid, p_so uuid, p_delivery_date date, p_cogs_account uuid, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE so bmk.sales_orders%rowtype; v_dl uuid := gen_random_uuid(); x jsonb; sl bmk.sales_order_lines%rowtype; it bmk.items%rowtype; v_mv uuid; v_qty numeric; v_wh uuid; v_count int := 0; v_fully boolean; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'sales');
  SELECT * INTO so FROM bmk.sales_orders WHERE id=p_so AND tenant_id=t AND company_id=c AND status IN ('CONFIRMED','DELIVERED');
  IF so.id IS NULL THEN RAISE EXCEPTION 'SO not found or not confirmed' USING errcode='22023'; END IF;
  INSERT INTO bmk.deliveries(tenant_id,company_id,branch_id,id,so_id,delivery_date,created_by) VALUES (t,c,b,v_dl,p_so,p_delivery_date,auth.uid());
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    SELECT * INTO sl FROM bmk.sales_order_lines WHERE id=(x->>'so_line_id')::uuid AND so_id=p_so;
    IF sl.id IS NULL THEN RAISE EXCEPTION 'SO line not found' USING errcode='22023'; END IF;
    v_qty := coalesce((x->>'quantity')::numeric,0); v_wh := (x->>'warehouse_id')::uuid;
    IF v_qty <= 0 THEN CONTINUE; END IF;
    IF sl.delivered_qty + v_qty > sl.quantity THEN RAISE EXCEPTION 'Delivery exceeds ordered quantity on line %', sl.line_no USING errcode='22023'; END IF;
    v_mv := NULL; it := NULL;
    IF sl.item_id IS NOT NULL THEN SELECT * INTO it FROM bmk.items WHERE id=sl.item_id AND tenant_id=t AND company_id=c; END IF;
    IF it.id IS NOT NULL AND it.tracked AND v_wh IS NOT NULL THEN
      v_mv := public.bmk_create_stock_movement(t,c,b, sl.item_id, v_wh, p_delivery_date, 'ISSUE', v_qty, 0, coalesce(p_cogs_account, it.cogs_account_id), NULL, 'SO '||so.so_number);
      PERFORM public.bmk_post_stock_movement(t,c,b,v_mv);
    END IF;
    INSERT INTO bmk.delivery_lines(tenant_id,company_id,delivery_id,so_line_id,item_id,warehouse_id,quantity,stock_movement_id) VALUES (t,c,v_dl,sl.id,sl.item_id,v_wh,v_qty,v_mv);
    UPDATE bmk.sales_order_lines SET delivered_qty=delivered_qty+v_qty WHERE id=sl.id; v_count := v_count+1;
  END LOOP;
  SELECT bool_and(delivered_qty >= quantity) INTO v_fully FROM bmk.sales_order_lines WHERE so_id=p_so;
  UPDATE bmk.sales_orders SET status='DELIVERED' WHERE id=p_so;
  RETURN jsonb_build_object('delivery_id', v_dl, 'lines_delivered', v_count, 'fully_delivered', coalesce(v_fully,false));
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_invoice_so(t uuid, c uuid, b uuid, p_so uuid, p_invoice_number text, p_invoice_date date, p_tax_account uuid, p_tax_amount numeric, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE so bmk.sales_orders%rowtype; x jsonb; sl bmk.sales_order_lines%rowtype; it bmk.items%rowtype; v_inv uuid; v_lines jsonb := '[]'::jsonb; v_acct uuid; v_amt numeric; v_qty numeric; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'sales');
  SELECT * INTO so FROM bmk.sales_orders WHERE id=p_so AND tenant_id=t AND company_id=c AND status IN ('DELIVERED','CONFIRMED','INVOICED');
  IF so.id IS NULL THEN RAISE EXCEPTION 'SO not found or not invoiceable' USING errcode='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    SELECT * INTO sl FROM bmk.sales_order_lines WHERE id=(x->>'so_line_id')::uuid AND so_id=p_so;
    IF sl.id IS NULL THEN RAISE EXCEPTION 'SO line not found' USING errcode='22023'; END IF;
    v_qty := coalesce((x->>'quantity')::numeric, sl.quantity); v_amt := coalesce((x->>'amount')::numeric, round(v_qty*sl.unit_price,2));
    it := NULL; IF sl.item_id IS NOT NULL THEN SELECT * INTO it FROM bmk.items WHERE id=sl.item_id AND tenant_id=t AND company_id=c; END IF;
    v_acct := coalesce(sl.revenue_account_id, it.revenue_account_id);
    IF v_acct IS NULL THEN RAISE EXCEPTION 'No revenue account for line %', sl.line_no USING errcode='22023'; END IF;
    v_lines := v_lines || jsonb_build_object('account_id', v_acct, 'description', coalesce(sl.description,'SO '||so.so_number||' line '||sl.line_no), 'amount', v_amt);
    UPDATE bmk.sales_order_lines SET invoiced_qty=invoiced_qty+v_qty WHERE id=sl.id;
  END LOOP;
  v_inv := public.bmk_save_ar_invoice(t,c,b, NULL, so.customer_id, p_invoice_number, p_invoice_date, so.currency, p_tax_account, coalesce(p_tax_amount,0), v_lines);
  PERFORM public.bmk_post_ar_invoice(t,c,b,v_inv);
  UPDATE bmk.sales_orders SET status='INVOICED' WHERE id=p_so; RETURN v_inv;
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_sales_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'sales');
  RETURN jsonb_build_object(
    'sales_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id',so.id,'so_number',so.so_number,'display_code',so.display_code,'customer_id',so.customer_id,'order_date',so.order_date,'status',so.status,'subtotal',so.subtotal::text,'tax_amount',so.tax_amount::text,'total',so.total::text, 'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'line_no',l.line_no,'item_id',l.item_id,'description',l.description,'quantity',l.quantity::text,'unit_price',l.unit_price::text,'delivered_qty',l.delivered_qty::text,'invoiced_qty',l.invoiced_qty::text) ORDER BY l.line_no) FROM bmk.sales_order_lines l WHERE l.so_id=so.id),'[]'::jsonb)) ORDER BY so.order_date DESC, so.so_number) FROM bmk.sales_orders so WHERE so.tenant_id=t AND so.company_id=c), '[]'::jsonb),
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',cu.id,'code',cu.code,'name',cu.name) ORDER BY cu.code) FROM bmk.customers cu WHERE cu.tenant_id=t AND cu.company_id=c AND cu.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'tracked',i.tracked) ORDER BY i.sku) FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code) FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;

-- ---- Fixed assets ----
CREATE OR REPLACE FUNCTION public.bmk_run_depreciation(t uuid, c uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); v_pend date; a record; v_dec int; v_amt numeric; v_remaining numeric; v_j uuid; v_line int := 0; v_total numeric := 0; v_count int := 0; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  SELECT ends_on INTO v_pend FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_pend IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c;
  v_j := gen_random_uuid();
  FOR a IN SELECT fa.*, ac.depr_expense_account_id exp_acct, ac.accum_depr_account_id accum_acct FROM bmk.fixed_assets fa JOIN bmk.asset_categories ac ON ac.id=fa.category_id WHERE fa.tenant_id=t AND fa.company_id=c AND fa.status='ACTIVE' AND fa.acquisition_date <= v_pend AND ac.depr_expense_account_id IS NOT NULL AND ac.accum_depr_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.depreciation_runs dr WHERE dr.asset_id=fa.id AND dr.period_id=p_period_id) LOOP
    v_remaining := a.cost - a.salvage_value - a.accumulated_depreciation;
    IF v_remaining <= 0 THEN UPDATE bmk.fixed_assets SET status='FULLY_DEPRECIATED' WHERE id=a.id; CONTINUE; END IF;
    IF a.method='DECLINING' THEN v_amt := round((a.cost - a.accumulated_depreciation) * (1.0/greatest(a.useful_life_months,1)) * 2, v_dec);
    ELSE v_amt := round((a.cost - a.salvage_value) / greatest(a.useful_life_months,1), v_dec); END IF;
    IF v_amt > v_remaining THEN v_amt := v_remaining; END IF;
    IF v_amt <= 0 THEN CONTINUE; END IF;
    IF v_count = 0 THEN INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at) VALUES (t,c,v_j,NULL,p_period_id,v_pend,'Depreciation',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()); END IF;
    v_line := v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,a.exp_acct,v_amt,0,a.cost_center_id,a.profit_center_id,a.segment);
    v_line := v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,a.accum_acct,0,v_amt,a.cost_center_id,a.profit_center_id,a.segment);
    INSERT INTO bmk.depreciation_runs(tenant_id,company_id,asset_id,period_id,run_date,amount,journal_id) VALUES (t,c,a.id,p_period_id,v_pend,v_amt,v_j);
    UPDATE bmk.fixed_assets SET accumulated_depreciation=accumulated_depreciation+v_amt, status=CASE WHEN (a.cost - a.salvage_value - a.accumulated_depreciation - v_amt) <= 0 THEN 'FULLY_DEPRECIATED' ELSE 'ACTIVE' END WHERE id=a.id;
    v_total := v_total+v_amt; v_count := v_count+1;
  END LOOP;
  RETURN jsonb_build_object('assets_depreciated', v_count, 'total_amount', v_total::text, 'journal_id', CASE WHEN v_count>0 THEN v_j ELSE NULL END);
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_dispose_asset(t uuid, c uuid, p_asset_id uuid, p_date date, p_proceeds numeric, p_cash_account uuid, p_gain_loss_account uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); a record; v_nbv numeric; v_gl numeric; v_j uuid := gen_random_uuid(); v_line int := 0; v_end date; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  SELECT fa.*, ac.asset_account_id, ac.accum_depr_account_id INTO a FROM bmk.fixed_assets fa JOIN bmk.asset_categories ac ON ac.id=fa.category_id WHERE fa.id=p_asset_id AND fa.tenant_id=t AND fa.company_id=c AND fa.status<>'DISPOSED';
  IF a.id IS NULL THEN RAISE EXCEPTION 'Asset not found or already disposed' USING errcode='22023'; END IF;
  SELECT ends_on INTO v_end FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_end IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  v_nbv := a.cost - a.accumulated_depreciation; v_gl := coalesce(p_proceeds,0) - v_nbv;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at) VALUES (t,c,v_j,NULL,p_period_id,p_date,'Asset disposal',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now());
  IF a.accumulated_depreciation > 0 THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES (t,c,v_j,v_line,a.accum_depr_account_id,a.accumulated_depreciation,0); END IF;
  IF coalesce(p_proceeds,0) > 0 AND p_cash_account IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES (t,c,v_j,v_line,p_cash_account,p_proceeds,0); END IF;
  v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES (t,c,v_j,v_line,a.asset_account_id,0,a.cost);
  IF v_gl <> 0 AND p_gain_loss_account IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES (t,c,v_j,v_line,p_gain_loss_account, CASE WHEN v_gl<0 THEN -v_gl ELSE 0 END, CASE WHEN v_gl>0 THEN v_gl ELSE 0 END); END IF;
  UPDATE bmk.fixed_assets SET status='DISPOSED', disposed_date=p_date, disposal_proceeds=p_proceeds WHERE id=p_asset_id;
  RETURN jsonb_build_object('net_book_value', v_nbv::text, 'gain_loss', v_gl::text, 'journal_id', v_j);
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_assets_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  RETURN jsonb_build_object(
    'categories', coalesce((SELECT jsonb_agg(jsonb_build_object('id',ac.id,'code',ac.code,'name',ac.name,'method',ac.method,'useful_life_months',ac.useful_life_months,'asset_account_id',ac.asset_account_id,'accum_depr_account_id',ac.accum_depr_account_id,'depr_expense_account_id',ac.depr_expense_account_id) ORDER BY ac.code) FROM bmk.asset_categories ac WHERE ac.tenant_id=t AND ac.company_id=c AND ac.active), '[]'::jsonb),
    'assets', coalesce((SELECT jsonb_agg(jsonb_build_object('id',fa.id,'code',fa.code,'display_code',fa.display_code,'name',fa.name,'category_id',fa.category_id,'acquisition_date',fa.acquisition_date,'cost',fa.cost::text,'accumulated_depreciation',fa.accumulated_depreciation::text,'nbv',(fa.cost-fa.accumulated_depreciation)::text,'status',fa.status) ORDER BY fa.code) FROM bmk.fixed_assets fa WHERE fa.tenant_id=t AND fa.company_id=c), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;
