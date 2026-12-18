-- 0076 — Lovable Security branch/module scope closure (code only until owner-approved
-- managed application + live verification + Advanced checks re-run).
-- A branch-scoped actor may act only on records of that branch (or company-wide
-- records with branch_id IS NULL); supplying another branch in b no longer
-- authorises acting on that branch's record, and company-admin bypass in
-- bmk_approve_po is likewise bound to the record branch. AP/AR invoice lists
-- are branch-filtered. Chart workspace requires the gl module.
-- Definitions are the latest prior definitions with only scope predicates added.
CREATE OR REPLACE FUNCTION public.bmk_approve_stock_transfer(t uuid,c uuid,b uuid,p_transfer_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'journal.check'); v_transfer bmk.stock_transfers%rowtype;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  SELECT * INTO v_transfer FROM bmk.stock_transfers x
    WHERE x.id=p_transfer_id AND x.tenant_id=t AND x.company_id=c AND (x.branch_id IS NULL OR x.branch_id=b) FOR UPDATE;
  IF v_transfer.id IS NULL THEN RAISE EXCEPTION 'Transfer not found in this company' USING errcode='42501'; END IF;
  IF v_transfer.status<>'DRAFT' THEN RAISE EXCEPTION 'Only draft transfers can be approved' USING errcode='22023'; END IF;
  IF v_transfer.created_by=v_actor THEN RAISE EXCEPTION 'Transfer maker cannot approve it' USING errcode='42501'; END IF;
  UPDATE bmk.stock_transfers SET status='APPROVED',approved_by=v_actor WHERE id=v_transfer.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,b,v_actor,'inventory.transfer.approve','stock_transfer',v_transfer.id,gen_random_uuid(),now());
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_receive_po(t uuid, c uuid, b uuid, p_po uuid, p_receipt_date date, p_grni_account uuid, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE po bmk.purchase_orders%rowtype; v_gr uuid := gen_random_uuid(); x jsonb; pl bmk.purchase_order_lines%rowtype; it bmk.items%rowtype; v_mv uuid; v_qty numeric; v_wh uuid; v_count int := 0; v_fully boolean; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'procurement');
  SELECT * INTO po FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b) AND status IN ('APPROVED','RECEIVED') FOR UPDATE;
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
  SELECT * INTO po FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b) AND status IN ('RECEIVED','APPROVED','INVOICED') FOR UPDATE;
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

CREATE OR REPLACE FUNCTION public.bmk_deliver_so(t uuid, c uuid, b uuid, p_so uuid, p_delivery_date date, p_cogs_account uuid, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE so bmk.sales_orders%rowtype; v_dl uuid := gen_random_uuid(); x jsonb; sl bmk.sales_order_lines%rowtype; it bmk.items%rowtype; v_mv uuid; v_qty numeric; v_wh uuid; v_count int := 0; v_fully boolean; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'sales');
  SELECT * INTO so FROM bmk.sales_orders WHERE id=p_so AND tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b) AND status IN ('CONFIRMED','DELIVERED') FOR UPDATE;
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
  SELECT * INTO so FROM bmk.sales_orders WHERE id=p_so AND tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b) AND status IN ('DELIVERED','CONFIRMED','INVOICED') FOR UPDATE;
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

