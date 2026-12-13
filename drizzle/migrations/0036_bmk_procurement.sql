-- ===== 0036 — Procurement (P2P): purchase orders -> goods receipt -> vendor invoice =====
-- Orchestrates the EXISTING canonical RPCs: bmk_create_stock_movement/bmk_post_stock_movement
-- (goods receipt for tracked items: Dr inventory / Cr GRNI) and bmk_save_ap_invoice/bmk_post_ap_invoice
-- (vendor invoice: Dr GRNI (or expense) / Cr payable + tax). Three-way quantity tracking per PO line.
-- Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.purchase_orders (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid,
  po_number text NOT NULL, display_code text,
  supplier_id uuid NOT NULL, order_date date NOT NULL, currency text,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','RECEIVED','INVOICED','CLOSED','CANCELLED')),
  subtotal numeric NOT NULL DEFAULT 0, tax_amount numeric NOT NULL DEFAULT 0, total numeric NOT NULL DEFAULT 0,
  notes text, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, po_number));
ALTER TABLE bmk.purchase_orders ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.purchase_order_lines (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), po_id uuid NOT NULL, line_no int NOT NULL,
  item_id uuid, description text, quantity numeric NOT NULL, unit_price numeric NOT NULL,
  line_amount numeric NOT NULL DEFAULT 0, expense_account_id uuid, tax_code_id uuid,
  received_qty numeric NOT NULL DEFAULT 0, invoiced_qty numeric NOT NULL DEFAULT 0,
  UNIQUE (po_id, line_no));
ALTER TABLE bmk.purchase_order_lines ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.goods_receipts (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid, po_id uuid NOT NULL,
  receipt_number text, receipt_date date NOT NULL, created_by uuid, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE bmk.goods_receipts ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.goods_receipt_lines (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), receipt_id uuid NOT NULL, po_line_id uuid NOT NULL,
  item_id uuid, warehouse_id uuid, quantity numeric NOT NULL, unit_cost numeric NOT NULL DEFAULT 0, stock_movement_id uuid);
ALTER TABLE bmk.goods_receipt_lines ENABLE ROW LEVEL SECURITY;

