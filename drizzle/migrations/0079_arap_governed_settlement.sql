-- 0079 — Governed AR receipt / AP payment settlement (code only).
-- Defect fixed: 0071 revoked the direct single-actor posters
-- (bmk_post_ar_receipt / bmk_post_ap_payment), but no governed path existed
-- for the saved draft documents themselves: after live application the
-- treasury Post buttons would fail, and allocations/paid_amount could only
-- advance through the revoked RPCs. These RPCs compute the balanced lines
-- server-side from the draft document (cash GL account vs customer/supplier
-- control account, full document amount; any unallocated remainder stays
-- on-account in the control account), submit them through the governed
-- path (maker/checker/poster, or atomic direct post under the company's
-- explicit 0073 policy), prevent duplicate active requests per document,
-- and apply allocation side effects (invoice paid_amount, document
-- POSTED + journal link) only when the request actually posts, revalidating
-- the frozen allocation snapshot fail-closed at that moment. Reject/cancel
-- leaves the document DRAFT for correction and resubmission. Additive only;
-- merging does not apply live — owner-approved Lovable managed path only,
-- and this migration is NOT covered by the 2026-12-18 approval for
-- 0070-0076 (nor by any approval for 0077): a new explicit owner approval
-- naming 0079 is required before managed application.

-- Apply register/document side effects exactly once, at posting time.
-- (0075 body preserved; ar_receipt / ap_payment branches added.)
CREATE OR REPLACE FUNCTION bmk.apply_governed_source(p_t uuid, p_c uuid, p_request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE r bmk.governed_posting_requests%ROWTYPE; x jsonb; v_inserted uuid; v_freq text;
        v_doc_status text; v_doc_journal uuid; v_alloc numeric;
BEGIN
  SELECT * INTO r FROM bmk.governed_posting_requests
   WHERE tenant_id=p_t AND company_id=p_c AND id=p_request FOR UPDATE;
  IF NOT FOUND OR r.source_type IS NULL OR r.status<>'POSTED' THEN RETURN; END IF;
  IF r.source_type='depreciation_run' THEN
    FOR x IN SELECT * FROM jsonb_array_elements(coalesce(r.source_payload->'assets','[]'::jsonb)) LOOP
      INSERT INTO bmk.depreciation_runs(tenant_id,company_id,asset_id,period_id,run_date,amount,journal_id)
      VALUES(p_t,p_c,(x->>'asset_id')::uuid,r.period_id,r.posting_date,(x->>'amount')::numeric,r.journal_id)
      ON CONFLICT (asset_id, period_id) DO NOTHING RETURNING id INTO v_inserted;
      IF v_inserted IS NOT NULL THEN
        UPDATE bmk.fixed_assets
           SET accumulated_depreciation=accumulated_depreciation+(x->>'amount')::numeric,
               status=CASE WHEN cost-salvage_value-(accumulated_depreciation+(x->>'amount')::numeric)<=0
                           THEN 'FULLY_DEPRECIATED' ELSE status END
         WHERE tenant_id=p_t AND company_id=p_c AND id=(x->>'asset_id')::uuid;
      END IF;
      v_inserted:=NULL;
    END LOOP;
  ELSIF r.source_type='recurring_template' THEN
    INSERT INTO bmk.recurring_runs(tenant_id,company_id,recurring_id,period_id,run_date,journal_id)
    VALUES(p_t,p_c,r.source_id,r.period_id,r.posting_date,r.journal_id)
    ON CONFLICT (recurring_id, period_id) DO NOTHING RETURNING id INTO v_inserted;
    IF v_inserted IS NOT NULL THEN
      SELECT frequency INTO v_freq FROM bmk.recurring_journals
       WHERE tenant_id=p_t AND company_id=p_c AND id=r.source_id;
      UPDATE bmk.recurring_journals
         SET next_run=coalesce(next_run,r.posting_date)
           + (CASE v_freq WHEN 'QUARTERLY' THEN interval '3 months'
                          WHEN 'YEARLY' THEN interval '1 year'
                          ELSE interval '1 month' END)
       WHERE tenant_id=p_t AND company_id=p_c AND id=r.source_id;
    END IF;
  ELSIF r.source_type='ar_receipt' THEN
    SELECT status, journal_id INTO v_doc_status, v_doc_journal FROM bmk.ar_receipts
     WHERE tenant_id=p_t AND company_id=p_c AND id=r.source_id FOR UPDATE;
    IF v_doc_status='POSTED' AND v_doc_journal=r.journal_id THEN RETURN; END IF;
    IF v_doc_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'Receipt is no longer a draft; governed posting cannot apply'
        USING ERRCODE='22023';
    END IF;
    -- Revalidate the frozen allocation snapshot against current outstanding.
    FOR x IN SELECT * FROM jsonb_array_elements(coalesce(r.source_payload->'allocations','[]'::jsonb)) LOOP
      v_alloc:=(x->>'amount')::numeric;
      IF v_alloc<=0 OR NOT EXISTS (
          SELECT 1 FROM bmk.ar_invoices i
           WHERE i.tenant_id=p_t AND i.company_id=p_c AND i.id=(x->>'invoice_id')::uuid
             AND i.customer_id=(r.source_payload->>'partner_id')::uuid
             AND i.status='POSTED' AND (i.total-i.paid_amount)>=v_alloc) THEN
        RAISE EXCEPTION 'Allocation no longer fits invoice outstanding; posting refused'
          USING ERRCODE='22023';
      END IF;
      UPDATE bmk.ar_invoices SET paid_amount=paid_amount+v_alloc
       WHERE tenant_id=p_t AND company_id=p_c AND id=(x->>'invoice_id')::uuid;
    END LOOP;
    UPDATE bmk.ar_receipts SET status='POSTED', journal_id=r.journal_id
     WHERE tenant_id=p_t AND company_id=p_c AND id=r.source_id;
  ELSIF r.source_type='ap_payment' THEN
    SELECT status, journal_id INTO v_doc_status, v_doc_journal FROM bmk.ap_payments
     WHERE tenant_id=p_t AND company_id=p_c AND id=r.source_id FOR UPDATE;
    IF v_doc_status='POSTED' AND v_doc_journal=r.journal_id THEN RETURN; END IF;
    IF v_doc_status IS DISTINCT FROM 'DRAFT' THEN
      RAISE EXCEPTION 'Payment is no longer a draft; governed posting cannot apply'
        USING ERRCODE='22023';
    END IF;
    FOR x IN SELECT * FROM jsonb_array_elements(coalesce(r.source_payload->'allocations','[]'::jsonb)) LOOP
      v_alloc:=(x->>'amount')::numeric;
      IF v_alloc<=0 OR NOT EXISTS (
          SELECT 1 FROM bmk.ap_invoices i
           WHERE i.tenant_id=p_t AND i.company_id=p_c AND i.id=(x->>'invoice_id')::uuid
             AND i.supplier_id=(r.source_payload->>'partner_id')::uuid
             AND i.status='POSTED' AND (i.total-i.paid_amount)>=v_alloc) THEN
        RAISE EXCEPTION 'Allocation no longer fits invoice outstanding; posting refused'
          USING ERRCODE='22023';
      END IF;
      UPDATE bmk.ap_invoices SET paid_amount=paid_amount+v_alloc
       WHERE tenant_id=p_t AND company_id=p_c AND id=(x->>'invoice_id')::uuid;
    END LOOP;
    UPDATE bmk.ap_payments SET status='POSTED', journal_id=r.journal_id
     WHERE tenant_id=p_t AND company_id=p_c AND id=r.source_id;
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION bmk.apply_governed_source(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_generate_ar_receipt_request(
  t uuid, c uuid, b uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,b,'treasury.manage');
        r bmk.ar_receipts%ROWTYPE; v_cash_gl uuid; v_control uuid; v_period uuid;
        v_allocations jsonb; v_alloc_total numeric; v_existing uuid;
        v_result jsonb; v_request uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Treasury maker access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'ar');
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO r FROM bmk.ar_receipts
   WHERE tenant_id=t AND company_id=c AND id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Receipt not found' USING ERRCODE='42501'; END IF;
  IF r.status<>'DRAFT' THEN
    RAISE EXCEPTION 'Only draft receipts can be submitted for posting' USING ERRCODE='22023';
  END IF;
  IF b IS NOT NULL AND r.branch_id IS NOT NULL AND r.branch_id<>b THEN
    RAISE EXCEPTION 'Receipt belongs to another branch' USING ERRCODE='42501';
  END IF;
  IF r.amount<=0 THEN RAISE EXCEPTION 'Receipt amount must be positive' USING ERRCODE='22023'; END IF;
  SELECT id INTO v_existing FROM bmk.governed_posting_requests
   WHERE tenant_id=t AND company_id=c AND source_type='ar_receipt' AND source_id=p_id
     AND status IN ('SUBMITTED','APPROVED','POSTED');
  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'An active governed posting request already exists for this receipt'
      USING ERRCODE='22023';
  END IF;
  SELECT gl_account_id INTO v_cash_gl FROM bmk.cash_accounts
   WHERE tenant_id=t AND company_id=c AND id=r.cash_account_id AND active;
  IF v_cash_gl IS NULL THEN
    RAISE EXCEPTION 'Cash account has no GL account' USING ERRCODE='22023';
  END IF;
  SELECT receivable_account_id INTO v_control FROM bmk.customers
   WHERE tenant_id=t AND company_id=c AND id=r.customer_id;
  IF v_control IS NULL THEN
    RAISE EXCEPTION 'Customer has no receivable control account' USING ERRCODE='22023';
  END IF;
  SELECT f.id INTO v_period FROM bmk.fiscal_periods f
    JOIN bmk.fiscal_years y ON (y.tenant_id,y.company_id,y.id)=(f.tenant_id,f.company_id,f.fiscal_year_id)
   WHERE f.tenant_id=t AND f.company_id=c AND f.is_open AND NOT y.closed
     AND r.receipt_date BETWEEN f.starts_on AND f.ends_on
   ORDER BY f.starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN
    RAISE EXCEPTION 'No open fiscal period containing the receipt date' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('invoice_id',a.invoice_id,'amount',a.amount::text)
                            ORDER BY a.invoice_id),'[]'::jsonb),
         coalesce(sum(a.amount),0)
    INTO v_allocations, v_alloc_total
    FROM bmk.ar_receipt_allocations a
   WHERE a.tenant_id=t AND a.company_id=c AND a.receipt_id=r.id;
  IF v_alloc_total>r.amount THEN
    RAISE EXCEPTION 'Allocations exceed receipt amount' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
      SELECT 1 FROM bmk.ar_receipt_allocations a
       WHERE a.tenant_id=t AND a.company_id=c AND a.receipt_id=r.id
         AND (a.amount<=0 OR NOT EXISTS (
           SELECT 1 FROM bmk.ar_invoices i
            WHERE i.tenant_id=t AND i.company_id=c AND i.id=a.invoice_id
              AND i.customer_id=r.customer_id AND i.status='POSTED'
              AND (i.total-i.paid_amount)>=a.amount))) THEN
    RAISE EXCEPTION 'Allocation exceeds invoice outstanding or invalid invoice'
      USING ERRCODE='22023';
  END IF;
  v_result:=public.bmk_request_governed_posting(t,c,'treasury_receipt',v_period,r.receipt_date,
    'AR receipt '||r.receipt_number,
    jsonb_build_array(
      jsonb_build_object('account_id',v_cash_gl,'debit',r.amount,'credit',0),
      jsonb_build_object('account_id',v_control,'debit',0,'credit',r.amount)));
  v_request:=(v_result->>'request_id')::uuid;
  UPDATE bmk.governed_posting_requests
     SET source_type='ar_receipt',source_id=p_id,
         source_payload=jsonb_build_object('partner_id',r.customer_id,
           'number',r.receipt_number,'amount',r.amount::text,
           'allocated',v_alloc_total::text,'on_account',(r.amount-v_alloc_total)::text,
           'allocations',v_allocations)
   WHERE id=v_request;
  IF v_result->>'status'='POSTED' THEN
    PERFORM bmk.apply_governed_source(t,c,v_request);
  END IF;
  RETURN v_result||jsonb_build_object('receipt_id',p_id,'number',r.receipt_number,
    'allocated',v_alloc_total::text,'on_account',(r.amount-v_alloc_total)::text);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_generate_ar_receipt_request(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_generate_ar_receipt_request(uuid,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_generate_ap_payment_request(
  t uuid, c uuid, b uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,b,'treasury.manage');
        r bmk.ap_payments%ROWTYPE; v_cash_gl uuid; v_control uuid; v_period uuid;
        v_allocations jsonb; v_alloc_total numeric; v_existing uuid;
        v_result jsonb; v_request uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Treasury maker access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'ap');
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO r FROM bmk.ap_payments
   WHERE tenant_id=t AND company_id=c AND id=p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found' USING ERRCODE='42501'; END IF;
  IF r.status<>'DRAFT' THEN
    RAISE EXCEPTION 'Only draft payments can be submitted for posting' USING ERRCODE='22023';
  END IF;
  IF b IS NOT NULL AND r.branch_id IS NOT NULL AND r.branch_id<>b THEN
    RAISE EXCEPTION 'Payment belongs to another branch' USING ERRCODE='42501';
  END IF;
  IF r.amount<=0 THEN RAISE EXCEPTION 'Payment amount must be positive' USING ERRCODE='22023'; END IF;
  SELECT id INTO v_existing FROM bmk.governed_posting_requests
   WHERE tenant_id=t AND company_id=c AND source_type='ap_payment' AND source_id=p_id
     AND status IN ('SUBMITTED','APPROVED','POSTED');
  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'An active governed posting request already exists for this payment'
      USING ERRCODE='22023';
  END IF;
  SELECT gl_account_id INTO v_cash_gl FROM bmk.cash_accounts
   WHERE tenant_id=t AND company_id=c AND id=r.cash_account_id AND active;
  IF v_cash_gl IS NULL THEN
    RAISE EXCEPTION 'Cash account has no GL account' USING ERRCODE='22023';
  END IF;
  SELECT payable_account_id INTO v_control FROM bmk.suppliers
   WHERE tenant_id=t AND company_id=c AND id=r.supplier_id;
  IF v_control IS NULL THEN
    RAISE EXCEPTION 'Supplier has no payable control account' USING ERRCODE='22023';
  END IF;
  SELECT f.id INTO v_period FROM bmk.fiscal_periods f
    JOIN bmk.fiscal_years y ON (y.tenant_id,y.company_id,y.id)=(f.tenant_id,f.company_id,f.fiscal_year_id)
   WHERE f.tenant_id=t AND f.company_id=c AND f.is_open AND NOT y.closed
     AND r.payment_date BETWEEN f.starts_on AND f.ends_on
   ORDER BY f.starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN
    RAISE EXCEPTION 'No open fiscal period containing the payment date' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('invoice_id',a.invoice_id,'amount',a.amount::text)
                            ORDER BY a.invoice_id),'[]'::jsonb),
         coalesce(sum(a.amount),0)
    INTO v_allocations, v_alloc_total
    FROM bmk.ap_payment_allocations a
   WHERE a.tenant_id=t AND a.company_id=c AND a.payment_id=r.id;
  IF v_alloc_total>r.amount THEN
    RAISE EXCEPTION 'Allocations exceed payment amount' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
      SELECT 1 FROM bmk.ap_payment_allocations a
       WHERE a.tenant_id=t AND a.company_id=c AND a.payment_id=r.id
         AND (a.amount<=0 OR NOT EXISTS (
           SELECT 1 FROM bmk.ap_invoices i
            WHERE i.tenant_id=t AND i.company_id=c AND i.id=a.invoice_id
              AND i.supplier_id=r.supplier_id AND i.status='POSTED'
              AND (i.total-i.paid_amount)>=a.amount))) THEN
    RAISE EXCEPTION 'Allocation exceeds invoice outstanding or invalid invoice'
      USING ERRCODE='22023';
  END IF;
  v_result:=public.bmk_request_governed_posting(t,c,'treasury_payment',v_period,r.payment_date,
    'AP payment '||r.payment_number,
    jsonb_build_array(
      jsonb_build_object('account_id',v_control,'debit',r.amount,'credit',0),
      jsonb_build_object('account_id',v_cash_gl,'debit',0,'credit',r.amount)));
  v_request:=(v_result->>'request_id')::uuid;
  UPDATE bmk.governed_posting_requests
     SET source_type='ap_payment',source_id=p_id,
         source_payload=jsonb_build_object('partner_id',r.supplier_id,
           'number',r.payment_number,'amount',r.amount::text,
           'allocated',v_alloc_total::text,'on_account',(r.amount-v_alloc_total)::text,
           'allocations',v_allocations)
   WHERE id=v_request;
  IF v_result->>'status'='POSTED' THEN
    PERFORM bmk.apply_governed_source(t,c,v_request);
  END IF;
  RETURN v_result||jsonb_build_object('payment_id',p_id,'number',r.payment_number,
    'allocated',v_alloc_total::text,'on_account',(r.amount-v_alloc_total)::text);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_generate_ap_payment_request(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_generate_ap_payment_request(uuid,uuid,uuid,uuid) TO authenticated;
