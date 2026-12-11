-- ===== 0037 — Sales (O2C): sales orders -> delivery -> customer invoice =====
-- Mirrors procurement. Orchestrates existing canonical RPCs: bmk_create_stock_movement/
-- bmk_post_stock_movement (delivery of tracked items: stock ISSUE at moving average = Dr COGS / Cr inventory)
-- and bmk_save_ar_invoice/bmk_post_ar_invoice (customer invoice: Dr receivable / Cr revenue + tax).
-- Three-way quantity tracking (ordered/delivered/invoiced). Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.sales_orders (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid,
  so_number text NOT NULL, display_code text,
  customer_id uuid NOT NULL, order_date date NOT NULL, currency text,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','CONFIRMED','DELIVERED','INVOICED','CLOSED','CANCELLED')),
  subtotal numeric NOT NULL DEFAULT 0, tax_amount numeric NOT NULL DEFAULT 0, total numeric NOT NULL DEFAULT 0,
  notes text, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, so_number));
ALTER TABLE bmk.sales_orders ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.sales_order_lines (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), so_id uuid NOT NULL, line_no int NOT NULL,
  item_id uuid, description text, quantity numeric NOT NULL, unit_price numeric NOT NULL,
  line_amount numeric NOT NULL DEFAULT 0, revenue_account_id uuid, tax_code_id uuid,
  delivered_qty numeric NOT NULL DEFAULT 0, invoiced_qty numeric NOT NULL DEFAULT 0,
  UNIQUE (so_id, line_no));
ALTER TABLE bmk.sales_order_lines ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.deliveries (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid, so_id uuid NOT NULL,
  delivery_number text, delivery_date date NOT NULL, created_by uuid, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE bmk.deliveries ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.delivery_lines (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), delivery_id uuid NOT NULL, so_line_id uuid NOT NULL,
  item_id uuid, warehouse_id uuid, quantity numeric NOT NULL, stock_movement_id uuid);
ALTER TABLE bmk.delivery_lines ENABLE ROW LEVEL SECURITY;

