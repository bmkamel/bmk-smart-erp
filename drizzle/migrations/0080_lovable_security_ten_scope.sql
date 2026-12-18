-- 0080 — Lovable Security ten-finding closure (code only).
-- Translations/role helpers are internal only; invites revalidate inviter
-- authority at claim; 0041 actions bind to the actor's assigned branch, not
-- a caller-supplied branch; read-only ledger users cannot mutate recurring
-- rules, account classification or asset categories; legacy finance tables
-- have no direct client read; disabled GL chart is hidden in every workspace.
-- No live application is performed by merging this file.

-- 1/7: internal helpers are not client RPCs. SECURITY DEFINER callers run as
-- the function owner, so authorised workflows keep working.
REVOKE ALL ON FUNCTION bmk.set_translations(uuid,text,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bmk.tr(text,uuid,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bmk.tr_map(text,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role(uuid,public.app_role) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bmk.has_role(uuid,uuid,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bmk.can_admin_company(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bmk.group_admin_can_company(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bmk.is_group_admin(uuid,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bmk.is_platform_admin(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION bmk.company_module_enabled(uuid,uuid,text) FROM PUBLIC, anon, authenticated;

-- Actor branch authority derives from the assignment itself. A company-wide
-- assignment may act on any branch; a branch assignment only on its branch
-- (company-wide records remain actionable only by company-wide assignments).
CREATE OR REPLACE FUNCTION bmk.actor_can_branch(t uuid,c uuid,p_permission text,p_record_branch uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT m.user_id FROM bmk.user_identities i
  JOIN bmk.tenant_memberships m ON m.user_id=i.user_id AND m.active AND m.tenant_id=t
  WHERE i.auth_user_id=auth.uid() AND bmk.subscription_active(t)
    AND EXISTS (SELECT 1 FROM bmk.role_assignments a
      JOIN bmk.role_permissions rp ON rp.role_code=a.role_code AND rp.permission_code=p_permission
      JOIN bmk.companies co ON co.id=c AND co.tenant_id=t
      WHERE a.tenant_id=t AND a.user_id=m.user_id AND a.company_id=c
        AND (a.group_id IS NULL OR a.group_id=co.group_id)
        AND (a.branch_id IS NULL OR a.branch_id=p_record_branch)
        AND (p_record_branch IS NOT NULL OR a.branch_id IS NULL))
  LIMIT 1
$fn$;
REVOKE ALL ON FUNCTION bmk.actor_can_branch(uuid,uuid,text,uuid) FROM PUBLIC, anon, authenticated;

-- 2: claim revalidates that the inviter still holds authority for that scope.
CREATE OR REPLACE FUNCTION public.bmk_claim_invite()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_email text; v_user uuid; inv record; n int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id=v_uid AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN 0; END IF;
  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id=v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id,display_name) VALUES (gen_random_uuid(), split_part(v_email,'@',1)) RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES (v_uid,v_user);
  END IF;
  FOR inv IN
    SELECT ai.* FROM bmk.admin_invites ai
    WHERE lower(ai.email)=lower(v_email) AND NOT ai.claimed AND ai.revoked_at IS NULL
      AND ai.expires_at > now() AND ai.created_by IS NOT NULL AND ai.created_by <> v_uid
      AND (bmk.is_platform_admin(ai.created_by)
        OR (ai.role_code='group_admin' AND EXISTS (SELECT 1 FROM bmk.role_assignments ra
              JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
              JOIN bmk.tenant_memberships m ON m.tenant_id=ra.tenant_id AND m.user_id=ra.user_id AND m.active
              WHERE ui.auth_user_id=ai.created_by AND ra.tenant_id=ai.tenant_id AND ra.role_code='group_admin'
                AND ra.group_id IS NULL AND ra.company_id IS NULL AND ra.branch_id IS NULL))
        OR (ai.role_code<>'group_admin' AND ai.company_id IS NOT NULL AND (
              bmk.group_admin_can_company(ai.created_by,ai.tenant_id,ai.company_id)
              OR (ai.role_code<>'company_admin' AND bmk.can_admin_company(ai.created_by,ai.tenant_id,ai.company_id)))))
      AND ai.role_code IN ('company_admin','group_admin','ledger_reader','journal_maker','journal_checker','journal_poster')
      AND ((ai.role_code='group_admin' AND ai.company_id IS NULL AND ai.branch_id IS NULL)
        OR (ai.role_code<>'group_admin' AND ai.company_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM bmk.companies co WHERE co.id=ai.company_id AND co.tenant_id=ai.tenant_id
            AND (ai.group_id IS NULL OR ai.group_id=co.group_id))))
    FOR UPDATE OF ai
  LOOP
    INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (inv.tenant_id,v_user,true)
      ON CONFLICT (tenant_id,user_id) DO UPDATE SET active=true;
    IF NOT EXISTS (
      SELECT 1 FROM bmk.role_assignments
      WHERE tenant_id=inv.tenant_id AND user_id=v_user AND role_code=inv.role_code
        AND group_id IS NOT DISTINCT FROM inv.group_id
        AND company_id IS NOT DISTINCT FROM inv.company_id
        AND branch_id IS NOT DISTINCT FROM inv.branch_id) THEN
      INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
      VALUES (gen_random_uuid(),inv.tenant_id,v_user,inv.role_code,inv.group_id,inv.company_id,inv.branch_id);
    END IF;
    UPDATE bmk.admin_invites SET claimed=true WHERE id=inv.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_receive_po(t uuid, c uuid, b uuid, p_po uuid, p_receipt_date date, p_grni_account uuid, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE po bmk.purchase_orders%rowtype; v_gr uuid := gen_random_uuid(); x jsonb; pl bmk.purchase_order_lines%rowtype; it bmk.items%rowtype; v_mv uuid; v_qty numeric; v_wh uuid; v_count int := 0; v_fully boolean; BEGIN
  
  PERFORM bmk.require_module(t,c,'procurement');
  SELECT * INTO po FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND status IN ('APPROVED','RECEIVED') FOR UPDATE;
  IF po.id IS NULL THEN RAISE EXCEPTION 'PO not found or not approved' USING errcode='22023'; END IF;
  IF bmk.actor_can_branch(t,c,'journal.post',po.branch_id) IS NULL THEN RAISE EXCEPTION 'Access denied for this branch' USING errcode='42501'; END IF;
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
  
  PERFORM bmk.require_module(t,c,'procurement');
  SELECT * INTO po FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND status IN ('RECEIVED','APPROVED','INVOICED') FOR UPDATE;
  IF po.id IS NULL THEN RAISE EXCEPTION 'PO not found or not invoiceable' USING errcode='22023'; END IF;
  IF bmk.actor_can_branch(t,c,'journal.post',po.branch_id) IS NULL THEN RAISE EXCEPTION 'Access denied for this branch' USING errcode='42501'; END IF;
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
  
  PERFORM bmk.require_module(t,c,'sales');
  SELECT * INTO so FROM bmk.sales_orders WHERE id=p_so AND tenant_id=t AND company_id=c AND status IN ('CONFIRMED','DELIVERED') FOR UPDATE;
  IF so.id IS NULL THEN RAISE EXCEPTION 'SO not found or not confirmed' USING errcode='22023'; END IF;
  IF bmk.actor_can_branch(t,c,'journal.post',so.branch_id) IS NULL THEN RAISE EXCEPTION 'Access denied for this branch' USING errcode='42501'; END IF;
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
  
  PERFORM bmk.require_module(t,c,'sales');
  SELECT * INTO so FROM bmk.sales_orders WHERE id=p_so AND tenant_id=t AND company_id=c AND status IN ('DELIVERED','CONFIRMED','INVOICED') FOR UPDATE;
  IF so.id IS NULL THEN RAISE EXCEPTION 'SO not found or not invoiceable' USING errcode='22023'; END IF;
  IF bmk.actor_can_branch(t,c,'journal.post',so.branch_id) IS NULL THEN RAISE EXCEPTION 'Access denied for this branch' USING errcode='42501'; END IF;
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
DECLARE v_branch uuid; v_id uuid; BEGIN
  PERFORM bmk.require_module(t,c,'procurement');
  SELECT branch_id INTO v_branch FROM bmk.purchase_orders WHERE id=p_po AND tenant_id=t AND company_id=c AND status='DRAFT' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PO not found or not in DRAFT' USING errcode='22023'; END IF;
  IF bmk.actor_can_branch(t,c,'ap.manage',v_branch) IS NULL
     AND NOT (v_branch IS NULL AND bmk.can_admin_company(auth.uid(),t,c))
     AND NOT (v_branch IS NOT NULL AND bmk.can_admin_company(auth.uid(),t,c) AND bmk.actor_can_branch(t,c,'ap.manage',v_branch) IS NOT NULL)
    THEN RAISE EXCEPTION 'Access denied for this branch' USING errcode='42501'; END IF;
  UPDATE bmk.purchase_orders SET status='APPROVED' WHERE id=p_po RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'PO not found or not in DRAFT' USING errcode='22023'; END IF;
END $function$;

-- 4: recurring rules need a write permission, never ledger.read.
CREATE OR REPLACE FUNCTION public.bmk_save_recurring(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_desc text, p_frequency text, p_next_run date, p_template jsonb, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_d numeric; v_c numeric; BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF NOT bmk.can_admin_company(auth.uid(),t,c) AND bmk.journal_actor(t,c,NULL,'journal.make') IS NULL AND bmk.journal_actor(t,c,NULL,'masterdata.manage') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p_template,'[]'::jsonb)) x WHERE (x->>'account_id') IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.id=(x->>'account_id')::uuid AND a.tenant_id=t AND a.company_id=c AND a.active)) THEN RAISE EXCEPTION 'Template account outside company' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'debit')::numeric),0), coalesce(sum((x->>'credit')::numeric),0) INTO v_d, v_c FROM jsonb_array_elements(coalesce(p_template,'[]'::jsonb)) x;
  IF round(v_d,6) <> round(v_c,6) THEN RAISE EXCEPTION 'Template not balanced (debit % <> credit %)', v_d, v_c USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.recurring_journals(tenant_id,company_id,code,name,description,frequency,next_run,template,active,created_by)
      VALUES (t,c,p_code,p_name,nullif(p_desc,''),coalesce(nullif(p_frequency,''),'MONTHLY'),p_next_run,coalesce(p_template,'[]'::jsonb),coalesce(p_active,true),auth.uid()) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.recurring_journals SET code=p_code,name=p_name,description=nullif(p_desc,''),frequency=coalesce(nullif(p_frequency,''),frequency),next_run=p_next_run,template=coalesce(p_template,template),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Recurring journal not found' USING errcode='42501'; END IF;
  END IF; RETURN v_id;
END $fn$;

-- 5: account classification needs a write permission.
CREATE OR REPLACE FUNCTION public.bmk_set_account_cashflow(t uuid, c uuid, p_account uuid, p_cash_equivalent boolean, p_section text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF NOT bmk.can_admin_company(auth.uid(),t,c) AND bmk.journal_actor(t,c,NULL,'masterdata.manage') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_section IS NOT NULL AND p_section NOT IN ('OPERATING','INVESTING','FINANCING') THEN RAISE EXCEPTION 'Invalid cash flow section' USING errcode='22023'; END IF;
  UPDATE bmk.chart_of_accounts SET cash_equivalent=coalesce(p_cash_equivalent,cash_equivalent), cash_flow_section=p_section WHERE id=p_account AND tenant_id=t AND company_id=c;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account not found' USING errcode='42501'; END IF;
END $fn$;

-- 6: asset categories need a write permission.
CREATE OR REPLACE FUNCTION public.bmk_save_asset_category(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_asset_acct uuid, p_accum_acct uuid, p_expense_acct uuid, p_method text, p_useful_life_months int, p_salvage_pct numeric, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid; BEGIN
  PERFORM bmk.require_module(t,c,'fixed_assets');
  IF NOT (bmk.can_admin_company(v_uid,t,c) OR bmk.journal_actor(t,c,NULL,'masterdata.manage') IS NOT NULL) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY[p_asset_acct,p_accum_acct,p_expense_acct]) aid WHERE aid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.id=aid AND a.tenant_id=t AND a.company_id=c AND a.active)) THEN RAISE EXCEPTION 'Category account outside company' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.asset_categories(tenant_id,company_id,code,name,asset_account_id,accum_depr_account_id,depr_expense_account_id,method,useful_life_months,salvage_pct,active) VALUES (t,c,p_code,p_name,p_asset_acct,p_accum_acct,p_expense_acct,coalesce(nullif(p_method,''),'STRAIGHT_LINE'),coalesce(nullif(p_useful_life_months,0),60),coalesce(p_salvage_pct,0),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.asset_categories SET code=p_code,name=p_name,asset_account_id=p_asset_acct,accum_depr_account_id=p_accum_acct,depr_expense_account_id=p_expense_acct,method=coalesce(nullif(p_method,''),method),useful_life_months=coalesce(nullif(p_useful_life_months,0),useful_life_months),salvage_pct=coalesce(p_salvage_pct,salvage_pct),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Category not found' USING errcode='42501'; END IF;
  END IF; RETURN v_id;
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_partners_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'partners.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'partners.manage');
BEGIN
  IF coalesce(v_reader, v_manager) IS NULL THEN RAISE EXCEPTION 'Partners access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL,
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,
        'tax_registration',x.tax_registration,'payment_term_id',x.payment_term_id,'currency',x.currency,
        'receivable_account_id',x.receivable_account_id,'active',x.active) ORDER BY x.code)
      FROM bmk.customers x WHERE x.tenant_id=t AND x.company_id=c), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,
        'tax_registration',x.tax_registration,'payment_term_id',x.payment_term_id,'currency',x.currency,
        'payable_account_id',x.payable_account_id,'active',x.active) ORDER BY x.code)
      FROM bmk.suppliers x WHERE x.tenant_id=t AND x.company_id=c), '[]'::jsonb),
    'payment_terms', coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'code',p.code,'name',p.name) ORDER BY p.code)
      FROM bmk.payment_terms p WHERE p.tenant_id=t AND p.company_id=c AND p.active), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb) ELSE '[]'::jsonb END,
    'currencies', coalesce((SELECT jsonb_agg(jsonb_build_object('code',k.code) ORDER BY k.code) FROM bmk.currencies k), '[]'::jsonb)
  );
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_treasury_workspace(t uuid, c uuid, b uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'treasury.read');
        v_manage uuid := bmk.journal_actor(t,c,b,'treasury.manage');
        v_post uuid := bmk.journal_actor(t,c,b,'treasury.post');
