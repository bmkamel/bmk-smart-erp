-- Treasury on `bmk`: cash/bank accounts, customer receipts, supplier payments, with
-- GL posting (Dr cash / Cr receivable for receipts; Dr payable / Cr cash for payments)
-- and allocation to posted invoices (updates paid_amount). Closes the AR/AP money cycle.

INSERT INTO bmk.permissions(code) VALUES ('treasury.read'),('treasury.manage'),('treasury.post') ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code, permission_code) VALUES
  ('company_admin','treasury.read'),('company_admin','treasury.manage'),('company_admin','treasury.post'),
  ('system_admin','treasury.read'),('system_admin','treasury.manage'),('system_admin','treasury.post'),
  ('group_admin','treasury.read'),('ledger_reader','treasury.read')
ON CONFLICT (role_code, permission_code) DO NOTHING;

ALTER TABLE bmk.ar_invoices ADD COLUMN IF NOT EXISTS paid_amount numeric(20,4) NOT NULL DEFAULT 0;
ALTER TABLE bmk.ap_invoices ADD COLUMN IF NOT EXISTS paid_amount numeric(20,4) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS bmk.cash_accounts (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, gl_account_id uuid, currency text,
  active boolean NOT NULL DEFAULT true, UNIQUE (company_id, code)
);
CREATE TABLE IF NOT EXISTS bmk.ar_receipts (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid, customer_id uuid NOT NULL, receipt_number text NOT NULL, receipt_date date NOT NULL,
  cash_account_id uuid, currency text, amount numeric(20,4) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED')),
  journal_id uuid, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, receipt_number)
);
CREATE TABLE IF NOT EXISTS bmk.ar_receipt_allocations (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, receipt_id uuid NOT NULL,
  invoice_id uuid NOT NULL, amount numeric(20,4) NOT NULL DEFAULT 0, PRIMARY KEY (receipt_id, invoice_id)
);
CREATE TABLE IF NOT EXISTS bmk.ap_payments (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid, supplier_id uuid NOT NULL, payment_number text NOT NULL, payment_date date NOT NULL,
  cash_account_id uuid, currency text, amount numeric(20,4) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED')),
  journal_id uuid, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, payment_number)
);
CREATE TABLE IF NOT EXISTS bmk.ap_payment_allocations (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, payment_id uuid NOT NULL,
  invoice_id uuid NOT NULL, amount numeric(20,4) NOT NULL DEFAULT 0, PRIMARY KEY (payment_id, invoice_id)
);
ALTER TABLE bmk.cash_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.ar_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.ar_receipt_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.ap_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.ap_payment_allocations ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bmk_treasury_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'treasury.read');
        v_manage uuid := bmk.journal_actor(t,c,b,'treasury.manage');
        v_post uuid := bmk.journal_actor(t,c,b,'treasury.post');
