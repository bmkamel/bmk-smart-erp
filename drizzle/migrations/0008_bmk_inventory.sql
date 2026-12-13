-- Inventory on `bmk`: warehouses, items (with GL control accounts), per-location stock with
-- moving-average cost, and costed stock movements (RECEIPT / ISSUE / ADJUST) that post a balanced
-- GL journal: receipts Dr inventory / Cr offset; issues Dr offset(COGS) / Cr inventory at moving avg.
-- Separation of duties: inventory.manage creates drafts, inventory.post posts them.

INSERT INTO bmk.permissions(code) VALUES ('inventory.read'),('inventory.manage'),('inventory.post') ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code, permission_code) VALUES
  ('company_admin','inventory.read'),('company_admin','inventory.manage'),('company_admin','inventory.post'),
  ('system_admin','inventory.read'),('system_admin','inventory.manage'),('system_admin','inventory.post'),
  ('group_admin','inventory.read'),('ledger_reader','inventory.read')
ON CONFLICT (role_code, permission_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS bmk.warehouses (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid, code text NOT NULL, name text NOT NULL,
  active boolean NOT NULL DEFAULT true, UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS bmk.items (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NOT NULL, name text NOT NULL,
  item_type text NOT NULL DEFAULT 'GOODS' CHECK (item_type IN ('GOODS','SERVICE')),
  tracked boolean NOT NULL DEFAULT true,
  uom_id uuid, inventory_account_id uuid, cogs_account_id uuid, revenue_account_id uuid,
  active boolean NOT NULL DEFAULT true, UNIQUE (company_id, sku),
  CONSTRAINT bmk_items_service_untracked CHECK (item_type = 'GOODS' OR tracked = false)
);
CREATE TABLE IF NOT EXISTS bmk.item_stock (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  item_id uuid NOT NULL, warehouse_id uuid NOT NULL,
  on_hand numeric(20,4) NOT NULL DEFAULT 0, avg_cost numeric(20,4) NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, warehouse_id)
);
CREATE TABLE IF NOT EXISTS bmk.stock_movements (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid,
  movement_number text NOT NULL, movement_date date NOT NULL,
  item_id uuid NOT NULL, warehouse_id uuid NOT NULL,
  movement_type text NOT NULL CHECK (movement_type IN ('RECEIPT','ISSUE','ADJUST')),
  quantity numeric(20,4) NOT NULL,          -- signed for ADJUST; positive magnitude for RECEIPT/ISSUE
  unit_cost numeric(20,4) NOT NULL DEFAULT 0, -- input cost for inbound; effective avg stored for outbound
  value numeric(20,4) NOT NULL DEFAULT 0,     -- costed value of the movement, set at posting
  offset_account_id uuid, reference text,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED')),
  journal_id uuid, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, movement_number)
);
ALTER TABLE bmk.warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.item_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.stock_movements ENABLE ROW LEVEL SECURITY;

-- Workspace -------------------------------------------------------------------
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
      FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active), '[]'::jsonb),
    'uoms', coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'code',u.code,'name',u.name) ORDER BY u.code)
      FROM bmk.units_of_measure u WHERE u.tenant_id=t AND u.company_id=c AND u.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'item_type',i.item_type,'tracked',i.tracked,
        'uom_id',i.uom_id,'inventory_account_id',i.inventory_account_id,'cogs_account_id',i.cogs_account_id,'revenue_account_id',i.revenue_account_id) ORDER BY i.sku)
      FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'stock', coalesce((SELECT jsonb_agg(jsonb_build_object('item_id',s.item_id,'warehouse_id',s.warehouse_id,'on_hand',s.on_hand::text,'avg_cost',s.avg_cost::text,'value',(s.on_hand*s.avg_cost)::text))
      FROM bmk.item_stock s WHERE s.tenant_id=t AND s.company_id=c AND s.on_hand <> 0), '[]'::jsonb),
    'movements', coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'number',m.movement_number,'date',m.movement_date,'item_id',m.item_id,'warehouse_id',m.warehouse_id,
        'type',m.movement_type,'quantity',m.quantity::text,'unit_cost',m.unit_cost::text,'value',m.value::text,'status',m.status,'journal_id',m.journal_id) ORDER BY m.movement_date DESC, m.created_at DESC)
      FROM bmk.stock_movements m WHERE m.tenant_id=t AND m.company_id=c), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_inventory_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_inventory_workspace(uuid,uuid,uuid) TO authenticated;