BEGIN
  PERFORM bmk.require_module(t,c,'treasury');
  IF coalesce(v_read,v_manage,v_post) IS NULL THEN RAISE EXCEPTION 'Treasury access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manage IS NOT NULL, 'can_post', v_post IS NOT NULL,
    'cash_accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'gl_account_id',x.gl_account_id,'currency',x.currency) ORDER BY x.code)
      FROM bmk.cash_accounts x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb) ELSE '[]'::jsonb END,
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name) ORDER BY x.code)
      FROM bmk.customers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name) ORDER BY x.code)
      FROM bmk.suppliers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'open_ar', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.invoice_number,'customer_id',i.customer_id,'outstanding',(i.total-i.paid_amount)::text) ORDER BY i.invoice_date)
      FROM bmk.ar_invoices i WHERE i.tenant_id=t AND i.company_id=c AND (i.branch_id IS NULL OR i.branch_id=b) AND i.status='POSTED' AND i.total-i.paid_amount > 0), '[]'::jsonb),
    'open_ap', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.invoice_number,'supplier_id',i.supplier_id,'outstanding',(i.total-i.paid_amount)::text) ORDER BY i.invoice_date)
      FROM bmk.ap_invoices i WHERE i.tenant_id=t AND i.company_id=c AND (i.branch_id IS NULL OR i.branch_id=b) AND i.status='POSTED' AND i.total-i.paid_amount > 0), '[]'::jsonb),
    'receipts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'number',r.receipt_number,'date',r.receipt_date,'customer_id',r.customer_id,'amount',r.amount::text,'status',r.status,'journal_id',r.journal_id) ORDER BY r.receipt_date DESC)
      FROM bmk.ar_receipts r WHERE r.tenant_id=t AND r.company_id=c AND (r.branch_id IS NULL OR r.branch_id=b)), '[]'::jsonb),
    'payments', coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'number',p.payment_number,'date',p.payment_date,'supplier_id',p.supplier_id,'amount',p.amount::text,'status',p.status,'journal_id',p.journal_id) ORDER BY p.payment_date DESC)
      FROM bmk.ap_payments p WHERE p.tenant_id=t AND p.company_id=c AND (p.branch_id IS NULL OR p.branch_id=b)), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_inventory_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'inventory.read');
        v_manage uuid := bmk.journal_actor(t,c,b,'inventory.manage');
        v_post uuid := bmk.journal_actor(t,c,b,'inventory.post');