BEGIN
  IF coalesce(v_read,v_manage,v_post) IS NULL THEN RAISE EXCEPTION 'Treasury access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manage IS NOT NULL, 'can_post', v_post IS NOT NULL,
    'cash_accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'gl_account_id',x.gl_account_id,'currency',x.currency) ORDER BY x.code)
      FROM bmk.cash_accounts x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb),
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name) ORDER BY x.code)
      FROM bmk.customers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name) ORDER BY x.code)
      FROM bmk.suppliers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'open_ar', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.invoice_number,'customer_id',i.customer_id,'outstanding',(i.total-i.paid_amount)::text) ORDER BY i.invoice_date)
      FROM bmk.ar_invoices i WHERE i.tenant_id=t AND i.company_id=c AND i.status='POSTED' AND i.total-i.paid_amount > 0), '[]'::jsonb),
    'open_ap', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.invoice_number,'supplier_id',i.supplier_id,'outstanding',(i.total-i.paid_amount)::text) ORDER BY i.invoice_date)
      FROM bmk.ap_invoices i WHERE i.tenant_id=t AND i.company_id=c AND i.status='POSTED' AND i.total-i.paid_amount > 0), '[]'::jsonb),
    'receipts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'number',r.receipt_number,'date',r.receipt_date,'customer_id',r.customer_id,'amount',r.amount::text,'status',r.status,'journal_id',r.journal_id) ORDER BY r.receipt_date DESC)
      FROM bmk.ar_receipts r WHERE r.tenant_id=t AND r.company_id=c), '[]'::jsonb),
    'payments', coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'number',p.payment_number,'date',p.payment_date,'supplier_id',p.supplier_id,'amount',p.amount::text,'status',p.status,'journal_id',p.journal_id) ORDER BY p.payment_date DESC)
      FROM bmk.ap_payments p WHERE p.tenant_id=t AND p.company_id=c), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_treasury_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_treasury_workspace(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_cash_account(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_gl_account_id uuid, p_currency text, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'treasury.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_gl_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_gl_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid account' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.cash_accounts(tenant_id,company_id,id,code,name,gl_account_id,currency,active)
      VALUES (t,c,gen_random_uuid(),p_code,p_name,p_gl_account_id,p_currency,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.cash_accounts SET code=p_code,name=p_name,gl_account_id=p_gl_account_id,currency=p_currency,active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'treasury.cash_account.save','cash_account',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_cash_account(uuid,uuid,uuid,text,text,uuid,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_cash_account(uuid,uuid,uuid,text,text,uuid,text,boolean) TO authenticated;

-- Receipt: allocations [{invoice_id, amount}].
CREATE OR REPLACE FUNCTION public.bmk_save_ar_receipt(t uuid, c uuid, b uuid, p_id uuid, p_customer_id uuid, p_number text, p_date date, p_cash_account_id uuid, p_currency text, p_amount numeric, p_allocations jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'treasury.manage'); v_id uuid; a jsonb; v_alloc numeric;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF coalesce(p_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be positive' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v_alloc FROM jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) x;
  IF v_alloc > p_amount THEN RAISE EXCEPTION 'Allocations exceed receipt amount' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.ar_receipts(tenant_id,company_id,id,branch_id,customer_id,receipt_number,receipt_date,cash_account_id,currency,amount,status,created_by)
      VALUES (t,c,gen_random_uuid(),b,p_customer_id,p_number,p_date,p_cash_account_id,p_currency,p_amount,'DRAFT',v_actor) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.ar_receipts SET customer_id=p_customer_id,receipt_number=p_number,receipt_date=p_date,cash_account_id=p_cash_account_id,currency=p_currency,amount=p_amount
      WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Draft receipt not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.ar_receipt_allocations WHERE tenant_id=t AND company_id=c AND receipt_id=v_id;
  END IF;
  FOR a IN SELECT * FROM jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) LOOP
    INSERT INTO bmk.ar_receipt_allocations(tenant_id,company_id,receipt_id,invoice_id,amount)
      VALUES (t,c,v_id,(a->>'invoice_id')::uuid,coalesce((a->>'amount')::numeric,0));
  END LOOP;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_ar_receipt(uuid,uuid,uuid,uuid,uuid,text,date,uuid,text,numeric,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_ar_receipt(uuid,uuid,uuid,uuid,uuid,text,date,uuid,text,numeric,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_post_ar_receipt(t uuid, c uuid, b uuid, p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'treasury.post'); r bmk.ar_receipts%rowtype;
        v_cash_gl uuid; v_ar uuid; v_period uuid; v_j uuid; al record;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO r FROM bmk.ar_receipts WHERE id=p_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Receipt not found' USING errcode='42501'; END IF;
  IF r.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only draft receipts can be posted' USING errcode='22023'; END IF;
  SELECT gl_account_id INTO v_cash_gl FROM bmk.cash_accounts WHERE id=r.cash_account_id AND tenant_id=t AND company_id=c;
  IF v_cash_gl IS NULL THEN RAISE EXCEPTION 'Cash account has no GL account' USING errcode='22023'; END IF;
  SELECT receivable_account_id INTO v_ar FROM bmk.customers WHERE id=r.customer_id AND tenant_id=t AND company_id=c;
  IF v_ar IS NULL THEN RAISE EXCEPTION 'Customer has no receivable control account' USING errcode='22023'; END IF;
  SELECT id INTO v_period FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND is_open AND r.receipt_date BETWEEN starts_on AND ends_on ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period' USING errcode='22023'; END IF;
  -- validate + apply allocations
  FOR al IN SELECT a.invoice_id, a.amount FROM bmk.ar_receipt_allocations a WHERE a.tenant_id=t AND a.company_id=c AND a.receipt_id=r.id LOOP
    PERFORM 1 FROM bmk.ar_invoices i WHERE i.id=al.invoice_id AND i.tenant_id=t AND i.company_id=c AND i.customer_id=r.customer_id AND i.status='POSTED' AND (i.total-i.paid_amount) >= al.amount;
    IF NOT FOUND THEN RAISE EXCEPTION 'Allocation exceeds invoice outstanding or invalid invoice' USING errcode='22023'; END IF;
    UPDATE bmk.ar_invoices SET paid_amount = paid_amount + al.amount WHERE id=al.invoice_id;
  END LOOP;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),b,v_period,r.receipt_date,'AR receipt '||r.receipt_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_j;
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
    (t,c,v_j,1,v_cash_gl,r.amount,0),(t,c,v_j,2,v_ar,0,r.amount);
  UPDATE bmk.ar_receipts SET status='POSTED', journal_id=v_j WHERE id=r.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'treasury.ar_receipt.post','ar_receipt',r.id,gen_random_uuid(),now());
  RETURN v_j;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_ar_receipt(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_ar_receipt(uuid,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_ap_payment(t uuid, c uuid, b uuid, p_id uuid, p_supplier_id uuid, p_number text, p_date date, p_cash_account_id uuid, p_currency text, p_amount numeric, p_allocations jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'treasury.manage'); v_id uuid; a jsonb; v_alloc numeric;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF coalesce(p_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be positive' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v_alloc FROM jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) x;
  IF v_alloc > p_amount THEN RAISE EXCEPTION 'Allocations exceed payment amount' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.ap_payments(tenant_id,company_id,id,branch_id,supplier_id,payment_number,payment_date,cash_account_id,currency,amount,status,created_by)
      VALUES (t,c,gen_random_uuid(),b,p_supplier_id,p_number,p_date,p_cash_account_id,p_currency,p_amount,'DRAFT',v_actor) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.ap_payments SET supplier_id=p_supplier_id,payment_number=p_number,payment_date=p_date,cash_account_id=p_cash_account_id,currency=p_currency,amount=p_amount
      WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Draft payment not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.ap_payment_allocations WHERE tenant_id=t AND company_id=c AND payment_id=v_id;
  END IF;
  FOR a IN SELECT * FROM jsonb_array_elements(coalesce(p_allocations,'[]'::jsonb)) LOOP
    INSERT INTO bmk.ap_payment_allocations(tenant_id,company_id,payment_id,invoice_id,amount)
      VALUES (t,c,v_id,(a->>'invoice_id')::uuid,coalesce((a->>'amount')::numeric,0));
  END LOOP;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_ap_payment(uuid,uuid,uuid,uuid,uuid,text,date,uuid,text,numeric,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_ap_payment(uuid,uuid,uuid,uuid,uuid,text,date,uuid,text,numeric,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_post_ap_payment(t uuid, c uuid, b uuid, p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'treasury.post'); p bmk.ap_payments%rowtype;
        v_cash_gl uuid; v_ap uuid; v_period uuid; v_j uuid; al record;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO p FROM bmk.ap_payments WHERE id=p_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Payment not found' USING errcode='42501'; END IF;
  IF p.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only draft payments can be posted' USING errcode='22023'; END IF;
  SELECT gl_account_id INTO v_cash_gl FROM bmk.cash_accounts WHERE id=p.cash_account_id AND tenant_id=t AND company_id=c;
  IF v_cash_gl IS NULL THEN RAISE EXCEPTION 'Cash account has no GL account' USING errcode='22023'; END IF;
  SELECT payable_account_id INTO v_ap FROM bmk.suppliers WHERE id=p.supplier_id AND tenant_id=t AND company_id=c;
  IF v_ap IS NULL THEN RAISE EXCEPTION 'Supplier has no payable control account' USING errcode='22023'; END IF;
  SELECT id INTO v_period FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND is_open AND p.payment_date BETWEEN starts_on AND ends_on ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period' USING errcode='22023'; END IF;
  FOR al IN SELECT a.invoice_id, a.amount FROM bmk.ap_payment_allocations a WHERE a.tenant_id=t AND a.company_id=c AND a.payment_id=p.id LOOP
    PERFORM 1 FROM bmk.ap_invoices i WHERE i.id=al.invoice_id AND i.tenant_id=t AND i.company_id=c AND i.supplier_id=p.supplier_id AND i.status='POSTED' AND (i.total-i.paid_amount) >= al.amount;
    IF NOT FOUND THEN RAISE EXCEPTION 'Allocation exceeds invoice outstanding or invalid invoice' USING errcode='22023'; END IF;
    UPDATE bmk.ap_invoices SET paid_amount = paid_amount + al.amount WHERE id=al.invoice_id;
  END LOOP;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),b,v_period,p.payment_date,'AP payment '||p.payment_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_j;
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
    (t,c,v_j,1,v_ap,p.amount,0),(t,c,v_j,2,v_cash_gl,0,p.amount);
  UPDATE bmk.ap_payments SET status='POSTED', journal_id=v_j WHERE id=p.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'treasury.ap_payment.post','ap_payment',p.id,gen_random_uuid(),now());
  RETURN v_j;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_ap_payment(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_ap_payment(uuid,uuid,uuid,uuid) TO authenticated;
