-- ===== 0040 — Per-module entitlement gates at creation entry points (SaaS-001 completion) =====
-- 0039 made journal_actor require an active subscription (system-wide). This adds per-MODULE entitlement
-- at each module's creation entry (you cannot create module data unless that module is enabled for the
-- company), via bmk.require_module. No-op for tenants without a subscription row (unmanaged). Additive.
-- Covers procurement / sales / fixed assets creation RPCs. Downstream action RPCs operate on records that
-- can only exist if the gated create succeeded. Remaining action/read gating tracked as CLD-SAAS-001b.

CREATE OR REPLACE FUNCTION public.bmk_save_po(t uuid, c uuid, b uuid, p_id uuid, p_supplier uuid, p_po_number text, p_order_date date, p_currency text, p_notes text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ledger.read'); v_id uuid; x jsonb; v_no int := 0; v_sub numeric := 0; v_tax numeric := 0; v_rate numeric; v_amt numeric; v_dec int; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'procurement');
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  IF p_id IS NULL THEN
    INSERT INTO bmk.purchase_orders(tenant_id,company_id,branch_id,po_number,supplier_id,order_date,currency,status,notes,created_by) VALUES (t,c,b,p_po_number,p_supplier,p_order_date,nullif(p_currency,''),'DRAFT',nullif(p_notes,''),auth.uid()) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'po'); IF v_disp IS NOT NULL THEN UPDATE bmk.purchase_orders SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.purchase_orders SET supplier_id=p_supplier,po_number=p_po_number,order_date=p_order_date,currency=nullif(p_currency,''),notes=nullif(p_notes,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'PO not found or not editable (must be DRAFT)' USING errcode='42501'; END IF;
    DELETE FROM bmk.purchase_order_lines WHERE po_id=v_id;
  END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    v_no := v_no+1; v_amt := round(coalesce((x->>'quantity')::numeric,0) * coalesce((x->>'unit_price')::numeric,0), v_dec);
    v_rate := 0; IF nullif(x->>'tax_code_id','') IS NOT NULL THEN SELECT rate_percent INTO v_rate FROM bmk.tax_codes WHERE id=(x->>'tax_code_id')::uuid AND tenant_id=t AND company_id=c; END IF;
    v_sub := v_sub + v_amt; v_tax := v_tax + round(v_amt * coalesce(v_rate,0)/100.0, v_dec);
    INSERT INTO bmk.purchase_order_lines(tenant_id,company_id,po_id,line_no,item_id,description,quantity,unit_price,line_amount,expense_account_id,tax_code_id) VALUES (t,c,v_id,v_no,(x->>'item_id')::uuid,nullif(x->>'description',''),coalesce((x->>'quantity')::numeric,0),coalesce((x->>'unit_price')::numeric,0),v_amt,(x->>'expense_account_id')::uuid,(x->>'tax_code_id')::uuid);
  END LOOP;
  UPDATE bmk.purchase_orders SET subtotal=v_sub, tax_amount=v_tax, total=v_sub+v_tax WHERE id=v_id;
  RETURN v_id;
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_save_so(t uuid, c uuid, b uuid, p_id uuid, p_customer uuid, p_so_number text, p_order_date date, p_currency text, p_notes text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ledger.read'); v_id uuid; x jsonb; v_no int := 0; v_sub numeric := 0; v_tax numeric := 0; v_rate numeric; v_amt numeric; v_dec int; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'sales');
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  IF p_id IS NULL THEN
    INSERT INTO bmk.sales_orders(tenant_id,company_id,branch_id,so_number,customer_id,order_date,currency,status,notes,created_by) VALUES (t,c,b,p_so_number,p_customer,p_order_date,nullif(p_currency,''),'DRAFT',nullif(p_notes,''),auth.uid()) RETURNING id INTO v_id;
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
    INSERT INTO bmk.sales_order_lines(tenant_id,company_id,so_id,line_no,item_id,description,quantity,unit_price,line_amount,revenue_account_id,tax_code_id) VALUES (t,c,v_id,v_no,(x->>'item_id')::uuid,nullif(x->>'description',''),coalesce((x->>'quantity')::numeric,0),coalesce((x->>'unit_price')::numeric,0),v_amt,(x->>'revenue_account_id')::uuid,(x->>'tax_code_id')::uuid);
  END LOOP;
  UPDATE bmk.sales_orders SET subtotal=v_sub, tax_amount=v_tax, total=v_sub+v_tax WHERE id=v_id;
  RETURN v_id;
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_save_asset(t uuid, c uuid, p_id uuid, p_category_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_acq_date date, p_cost numeric, p_salvage numeric, p_useful_life_months int, p_cost_center uuid, p_profit_center uuid, p_segment text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_id uuid; v_cat bmk.asset_categories%rowtype; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  SELECT * INTO v_cat FROM bmk.asset_categories WHERE id=p_category_id AND tenant_id=t AND company_id=c;
  IF v_cat.id IS NULL THEN RAISE EXCEPTION 'Category not found' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.fixed_assets(tenant_id,company_id,category_id,code,name,acquisition_date,cost,salvage_value,useful_life_months,method,cost_center_id,profit_center_id,segment,created_by) VALUES (t,c,p_category_id,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),p_acq_date,p_cost,coalesce(p_salvage, round(p_cost*v_cat.salvage_pct/100.0,2)),coalesce(nullif(p_useful_life_months,0),v_cat.useful_life_months),v_cat.method,p_cost_center,p_profit_center,nullif(p_segment,''),v_actor) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'asset'); IF v_disp IS NOT NULL THEN UPDATE bmk.fixed_assets SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.fixed_assets SET category_id=p_category_id,code=p_code,name=coalesce(nullif(p_name,''),name),acquisition_date=p_acq_date,cost=p_cost,salvage_value=coalesce(p_salvage,salvage_value),useful_life_months=coalesce(nullif(p_useful_life_months,0),useful_life_months),cost_center_id=p_cost_center,profit_center_id=p_profit_center,segment=nullif(p_segment,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='ACTIVE' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Asset not found or not editable' USING errcode='42501'; END IF;
  END IF;
  PERFORM bmk.set_translations(t,'asset',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $fn$;