-- Save / edit a sales order (DRAFT only). Lines: [{item_id,description,quantity,unit_price,revenue_account_id,tax_code_id}]
CREATE OR REPLACE FUNCTION public.bmk_save_so(t uuid, c uuid, b uuid, p_id uuid, p_customer uuid, p_so_number text, p_order_date date, p_currency text, p_notes text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ledger.read'); v_id uuid; x jsonb; v_no int := 0; v_sub numeric := 0; v_tax numeric := 0; v_rate numeric; v_amt numeric; v_dec int; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  IF p_id IS NULL THEN
    INSERT INTO bmk.sales_orders(tenant_id,company_id,branch_id,so_number,customer_id,order_date,currency,status,notes,created_by)
      VALUES (t,c,b,p_so_number,p_customer,p_order_date,nullif(p_currency,''),'DRAFT',nullif(p_notes,''),auth.uid()) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'so'); IF v_disp IS NOT NULL THEN UPDATE bmk.sales_orders SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.sales_orders SET customer_id=p_customer,so_number=p_so_number,order_date=p_order_date,currency=nullif(p_currency,''),notes=nullif(p_notes,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'SO not found or not editable (must be DRAFT)' USING errcode='42501'; END IF;
    DELETE FROM bmk.sales_order_lines WHERE so_id=v_id;
  END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    v_no := v_no+1; v_amt := round(coalesce((x->>'quantity')::numeric,0) * coalesce((x->>'unit_price')::numeric,0), v_dec);
    v_rate := 0; IF nullif(x->>'tax_code_id','') IS NOT NULL THEN SELECT rate_percent INTO v_rate FROM bmk.tax_codes WHERE id=(x->>'tax_code_id')::uuid AND tenant_id=t AND company_id=c; END IF;
    v_sub := v_sub + v_amt; v_tax := v_tax + round(v_amt * coalesce(v_rate,0)/100.0, v_dec);
    INSERT INTO bmk.sales_order_lines(tenant_id,company_id,so_id,line_no,item_id,description,quantity,unit_price,line_amount,revenue_account_id,tax_code_id)
      VALUES (t,c,v_id,v_no,(x->>'item_id')::uuid,nullif(x->>'description',''),coalesce((x->>'quantity')::numeric,0),coalesce((x->>'unit_price')::numeric,0),v_amt,(x->>'revenue_account_id')::uuid,(x->>'tax_code_id')::uuid);
  END LOOP;
  UPDATE bmk.sales_orders SET subtotal=v_sub, tax_amount=v_tax, total=v_sub+v_tax WHERE id=v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_so(uuid,uuid,uuid,uuid,uuid,text,date,text,text,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_so(uuid,uuid,uuid,uuid,uuid,text,date,text,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_confirm_so(t uuid, c uuid, b uuid, p_so uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ledger.read'); v_id uuid; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  UPDATE bmk.sales_orders SET status='CONFIRMED' WHERE id=p_so AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'SO not found or not in DRAFT' USING errcode='22023'; END IF;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_confirm_so(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_confirm_so(uuid,uuid,uuid,uuid) TO authenticated;

-- Deliver against a CONFIRMED/DELIVERED SO. Tracked items post a stock ISSUE (Dr COGS / Cr inventory at moving avg).
-- p_lines: [{so_line_id, quantity, warehouse_id}]
CREATE OR REPLACE FUNCTION public.bmk_deliver_so(t uuid, c uuid, b uuid, p_so uuid, p_delivery_date date, p_cogs_account uuid, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE so bmk.sales_orders%rowtype; v_dl uuid := gen_random_uuid(); x jsonb; sl bmk.sales_order_lines%rowtype; it bmk.items%rowtype; v_mv uuid; v_qty numeric; v_wh uuid; v_count int := 0; v_fully boolean; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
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
    UPDATE bmk.sales_order_lines SET delivered_qty=delivered_qty+v_qty WHERE id=sl.id;
    v_count := v_count+1;
  END LOOP;
  SELECT bool_and(delivered_qty >= quantity) INTO v_fully FROM bmk.sales_order_lines WHERE so_id=p_so;
  UPDATE bmk.sales_orders SET status='DELIVERED' WHERE id=p_so;
  RETURN jsonb_build_object('delivery_id', v_dl, 'lines_delivered', v_count, 'fully_delivered', coalesce(v_fully,false));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_deliver_so(uuid,uuid,uuid,uuid,date,uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_deliver_so(uuid,uuid,uuid,uuid,date,uuid,jsonb) TO authenticated;

-- Invoice a SO: builds + posts an AR invoice via the canonical RPC (Dr receivable / Cr revenue + tax).
-- p_lines: [{so_line_id, quantity, amount}]. Charges each line's revenue account.
CREATE OR REPLACE FUNCTION public.bmk_invoice_so(t uuid, c uuid, b uuid, p_so uuid, p_invoice_number text, p_invoice_date date, p_tax_account uuid, p_tax_amount numeric, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE so bmk.sales_orders%rowtype; x jsonb; sl bmk.sales_order_lines%rowtype; it bmk.items%rowtype; v_inv uuid; v_lines jsonb := '[]'::jsonb; v_acct uuid; v_amt numeric; v_qty numeric; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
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
  UPDATE bmk.sales_orders SET status='INVOICED' WHERE id=p_so;
  RETURN v_inv;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_invoice_so(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_invoice_so(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_sales_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'sales_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id',so.id,'so_number',so.so_number,'display_code',so.display_code,'customer_id',so.customer_id,'order_date',so.order_date,'status',so.status,'subtotal',so.subtotal::text,'tax_amount',so.tax_amount::text,'total',so.total::text,
        'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'line_no',l.line_no,'item_id',l.item_id,'description',l.description,'quantity',l.quantity::text,'unit_price',l.unit_price::text,'delivered_qty',l.delivered_qty::text,'invoiced_qty',l.invoiced_qty::text) ORDER BY l.line_no) FROM bmk.sales_order_lines l WHERE l.so_id=so.id),'[]'::jsonb)) ORDER BY so.order_date DESC, so.so_number) FROM bmk.sales_orders so WHERE so.tenant_id=t AND so.company_id=c), '[]'::jsonb),
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',cu.id,'code',cu.code,'name',cu.name) ORDER BY cu.code) FROM bmk.customers cu WHERE cu.tenant_id=t AND cu.company_id=c AND cu.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'tracked',i.tracked) ORDER BY i.sku) FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code) FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_sales_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_sales_workspace(uuid,uuid,uuid) TO authenticated;
