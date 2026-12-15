-- Disposable review candidate only. It wraps the existing canonical invoice RPCs
-- and rejects source-order line amounts that do not match ordered quantity × price.
-- Load inside the rollback-only CI test; do not deploy this file as a migration.
ALTER FUNCTION public.bmk_invoice_so(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb)
  RENAME TO bmk_invoice_so_unchecked_amount_candidate;
REVOKE ALL ON FUNCTION public.bmk_invoice_so_unchecked_amount_candidate(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb)
  FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.bmk_invoice_so(t uuid,c uuid,b uuid,p_so uuid,p_invoice_number text,
  p_invoice_date date,p_tax_account uuid,p_tax_amount numeric,p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; line_item jsonb; source_line record; qty numeric; amount numeric; expected numeric;
BEGIN
  actor:=bmk.journal_actor(t,c,b,'journal.post');
  IF actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_lines IS NOT NULL AND jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invoice lines must be an array' USING errcode='22023';
  END IF;
  FOR line_item IN SELECT value FROM pg_catalog.jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    SELECT l.quantity,l.unit_price INTO source_line
      FROM bmk.sales_orders o
      JOIN bmk.sales_order_lines l ON l.tenant_id=o.tenant_id AND l.company_id=o.company_id AND l.so_id=o.id
      WHERE o.id=p_so AND o.tenant_id=t AND o.company_id=c
        AND o.status IN ('DELIVERED','CONFIRMED','INVOICED')
        AND l.id=(line_item->>'so_line_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'SO line not found' USING errcode='22023'; END IF;
    qty:=coalesce((line_item->>'quantity')::numeric,source_line.quantity);
    amount:=coalesce((line_item->>'amount')::numeric,round(qty*source_line.unit_price,2));
    expected:=round(qty*source_line.unit_price,2);
    IF qty<=0 OR amount IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'Sales invoice amount must match source order quantity and unit price' USING errcode='22023';
    END IF;
  END LOOP;
  RETURN public.bmk_invoice_so_unchecked_amount_candidate(
    t,c,b,p_so,p_invoice_number,p_invoice_date,p_tax_account,p_tax_amount,p_lines);
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_invoice_so(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bmk_invoice_so(uuid,uuid,uuid,uuid,text,date,uuid,numeric,jsonb) TO authenticated;

ALTER FUNCTION public.bmk_invoice_po(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb)
  RENAME TO bmk_invoice_po_unchecked_amount_candidate;
REVOKE ALL ON FUNCTION public.bmk_invoice_po_unchecked_amount_candidate(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb)
  FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.bmk_invoice_po(t uuid,c uuid,b uuid,p_po uuid,p_invoice_number text,
  p_invoice_date date,p_tax_account uuid,p_tax_amount numeric,p_grni_account uuid,p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; line_item jsonb; source_line record; qty numeric; amount numeric; expected numeric;
BEGIN
  actor:=bmk.journal_actor(t,c,b,'journal.post');
  IF actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_lines IS NOT NULL AND jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invoice lines must be an array' USING errcode='22023';
  END IF;
  FOR line_item IN SELECT value FROM pg_catalog.jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    SELECT l.quantity,l.unit_price INTO source_line
      FROM bmk.purchase_orders o
      JOIN bmk.purchase_order_lines l ON l.tenant_id=o.tenant_id AND l.company_id=o.company_id AND l.po_id=o.id
      WHERE o.id=p_po AND o.tenant_id=t AND o.company_id=c
        AND o.status IN ('RECEIVED','APPROVED','INVOICED')
        AND l.id=(line_item->>'po_line_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'PO line not found' USING errcode='22023'; END IF;
    qty:=coalesce((line_item->>'quantity')::numeric,source_line.quantity);
    amount:=coalesce((line_item->>'amount')::numeric,round(qty*source_line.unit_price,2));
    expected:=round(qty*source_line.unit_price,2);
    IF qty<=0 OR amount IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'Purchase invoice amount must match source order quantity and unit price' USING errcode='22023';
    END IF;
  END LOOP;
  RETURN public.bmk_invoice_po_unchecked_amount_candidate(
    t,c,b,p_po,p_invoice_number,p_invoice_date,p_tax_account,p_tax_amount,p_grni_account,p_lines);
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_invoice_po(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bmk_invoice_po(uuid,uuid,uuid,uuid,text,date,uuid,numeric,uuid,jsonb) TO authenticated;
