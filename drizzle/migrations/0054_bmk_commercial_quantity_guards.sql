-- Shared order-to-cash and procure-to-pay quantity integrity.
-- NOT VALID permits review of historical rows while enforcing all new writes.
DO $ddl$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='po_line_quantities_valid' AND conrelid='bmk.purchase_order_lines'::regclass) THEN
    ALTER TABLE bmk.purchase_order_lines ADD CONSTRAINT po_line_quantities_valid
      CHECK (quantity > 0 AND unit_price >= 0 AND line_amount >= 0
        AND received_qty >= 0 AND received_qty <= quantity
        AND invoiced_qty >= 0 AND invoiced_qty <= quantity) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='so_line_quantities_valid' AND conrelid='bmk.sales_order_lines'::regclass) THEN
    ALTER TABLE bmk.sales_order_lines ADD CONSTRAINT so_line_quantities_valid
      CHECK (quantity > 0 AND unit_price >= 0 AND line_amount >= 0
        AND delivered_qty >= 0 AND delivered_qty <= quantity
        AND invoiced_qty >= 0 AND invoiced_qty <= quantity) NOT VALID;
  END IF;
END $ddl$;

CREATE OR REPLACE FUNCTION bmk.guard_commercial_line() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
DECLARE v_t uuid; v_c uuid; v_status text; v_tracked boolean;
BEGIN
  IF TG_TABLE_NAME = 'purchase_order_lines' THEN
    SELECT tenant_id, company_id, status INTO v_t, v_c, v_status
      FROM bmk.purchase_orders WHERE id=NEW.po_id;
  ELSE
    SELECT tenant_id, company_id, status INTO v_t, v_c, v_status
      FROM bmk.sales_orders WHERE id=NEW.so_id;
  END IF;
  IF v_t IS NULL OR NEW.tenant_id IS DISTINCT FROM v_t OR NEW.company_id IS DISTINCT FROM v_c THEN
    RAISE EXCEPTION 'Order line scope mismatch' USING errcode='23514';
  END IF;
  IF NEW.item_id IS NOT NULL THEN
    SELECT tracked INTO v_tracked FROM bmk.items
      WHERE id=NEW.item_id AND tenant_id=v_t AND company_id=v_c;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item scope mismatch' USING errcode='23514'; END IF;
  END IF;
  IF TG_OP = 'INSERT' AND v_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Cannot add line to approved order' USING errcode='23514';
  END IF;
  IF TG_OP = 'UPDATE' AND v_status <> 'DRAFT' THEN
    IF TG_TABLE_NAME='purchase_order_lines' THEN
      IF (NEW.tenant_id,NEW.company_id,NEW.po_id,NEW.line_no,NEW.item_id,NEW.description,
          NEW.quantity,NEW.unit_price,NEW.line_amount,NEW.expense_account_id,NEW.tax_code_id)
         IS DISTINCT FROM
         (OLD.tenant_id,OLD.company_id,OLD.po_id,OLD.line_no,OLD.item_id,OLD.description,
          OLD.quantity,OLD.unit_price,OLD.line_amount,OLD.expense_account_id,OLD.tax_code_id) THEN
        RAISE EXCEPTION 'Approved order line is immutable' USING errcode='23514';
      END IF;
    ELSIF (NEW.tenant_id,NEW.company_id,NEW.so_id,NEW.line_no,NEW.item_id,NEW.description,
           NEW.quantity,NEW.unit_price,NEW.line_amount,NEW.revenue_account_id,NEW.tax_code_id)
          IS DISTINCT FROM
          (OLD.tenant_id,OLD.company_id,OLD.so_id,OLD.line_no,OLD.item_id,OLD.description,
           OLD.quantity,OLD.unit_price,OLD.line_amount,OLD.revenue_account_id,OLD.tax_code_id) THEN
      RAISE EXCEPTION 'Approved order line is immutable' USING errcode='23514';
    END IF;
  END IF;
  IF v_tracked THEN
    IF TG_TABLE_NAME='purchase_order_lines' THEN
      IF NEW.invoiced_qty > NEW.received_qty THEN
        RAISE EXCEPTION 'Tracked item cannot be invoiced before receipt' USING errcode='23514';
      END IF;
    ELSIF NEW.invoiced_qty > NEW.delivered_qty THEN
      RAISE EXCEPTION 'Tracked item cannot be invoiced before delivery' USING errcode='23514';
    END IF;
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS guard_commercial_line ON bmk.purchase_order_lines;
CREATE TRIGGER guard_commercial_line BEFORE INSERT OR UPDATE ON bmk.purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION bmk.guard_commercial_line();
DROP TRIGGER IF EXISTS guard_commercial_line ON bmk.sales_order_lines;
CREATE TRIGGER guard_commercial_line BEFORE INSERT OR UPDATE ON bmk.sales_order_lines
FOR EACH ROW EXECUTE FUNCTION bmk.guard_commercial_line();

CREATE OR REPLACE FUNCTION bmk.guard_commercial_line_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
DECLARE v_status text;
BEGIN
  IF TG_TABLE_NAME='purchase_order_lines' THEN
    SELECT status INTO v_status FROM bmk.purchase_orders WHERE id=OLD.po_id;
  ELSE
    SELECT status INTO v_status FROM bmk.sales_orders WHERE id=OLD.so_id;
  END IF;
  IF v_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Cannot delete approved order line' USING errcode='23514';
  END IF;
  RETURN OLD;