-- Warehouse -------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bmk_save_warehouse(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_branch_id uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'inventory.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.warehouses(tenant_id,company_id,id,branch_id,code,name,active)
      VALUES (t,c,gen_random_uuid(),p_branch_id,p_code,p_name,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.warehouses SET branch_id=p_branch_id,code=p_code,name=p_name,active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'inventory.warehouse.save','warehouse',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_warehouse(uuid,uuid,uuid,text,text,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_warehouse(uuid,uuid,uuid,text,text,uuid,boolean) TO authenticated;

-- Item ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bmk_save_item(t uuid, c uuid, p_id uuid, p_sku text, p_name text, p_item_type text, p_tracked boolean,
  p_uom_id uuid, p_inventory_account_id uuid, p_cogs_account_id uuid, p_revenue_account_id uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'inventory.manage'); v_id uuid;
        v_type text := coalesce(p_item_type,'GOODS'); v_tracked boolean := coalesce(p_tracked,true);
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF v_type NOT IN ('GOODS','SERVICE') THEN RAISE EXCEPTION 'Invalid item type' USING errcode='22023'; END IF;
  IF v_type = 'SERVICE' THEN v_tracked := false; END IF;
  IF p_uom_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.units_of_measure WHERE id=p_uom_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid unit of measure' USING errcode='22023'; END IF;
  IF v_tracked AND (p_inventory_account_id IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_inventory_account_id AND tenant_id=t AND company_id=c)) THEN
    RAISE EXCEPTION 'Stock-tracked item needs a valid inventory account' USING errcode='22023'; END IF;
  IF p_cogs_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_cogs_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid COGS account' USING errcode='22023'; END IF;
  IF p_revenue_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_revenue_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid revenue account' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.items(tenant_id,company_id,id,sku,name,item_type,tracked,uom_id,inventory_account_id,cogs_account_id,revenue_account_id,active)
      VALUES (t,c,gen_random_uuid(),p_sku,p_name,v_type,v_tracked,p_uom_id,p_inventory_account_id,p_cogs_account_id,p_revenue_account_id,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.items SET sku=p_sku,name=p_name,item_type=v_type,tracked=v_tracked,uom_id=p_uom_id,
      inventory_account_id=p_inventory_account_id,cogs_account_id=p_cogs_account_id,revenue_account_id=p_revenue_account_id,active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'inventory.item.save','item',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_item(uuid,uuid,uuid,text,text,text,boolean,uuid,uuid,uuid,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_item(uuid,uuid,uuid,text,text,text,boolean,uuid,uuid,uuid,uuid,boolean) TO authenticated;

-- Stock movement (draft) ------------------------------------------------------
CREATE OR REPLACE FUNCTION public.bmk_create_stock_movement(t uuid, c uuid, b uuid, p_item_id uuid, p_warehouse_id uuid, p_date date,
  p_type text, p_quantity numeric, p_unit_cost numeric, p_offset_account_id uuid, p_number text, p_reference text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'inventory.manage'); v_id uuid; it bmk.items%rowtype;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_type NOT IN ('RECEIPT','ISSUE','ADJUST') THEN RAISE EXCEPTION 'Invalid movement type' USING errcode='22023'; END IF;
  SELECT * INTO it FROM bmk.items WHERE id=p_item_id AND tenant_id=t AND company_id=c;
  IF it.id IS NULL THEN RAISE EXCEPTION 'Item not found' USING errcode='22023'; END IF;
  IF NOT it.tracked THEN RAISE EXCEPTION 'Item is not stock-tracked' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.warehouses WHERE id=p_warehouse_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Warehouse not found' USING errcode='22023'; END IF;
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

-- Stock movement (post): moving-average costing + balanced GL journal ---------
CREATE OR REPLACE FUNCTION public.bmk_post_stock_movement(t uuid, c uuid, b uuid, p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'inventory.post'); m bmk.stock_movements%rowtype;
        it bmk.items%rowtype; st bmk.item_stock%rowtype; v_period uuid; v_j uuid;
        v_inbound boolean; v_qty numeric; v_value numeric; v_new_onhand numeric; v_new_avg numeric; v_eff_cost numeric;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO m FROM bmk.stock_movements WHERE id=p_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Movement not found' USING errcode='42501'; END IF;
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
    VALUES (t,c,gen_random_uuid(),b,v_period,m.movement_date,'Stock '||m.movement_type||' '||m.movement_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_j;
  IF v_inbound THEN
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,it.inventory_account_id,v_value,0),(t,c,v_j,2,m.offset_account_id,0,v_value);
  ELSE
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,m.offset_account_id,v_value,0),(t,c,v_j,2,it.inventory_account_id,0,v_value);
  END IF;

  UPDATE bmk.stock_movements SET status='POSTED', journal_id=v_j, value=v_value, unit_cost=v_eff_cost WHERE id=m.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'inventory.movement.post','stock_movement',m.id,gen_random_uuid(),now());
  RETURN v_j;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_stock_movement(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_stock_movement(uuid,uuid,uuid,uuid) TO authenticated;
