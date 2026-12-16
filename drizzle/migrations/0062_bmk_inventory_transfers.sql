-- OPS-004: governed, tenant-scoped warehouse transfers with explicit maker/checker/poster stages.
-- The operation updates both locations and the shared GL through the canonical posting primitive
-- in one database transaction; it does not introduce client-side stock or journal writes.

CREATE TABLE IF NOT EXISTS bmk.stock_transfers (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid,
  transfer_number text NOT NULL,
  request_key uuid NOT NULL,
  transfer_date date NOT NULL,
  item_id uuid NOT NULL,
  from_warehouse_id uuid NOT NULL,
  to_warehouse_id uuid NOT NULL,
  quantity numeric(20,4) NOT NULL CHECK (quantity > 0),
  reference text,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','POSTED')),
  created_by uuid NOT NULL,
  approved_by uuid,
  posted_by uuid,
  source_movement_id uuid,
  destination_movement_id uuid,
  journal_id uuid,
  value numeric(20,4) NOT NULL DEFAULT 0 CHECK (value >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, company_id, transfer_number),
  UNIQUE (tenant_id, company_id, request_key),
  CHECK (from_warehouse_id <> to_warehouse_id),
  CHECK (approved_by IS NULL OR approved_by <> created_by),
  CHECK (posted_by IS NULL OR (posted_by <> created_by AND posted_by <> approved_by)),
  CHECK ((status = 'DRAFT' AND approved_by IS NULL AND posted_by IS NULL AND journal_id IS NULL
          AND source_movement_id IS NULL AND destination_movement_id IS NULL)
      OR (status = 'APPROVED' AND approved_by IS NOT NULL AND posted_by IS NULL AND journal_id IS NULL
          AND source_movement_id IS NULL AND destination_movement_id IS NULL)
      OR (status = 'POSTED' AND approved_by IS NOT NULL AND posted_by IS NOT NULL AND journal_id IS NOT NULL
          AND source_movement_id IS NOT NULL AND destination_movement_id IS NOT NULL))
);
ALTER TABLE bmk.stock_transfers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bmk.stock_transfers FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_stock_transfers_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_read uuid := bmk.journal_actor(t,c,b,'inventory.read');
  v_manage uuid := bmk.journal_actor(t,c,b,'inventory.manage');
  v_check uuid := bmk.journal_actor(t,c,b,'journal.check');
  v_inventory_post uuid := bmk.journal_actor(t,c,b,'inventory.post');
  v_journal_post uuid := bmk.journal_actor(t,c,b,'journal.post');
  v_actor uuid := coalesce(v_manage,v_check,v_inventory_post,v_journal_post,v_read);