END $fn$;
DROP TRIGGER IF EXISTS guard_commercial_line_delete ON bmk.purchase_order_lines;
CREATE TRIGGER guard_commercial_line_delete BEFORE DELETE ON bmk.purchase_order_lines
FOR EACH ROW EXECUTE FUNCTION bmk.guard_commercial_line_delete();
DROP TRIGGER IF EXISTS guard_commercial_line_delete ON bmk.sales_order_lines;
CREATE TRIGGER guard_commercial_line_delete BEFORE DELETE ON bmk.sales_order_lines
FOR EACH ROW EXECUTE FUNCTION bmk.guard_commercial_line_delete();

CREATE OR REPLACE FUNCTION bmk.guard_commercial_order() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
BEGIN
  IF TG_TABLE_NAME='purchase_orders' AND OLD.status='DRAFT' AND NEW.status='APPROVED' AND
     NOT EXISTS (SELECT 1 FROM bmk.purchase_order_lines WHERE po_id=NEW.id) THEN
    RAISE EXCEPTION 'Cannot approve an empty purchase order' USING errcode='23514';
  ELSIF TG_TABLE_NAME='sales_orders' AND OLD.status='DRAFT' AND NEW.status='CONFIRMED' AND
     NOT EXISTS (SELECT 1 FROM bmk.sales_order_lines WHERE so_id=NEW.id) THEN
    RAISE EXCEPTION 'Cannot confirm an empty sales order' USING errcode='23514';
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS guard_commercial_order ON bmk.purchase_orders;
CREATE TRIGGER guard_commercial_order BEFORE UPDATE OF status ON bmk.purchase_orders
FOR EACH ROW EXECUTE FUNCTION bmk.guard_commercial_order();
DROP TRIGGER IF EXISTS guard_commercial_order ON bmk.sales_orders;
CREATE TRIGGER guard_commercial_order BEFORE UPDATE OF status ON bmk.sales_orders
FOR EACH ROW EXECUTE FUNCTION bmk.guard_commercial_order();

-- Receipt/delivery rows must represent a positive, scoped movement. Tracked
-- items require the canonical stock movement created by the existing RPC.
CREATE OR REPLACE FUNCTION bmk.guard_commercial_fulfillment() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
DECLARE v_t uuid; v_c uuid; v_item uuid; v_tracked boolean;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Fulfillment lines are immutable' USING errcode='23514';
  END IF;
  IF TG_TABLE_NAME='goods_receipt_lines' THEN
    SELECT r.tenant_id,r.company_id,l.item_id INTO v_t,v_c,v_item
      FROM bmk.goods_receipts r JOIN bmk.purchase_order_lines l
      ON l.id=NEW.po_line_id AND l.po_id=r.po_id WHERE r.id=NEW.receipt_id;
  ELSE
    SELECT d.tenant_id,d.company_id,l.item_id INTO v_t,v_c,v_item
      FROM bmk.deliveries d JOIN bmk.sales_order_lines l
      ON l.id=NEW.so_line_id AND l.so_id=d.so_id WHERE d.id=NEW.delivery_id;
  END IF;
  IF v_t IS NULL OR NEW.tenant_id IS DISTINCT FROM v_t OR NEW.company_id IS DISTINCT FROM v_c
     OR NEW.item_id IS DISTINCT FROM v_item OR NEW.quantity <= 0 THEN
    RAISE EXCEPTION 'Invalid fulfillment line or scope' USING errcode='23514';
  END IF;
  SELECT tracked INTO v_tracked FROM bmk.items WHERE id=v_item AND tenant_id=v_t AND company_id=v_c;
  IF v_tracked AND (NEW.warehouse_id IS NULL OR NEW.stock_movement_id IS NULL) THEN
    RAISE EXCEPTION 'Tracked fulfillment requires posted stock movement' USING errcode='23514';
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS guard_commercial_fulfillment ON bmk.goods_receipt_lines;
CREATE TRIGGER guard_commercial_fulfillment BEFORE INSERT OR UPDATE OR DELETE ON bmk.goods_receipt_lines
FOR EACH ROW EXECUTE FUNCTION bmk.guard_commercial_fulfillment();
DROP TRIGGER IF EXISTS guard_commercial_fulfillment ON bmk.delivery_lines;
CREATE TRIGGER guard_commercial_fulfillment BEFORE INSERT OR UPDATE OR DELETE ON bmk.delivery_lines
FOR EACH ROW EXECUTE FUNCTION bmk.guard_commercial_fulfillment();

-- Approval is also a module action; these two legacy RPCs lacked the gate.
CREATE OR REPLACE FUNCTION public.bmk_approve_po(t uuid, c uuid, b uuid, p_po uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ledger.read'); v_id uuid;
BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN
    RAISE EXCEPTION 'Access denied' USING errcode='42501';
  END IF;
  PERFORM bmk.require_module(t,c,'procurement');
  UPDATE bmk.purchase_orders SET status='APPROVED'
    WHERE id=p_po AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'PO not found or not in DRAFT' USING errcode='22023'; END IF;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_approve_po(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_approve_po(uuid,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_confirm_so(t uuid, c uuid, b uuid, p_so uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ledger.read'); v_id uuid;
BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN
    RAISE EXCEPTION 'Access denied' USING errcode='42501';
  END IF;
  PERFORM bmk.require_module(t,c,'sales');
  UPDATE bmk.sales_orders SET status='CONFIRMED'
    WHERE id=p_so AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'SO not found or not in DRAFT' USING errcode='22023'; END IF;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_confirm_so(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_confirm_so(uuid,uuid,uuid,uuid) TO authenticated;