BEGIN
  IF coalesce(v_read,v_manage,v_post) IS NULL THEN RAISE EXCEPTION 'Inventory access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manage IS NOT NULL, 'can_post', v_post IS NOT NULL,
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code)
      FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active AND (w.branch_id IS NULL OR w.branch_id=b)), '[]'::jsonb),
    'uoms', coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'code',u.code,'name',u.name) ORDER BY u.code)
      FROM bmk.units_of_measure u WHERE u.tenant_id=t AND u.company_id=c AND u.active), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb) ELSE '[]'::jsonb END,
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'item_type',i.item_type,'tracked',i.tracked,
        'uom_id',i.uom_id,'inventory_account_id',i.inventory_account_id,'cogs_account_id',i.cogs_account_id,'revenue_account_id',i.revenue_account_id) ORDER BY i.sku)
      FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'stock', coalesce((SELECT jsonb_agg(jsonb_build_object('item_id',s.item_id,'warehouse_id',s.warehouse_id,'on_hand',s.on_hand::text,'avg_cost',s.avg_cost::text,'value',(s.on_hand*s.avg_cost)::text))
      FROM bmk.item_stock s WHERE s.tenant_id=t AND s.company_id=c AND s.on_hand <> 0), '[]'::jsonb),
    'movements', coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'number',m.movement_number,'date',m.movement_date,'item_id',m.item_id,'warehouse_id',m.warehouse_id,
        'type',m.movement_type,'quantity',m.quantity::text,'unit_cost',m.unit_cost::text,'value',m.value::text,'status',m.status,'journal_id',m.journal_id) ORDER BY m.movement_date DESC, m.created_at DESC)
      FROM bmk.stock_movements m WHERE m.tenant_id=t AND m.company_id=c AND (m.branch_id IS NULL OR m.branch_id=b)), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_tax_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'tax.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Tax access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'company_country', (SELECT country_code FROM bmk.company_settings WHERE company_id=c),
    'can_manage', bmk.journal_actor(t,c,NULL,'tax.manage') IS NOT NULL,
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active),'[]'::jsonb) ELSE '[]'::jsonb END,
    'codes', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'kind',x.kind,'rate',x.rate_percent::text,'country',x.country_code,'account_id',x.account_id) ORDER BY x.code) FROM bmk.tax_codes x WHERE x.tenant_id=t AND x.company_id=c AND x.active),'[]'::jsonb));
END $fn$;

-- 8/9/10: legacy finance tables are not client-readable at all; governed
-- RPCs and service_role are the only paths. Policies are removed so no
-- workspace-membership scope can resurrect a direct read.
DROP POLICY IF EXISTS "scoped read" ON public.journal_entries;
DROP POLICY IF EXISTS "scoped insert" ON public.journal_entries;
DROP POLICY IF EXISTS "scoped update" ON public.journal_entries;
DROP POLICY IF EXISTS "scoped delete" ON public.journal_entries;
DROP POLICY IF EXISTS "scoped lines" ON public.journal_lines;
DROP POLICY IF EXISTS "scoped read" ON public.bank_statement_lines;
DROP POLICY IF EXISTS "scoped read" ON public.accounts;
DROP POLICY IF EXISTS "scoped insert" ON public.accounts;
DROP POLICY IF EXISTS "scoped update" ON public.accounts;
DROP POLICY IF EXISTS "scoped delete" ON public.accounts;
REVOKE ALL PRIVILEGES ON TABLE public.journal_entries, public.journal_lines,
  public.bank_statement_lines, public.accounts FROM PUBLIC, anon, authenticated;