BEGIN
  IF coalesce(v_read,v_manage,v_check,v_inventory_post,v_journal_post) IS NULL THEN
    RAISE EXCEPTION 'Inventory transfer access denied' USING errcode='42501';
  END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  RETURN jsonb_build_object(
    'can_manage', v_manage IS NOT NULL,
    'can_approve', v_check IS NOT NULL,
    'can_post', v_inventory_post IS NOT NULL AND v_journal_post IS NOT NULL,
    'actor_id', v_actor,
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code)
      FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active),'[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'tracked',i.tracked) ORDER BY i.sku)
      FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active),'[]'::jsonb),
    'transfers', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id',x.id,'number',x.transfer_number,'date',x.transfer_date,'item_id',x.item_id,
        'item_name',i.name,'sku',i.sku,'from_warehouse_id',x.from_warehouse_id,
        'from_warehouse',wf.name,'to_warehouse_id',x.to_warehouse_id,'to_warehouse',wt.name,
        'quantity',x.quantity::text,'reference',x.reference,'status',x.status,
        'created_by',x.created_by,'approved_by',x.approved_by,
        'value',x.value::text,'journal_id',x.journal_id
      ) ORDER BY x.transfer_date DESC,x.created_at DESC)
      FROM bmk.stock_transfers x
      JOIN bmk.items i ON i.id=x.item_id AND i.tenant_id=x.tenant_id AND i.company_id=x.company_id
      JOIN bmk.warehouses wf ON wf.id=x.from_warehouse_id AND wf.tenant_id=x.tenant_id AND wf.company_id=x.company_id
      JOIN bmk.warehouses wt ON wt.id=x.to_warehouse_id AND wt.tenant_id=x.tenant_id AND wt.company_id=x.company_id
      WHERE x.tenant_id=t AND x.company_id=c AND (x.branch_id IS NULL OR x.branch_id=b)
    ),'[]'::jsonb)
  );
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_stock_transfers_workspace(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_stock_transfers_workspace(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_create_stock_transfer(
  t uuid,c uuid,b uuid,p_item_id uuid,p_from_warehouse_id uuid,p_to_warehouse_id uuid,
  p_date date,p_quantity numeric,p_number text,p_reference text,p_request_key uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_actor uuid := bmk.journal_actor(t,c,b,'inventory.manage');
  v_id uuid;
  v_old bmk.stock_transfers%rowtype;
  v_number text := nullif(btrim(p_number),'');
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  IF p_request_key IS NULL THEN RAISE EXCEPTION 'Request key is required' USING errcode='22023'; END IF;
  IF v_number IS NULL OR length(v_number)>70 THEN RAISE EXCEPTION 'Transfer number must be 1-70 characters' USING errcode='22023'; END IF;
  IF p_date IS NULL OR p_quantity IS NULL OR p_quantity::text IN ('NaN','Infinity','-Infinity')
      OR p_quantity<=0 OR p_quantity<>round(p_quantity,4) THEN
    RAISE EXCEPTION 'Transfer date and positive quantity to four decimal places are required' USING errcode='22023';
  END IF;
  IF p_from_warehouse_id IS NULL OR p_to_warehouse_id IS NULL OR p_from_warehouse_id=p_to_warehouse_id THEN
    RAISE EXCEPTION 'Choose two different warehouses' USING errcode='22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.items i WHERE i.id=p_item_id AND i.tenant_id=t AND i.company_id=c AND i.active AND i.tracked) THEN
    RAISE EXCEPTION 'Active stock-tracked item not found in this company' USING errcode='22023';
  END IF;
  IF (SELECT count(*) FROM bmk.warehouses w WHERE w.id IN (p_from_warehouse_id,p_to_warehouse_id)
      AND w.tenant_id=t AND w.company_id=c AND w.active)<>2 THEN
    RAISE EXCEPTION 'Both active warehouses must belong to this company' USING errcode='22023';
  END IF;

  INSERT INTO bmk.stock_transfers(tenant_id,company_id,id,branch_id,transfer_number,request_key,transfer_date,item_id,
    from_warehouse_id,to_warehouse_id,quantity,reference,status,created_by)
  VALUES(t,c,gen_random_uuid(),b,v_number,p_request_key,p_date,p_item_id,p_from_warehouse_id,p_to_warehouse_id,
    p_quantity,nullif(btrim(p_reference),''),'DRAFT',v_actor)
  ON CONFLICT (tenant_id,company_id,request_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT * INTO v_old FROM bmk.stock_transfers x
      WHERE x.tenant_id=t AND x.company_id=c AND x.request_key=p_request_key;
    IF v_old.id IS NULL OR v_old.created_by<>v_actor OR v_old.transfer_number<>v_number
      OR v_old.transfer_date<>p_date OR v_old.item_id<>p_item_id
      OR v_old.from_warehouse_id<>p_from_warehouse_id OR v_old.to_warehouse_id<>p_to_warehouse_id
      OR v_old.quantity<>p_quantity OR v_old.reference IS DISTINCT FROM nullif(btrim(p_reference),'') THEN
      RAISE EXCEPTION 'Request key was already used for a different transfer' USING errcode='23505';
    END IF;
    RETURN v_old.id;
  END IF;

  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,b,v_actor,'inventory.transfer.create','stock_transfer',v_id,p_request_key,now());
  RETURN v_id;
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_create_stock_transfer(uuid,uuid,uuid,uuid,uuid,uuid,date,numeric,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_create_stock_transfer(uuid,uuid,uuid,uuid,uuid,uuid,date,numeric,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_approve_stock_transfer(t uuid,c uuid,b uuid,p_transfer_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'journal.check'); v_transfer bmk.stock_transfers%rowtype;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  SELECT * INTO v_transfer FROM bmk.stock_transfers x
    WHERE x.id=p_transfer_id AND x.tenant_id=t AND x.company_id=c FOR UPDATE;
  IF v_transfer.id IS NULL THEN RAISE EXCEPTION 'Transfer not found in this company' USING errcode='42501'; END IF;
  IF v_transfer.status<>'DRAFT' THEN RAISE EXCEPTION 'Only draft transfers can be approved' USING errcode='22023'; END IF;
  IF v_transfer.created_by=v_actor THEN RAISE EXCEPTION 'Transfer maker cannot approve it' USING errcode='42501'; END IF;
  UPDATE bmk.stock_transfers SET status='APPROVED',approved_by=v_actor WHERE id=v_transfer.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,b,v_actor,'inventory.transfer.approve','stock_transfer',v_transfer.id,gen_random_uuid(),now());
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_approve_stock_transfer(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_approve_stock_transfer(uuid,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_post_stock_transfer(t uuid,c uuid,b uuid,p_transfer_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_inventory_actor uuid := bmk.journal_actor(t,c,b,'inventory.post');
  v_journal_actor uuid := bmk.journal_actor(t,c,b,'journal.post');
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
  IF v_inventory_actor IS NULL OR v_journal_actor IS NULL OR v_inventory_actor<>v_journal_actor THEN
    RAISE EXCEPTION 'Inventory posting and journal posting permissions are both required' USING errcode='42501';
  END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO v_transfer FROM bmk.stock_transfers x
    WHERE x.id=p_transfer_id AND x.tenant_id=t AND x.company_id=c FOR UPDATE;
  IF v_transfer.id IS NULL THEN RAISE EXCEPTION 'Transfer not found in this company' USING errcode='42501'; END IF;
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
  v_journal:=bmk.post_balanced_journal(t,c,b,v_period,v_transfer.transfer_date,
    'Inventory transfer '||v_transfer.transfer_number,v_journal_actor,'stock_transfer',v_transfer.id,v_lines);

  INSERT INTO bmk.stock_movements(tenant_id,company_id,id,branch_id,movement_number,movement_date,item_id,warehouse_id,
    movement_type,quantity,unit_cost,value,offset_account_id,reference,status,journal_id,created_by)
  VALUES
    (t,c,v_source_move,b,v_transfer.transfer_number||'-OUT',v_transfer.transfer_date,v_transfer.item_id,v_transfer.from_warehouse_id,
      'ISSUE',v_transfer.quantity,v_source.avg_cost,v_value,v_item.inventory_account_id,'Transfer '||v_transfer.transfer_number||' out','POSTED',v_journal,v_inventory_actor),
    (t,c,v_destination_move,b,v_transfer.transfer_number||'-IN',v_transfer.transfer_date,v_transfer.item_id,v_transfer.to_warehouse_id,
      'RECEIPT',v_transfer.quantity,v_source.avg_cost,v_value,v_item.inventory_account_id,'Transfer '||v_transfer.transfer_number||' in','POSTED',v_journal,v_inventory_actor);

  UPDATE bmk.stock_transfers SET status='POSTED',posted_by=v_inventory_actor,source_movement_id=v_source_move,
    destination_movement_id=v_destination_move,journal_id=v_journal,value=v_value WHERE id=v_transfer.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,b,v_inventory_actor,'inventory.transfer.post','stock_transfer',v_transfer.id,gen_random_uuid(),now());
  RETURN v_journal;
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_post_stock_transfer(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_stock_transfer(uuid,uuid,uuid,uuid) TO authenticated;