-- Save / edit a purchase order (DRAFT only). Lines: [{item_id,description,quantity,unit_price,expense_account_id,tax_code_id}]
CREATE OR REPLACE FUNCTION public.bmk_save_po(t uuid, c uuid, b uuid, p_id uuid, p_supplier uuid, p_po_number text, p_order_date date, p_currency text, p_notes text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ledger.read'); v_id uuid; x jsonb; v_no int := 0; v_sub numeric := 0; v_tax numeric := 0; v_rate numeric; v_amt numeric; v_dec int; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  IF p_id IS NULL THEN
    INSERT INTO bmk.purchase_orders(tenant_id,company_id,branch_id,po_number,supplier_id,order_date,currency,status,notes,created_by)
      VALUES (t,c,b,p_po_number,p_supplier,p_order_date,nullif(p_currency,''),'DRAFT',nullif(p_notes,''),auth.uid()) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'po'); IF v_disp IS NOT NULL THEN UPDATE bmk.purchase_orders SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.purchase_orders SET supplier_id=p_supplier,po_number=p_po_number,order_date=p_order_date,currency=nullif(p_currency,''),notes=nullif(p_notes,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'PO not found or not editable (must be DRAFT)' USING errcode='42501'; END IF;
    DELETE FROM bmk.purchase_order_lines WHERE po_id=v_id;
  END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    v_no := v_no+1;
    v_amt := round(coalesce((x->>'quantity')::numeric,0) * coalesce((x->>'unit_price')::numeric,0), v_dec);
    v_rate := 0; IF nullif(x->>'tax_code_id','') IS NOT NULL THEN SELECT rate_percent INTO v_rate FROM bmk.tax_codes WHERE id=(x->>'tax_code_id')::uuid AND tenant_id=t AND company_id=c; END IF;
    v_sub := v_sub + v_amt; v_tax := v_tax + round(v_amt * coalesce(v_rate,0)/100.0, v_dec);
    INSERT INTO bmk.purchase_order_lines(tenant_id,company_id,po_id,line_no,item_id,description,quantity,unit_price,line_amount,expense_account_id,tax_code_id)
      VALUES (t,c,v_id,v_no,(x->>'item_id')::uuid,nullif(x->>'description',''),coalesce((x->>'quantity')::numeric,0),coalesce((x->>'unit_price')::numeric,0),v_amt,(x->>'expense_account_id')::uuid,(x->>'tax_code_id')::uuid);
  END LOOP;
  UPDATE bmk.purchase_orders SET subtotal=v_sub, tax_amount=v_tax, total=v_sub+v_tax WHERE id=v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_po(uuid,uuid,uuid,uuid,uuid,text,date,text,text,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_po(uuid,uuid,uuid,uuid,uuid,text,date,text,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_approve_po(t uuid, c uuid, b uuid, p_po uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ledger.read'); v_id uuid; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  UPDATE bmk.purchase_orders SET status='APPROVED' WHERE id=p_po AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'PO not found or not in DRAFT' USING errcode='22023'; END IF;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_approve_po(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_approve_po(uuid,uuid,uuid,uuid) TO authenticated;

-- Receive goods against an APPROVED/RECEIVED PO. For tracked items posts a stock RECEIPT (Dr inventory / Cr GRNI).
-- p_lines: [{po_line_id, quantity, warehouse_id}]
CREATE OR REPLACE FUNCTION public.bmk_receive_po(t uuid, c uuid, b uuid, p_po uuid, p_receipt_date date, p_grni_account uuid, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE po bmk.purchase_orders%rowtype; v_gr uuid := gen_random_uuid(); x jsonb; pl bmk.purchase_order_lines%rowtype; it bmk.items%rowtype; v_mv uuid; v_qty numeric; v_wh uuid; v_count int := 0; v_fully boolean; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO po FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND status IN ('APPROVED','RECEIVED');
  IF po.id IS NULL THEN RAISE EXCEPTION 'PO not found or not approved' USING errcode='22023'; END IF;
  INSERT INTO bmk.goods_receipts(tenant_id,company_id,branch_id,id,po_id,receipt_date,created_by) VALUES (t,c,b,v_gr,p_po,p_receipt_date,auth.uid());
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    SELECT * INTO pl FROM bmk.purchase_order_lines WHERE id=(x->>'po_line_id')::uuid AND po_id=p_po;
    IF pl.id IS NULL THEN RAISE EXCEPTION 'PO line not found' USING errcode='22023'; END IF;
    v_qty := coalesce((x->>'quantity')::numeric,0); v_wh := (x->>'warehouse_id')::uuid;
    IF v_qty <= 0 THEN CONTINUE; END IF;
    IF pl.received_qty + v_qty > pl.quantity THEN RAISE EXCEPTION 'Receipt exceeds ordered quantity on line %', pl.line_no USING errcode='22023'; END IF;
    v_mv := NULL;
    IF pl.item_id IS NOT NULL THEN SELECT * INTO it FROM bmk.items WHERE id=pl.item_id AND tenant_id=t AND company_id=c; END IF;
    IF it.id IS NOT NULL AND it.tracked AND v_wh IS NOT NULL THEN
      v_mv := public.bmk_create_stock_movement(t,c,b, pl.item_id, v_wh, p_receipt_date, 'RECEIPT', v_qty, pl.unit_price, p_grni_account, NULL, 'PO '||po.po_number);
      PERFORM public.bmk_post_stock_movement(t,c,b,v_mv);
    END IF;
    INSERT INTO bmk.goods_receipt_lines(tenant_id,company_id,receipt_id,po_line_id,item_id,warehouse_id,quantity,unit_cost,stock_movement_id)
      VALUES (t,c,v_gr,pl.id,pl.item_id,v_wh,v_qty,pl.unit_price,v_mv);
    UPDATE bmk.purchase_order_lines SET received_qty=received_qty+v_qty WHERE id=pl.id;
    v_count := v_count+1;
  END LOOP;
  SELECT bool_and(received_qty >= quantity) INTO v_fully FROM bmk.purchase_order_lines WHERE po_id=p_po;
  UPDATE bmk.purchase_orders SET status='RECEIVED' WHERE id=p_po;
  RETURN jsonb_build_object('goods_receipt_id', v_gr, 'lines_received', v_count, 'fully_received', coalesce(v_fully,false));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_receive_po(uuid,uuid,uuid,uuid,date,uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_receive_po(uuid,uuid,uuid,uuid,date,uuid,jsonb) TO authenticated;

-- Invoice a PO: builds + posts an AP invoice via the canonical RPC. p_lines: [{po_line_id, quantity, amount}].
-- Charges GRNI for tracked items (clearing the receipt), else the line expense account. Bumps invoiced_qty.
CREATE OR REPLACE FUNCTION public.bmk_invoice_po(t uuid, c uuid, b uuid, p_po uuid, p_invoice_number text, p_invoice_date date, p_tax_account uuid, p_tax_amount numeric, p_grni_account uuid, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE po bmk.purchase_orders%rowtype; x jsonb; pl bmk.purchase_order_lines%rowtype; it bmk.items%rowtype; v_inv uuid; v_lines jsonb := '[]'::jsonb; v_acct uuid; v_amt numeric; v_qty numeric; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO po FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND status IN ('RECEIVED','APPROVED','INVOICED');
  IF po.id IS NULL THEN RAISE EXCEPTION 'PO not found or not invoiceable' USING errcode='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    SELECT * INTO pl FROM bmk.purchase_order_lines WHERE id=(x->>'po_line_id')::uuid AND po_id=p_po;
    IF pl.id IS NULL THEN RAISE EXCEPTION 'PO line not found' USING errcode='22023'; END IF;
    v_qty := coalesce((x->>'quantity')::numeric, pl.quantity);
    v_amt := coalesce((x->>'amount')::numeric, round(v_qty*pl.unit_price,2));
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
REVOKE EXECUTE ON FUNCTION public.bmk_invoice_po(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_invoice_po(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_procurement_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'purchase_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id',po.id,'po_number',po.po_number,'display_code',po.display_code,'supplier_id',po.supplier_id,'order_date',po.order_date,'status',po.status,'subtotal',po.subtotal::text,'tax_amount',po.tax_amount::text,'total',po.total::text,
        'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'line_no',l.line_no,'item_id',l.item_id,'description',l.description,'quantity',l.quantity::text,'unit_price',l.unit_price::text,'received_qty',l.received_qty::text,'invoiced_qty',l.invoiced_qty::text) ORDER BY l.line_no) FROM bmk.purchase_order_lines l WHERE l.po_id=po.id),'[]'::jsonb)) ORDER BY po.order_date DESC, po.po_number) FROM bmk.purchase_orders po WHERE po.tenant_id=t AND po.company_id=c), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'code',s.code,'name',s.name) ORDER BY s.code) FROM bmk.suppliers s WHERE s.tenant_id=t AND s.company_id=c AND s.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'tracked',i.tracked) ORDER BY i.sku) FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code) FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_procurement_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_procurement_workspace(uuid,uuid,uuid) TO authenticated;