CREATE OR REPLACE FUNCTION public.bmk_approve_po(t uuid, c uuid, b uuid, p_po uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ap.manage'); v_id uuid; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'procurement');
  UPDATE bmk.purchase_orders SET status='APPROVED' WHERE id=p_po AND tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b) AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'PO not found or not in DRAFT' USING errcode='22023'; END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_ap_workspace(t uuid, c uuid, b uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'ap.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'ap.manage');
        v_poster uuid := bmk.journal_actor(t, c, b, 'ap.post');
BEGIN
  PERFORM bmk.require_module(t,c,'ap');
  IF coalesce(v_reader, v_manager, v_poster) IS NULL THEN RAISE EXCEPTION 'AP access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL, 'can_post', v_poster IS NOT NULL,
    'invoices', coalesce((SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object('lines',(
        SELECT coalesce(jsonb_agg(jsonb_build_object('line_no',l.line_no,'account_id',l.account_id,'description',l.description,'amount',l.amount::text) ORDER BY l.line_no),'[]'::jsonb)
        FROM bmk.ap_invoice_lines l WHERE l.tenant_id=t AND l.company_id=c AND l.invoice_id=i.id))
      ORDER BY i.invoice_date DESC, i.invoice_number DESC)
      FROM (SELECT id, branch_id, invoice_number, invoice_date, supplier_id, currency, status, subtotal::text, tax_amount::text, total::text, tax_account_id, journal_id
            FROM bmk.ap_invoices WHERE tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b)) i), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'payable_account_id',x.payable_account_id) ORDER BY x.code)
      FROM bmk.suppliers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_ar_workspace(t uuid, c uuid, b uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'ar.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'ar.manage');
        v_poster uuid := bmk.journal_actor(t, c, b, 'ar.post');
BEGIN
  PERFORM bmk.require_module(t,c,'ar');
  IF coalesce(v_reader, v_manager, v_poster) IS NULL THEN RAISE EXCEPTION 'AR access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL, 'can_post', v_poster IS NOT NULL,
    'invoices', coalesce((SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object('lines',(
        SELECT coalesce(jsonb_agg(jsonb_build_object('line_no',l.line_no,'account_id',l.account_id,'description',l.description,'amount',l.amount::text) ORDER BY l.line_no),'[]'::jsonb)
        FROM bmk.ar_invoice_lines l WHERE l.tenant_id=t AND l.company_id=c AND l.invoice_id=i.id))
      ORDER BY i.invoice_date DESC, i.invoice_number DESC)
      FROM (SELECT id, branch_id, invoice_number, invoice_date, customer_id, currency, status, subtotal::text, tax_amount::text, total::text, tax_account_id, journal_id
            FROM bmk.ar_invoices WHERE tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b)) i), '[]'::jsonb),
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'receivable_account_id',x.receivable_account_id) ORDER BY x.code)
      FROM bmk.customers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_chart_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'accounts', coalesce((
      WITH RECURSIVE tree AS (
        SELECT a.id, a.parent_id, a.code, a.name, a.active, a.is_postable, a.account_category, a.normal_side, 1 AS depth
        FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.parent_id IS NULL
        UNION ALL
        SELECT a.id, a.parent_id, a.code, a.name, a.active, a.is_postable, a.account_category, a.normal_side, tr.depth+1
        FROM bmk.chart_of_accounts a JOIN tree tr ON a.parent_id = tr.id
        WHERE a.tenant_id=t AND a.company_id=c
      )
      SELECT jsonb_agg(jsonb_build_object('id',id,'parent_id',parent_id,'code',code,'name',name,'active',active,
        'depth',depth,'category',account_category,'normal_side',normal_side,
        'has_children',EXISTS(SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=tree.id),
        'postable', is_postable AND NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=tree.id)
      ) ORDER BY code) FROM tree), '[]'::jsonb)
  );
END $fn$;

REVOKE ALL ON FUNCTION public.bmk_approve_stock_transfer(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_approve_stock_transfer(uuid,uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_receive_po(uuid,uuid,uuid,uuid,date,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_receive_po(uuid,uuid,uuid,uuid,date,uuid,jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_invoice_po(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_invoice_po(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_deliver_so(uuid,uuid,uuid,uuid,date,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_deliver_so(uuid,uuid,uuid,uuid,date,uuid,jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_invoice_so(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_invoice_so(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_approve_po(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_approve_po(uuid,uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_ap_workspace(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_ap_workspace(uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_ar_workspace(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_ar_workspace(uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_chart_workspace(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_chart_workspace(uuid,uuid) TO authenticated;
