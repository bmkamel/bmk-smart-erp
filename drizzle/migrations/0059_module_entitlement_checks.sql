CREATE OR REPLACE FUNCTION public.bmk_allocation_workspace(t uuid, c uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'rules', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'name',r.name,'source_account_id',r.source_account_id,'source_cost_center_id',r.source_cost_center_id,'active',r.active,
        'targets', coalesce((SELECT jsonb_agg(jsonb_build_object('target_cost_center_id',g.target_cost_center_id,'pct',g.pct::text) ORDER BY g.target_cost_center_id) FROM bmk.allocation_targets g WHERE g.rule_id=r.id),'[]'::jsonb)) ORDER BY r.code) FROM bmk.allocation_rules r WHERE r.tenant_id=t AND r.company_id=c), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_ap_workspace(t uuid, c uuid, b uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'ap.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'ap.manage');
        v_poster uuid := bmk.journal_actor(t, c, b, 'ap.post');
BEGIN
  PERFORM bmk.require_module(t,c,'ap');
  IF coalesce(v_reader, v_manager, v_poster) IS NULL THEN RAISE EXCEPTION 'AP access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL, 'can_post', v_poster IS NOT NULL,
    'invoices', coalesce((SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object('lines',(
        SELECT coalesce(jsonb_agg(jsonb_build_object('line_no',l.line_no,'account_id',l.account_id,'description',l.description,'amount',l.amount::text) ORDER BY l.line_no),'[]'::jsonb)
        FROM bmk.ap_invoice_lines l WHERE l.tenant_id=t AND l.company_id=c AND l.invoice_id=i.id))
      ORDER BY i.invoice_date DESC, i.invoice_number DESC)
      FROM (SELECT id, invoice_number, invoice_date, supplier_id, currency, status, subtotal::text, tax_amount::text, total::text, tax_account_id, journal_id
            FROM bmk.ap_invoices WHERE tenant_id=t AND company_id=c) i), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'payable_account_id',x.payable_account_id) ORDER BY x.code)
      FROM bmk.suppliers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_ar_workspace(t uuid, c uuid, b uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'ar.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'ar.manage');
        v_poster uuid := bmk.journal_actor(t, c, b, 'ar.post');
BEGIN
  PERFORM bmk.require_module(t,c,'ar');
  IF coalesce(v_reader, v_manager, v_poster) IS NULL THEN RAISE EXCEPTION 'AR access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL, 'can_post', v_poster IS NOT NULL,
    'invoices', coalesce((SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object('lines',(
        SELECT coalesce(jsonb_agg(jsonb_build_object('line_no',l.line_no,'account_id',l.account_id,'description',l.description,'amount',l.amount::text) ORDER BY l.line_no),'[]'::jsonb)
        FROM bmk.ar_invoice_lines l WHERE l.tenant_id=t AND l.company_id=c AND l.invoice_id=i.id))
      ORDER BY i.invoice_date DESC, i.invoice_number DESC)
      FROM (SELECT id, invoice_number, invoice_date, customer_id, currency, status, subtotal::text, tax_amount::text, total::text, tax_account_id, journal_id
            FROM bmk.ar_invoices WHERE tenant_id=t AND company_id=c) i), '[]'::jsonb),
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'receivable_account_id',x.receivable_account_id) ORDER BY x.code)
      FROM bmk.customers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_budget_workspace(t uuid, c uuid, p_fiscal_year_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'budgets', coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'code',b.code,'name',b.name,
        'fiscal_year_id',b.fiscal_year_id,'status',b.status,'version',b.version) ORDER BY b.code)
      FROM bmk.budgets b WHERE b.tenant_id=t AND b.company_id=c
        AND (p_fiscal_year_id IS NULL OR b.fiscal_year_id=p_fiscal_year_id)), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name,'category',a.account_category) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active
        AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',fp.id,'code',fp.code,'starts_on',fp.starts_on,'ends_on',fp.ends_on) ORDER BY fp.starts_on)
      FROM bmk.fiscal_periods fp WHERE fp.tenant_id=t AND fp.company_id=c AND (p_fiscal_year_id IS NULL OR fp.fiscal_year_id=p_fiscal_year_id)), '[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_confirm_so(t uuid, c uuid, b uuid, p_so uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ar.manage'); v_id uuid;
BEGIN
  PERFORM bmk.require_module(t,c,'sales');
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN
    RAISE EXCEPTION 'Access denied' USING errcode='42501';
  END IF;
  PERFORM bmk.require_module(t,c,'sales');
  UPDATE bmk.sales_orders SET status='CONFIRMED'
    WHERE id=p_so AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'SO not found or not in DRAFT' USING errcode='22023'; END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_leases_workspace(t uuid, c uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  PERFORM bmk.require_module(t,c,'fixed_assets');
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'leases', coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'code',l.code,'display_code',l.display_code,'name',l.name,'lessor',l.lessor,'commencement_date',l.commencement_date,'term_months',l.term_months,'payment_amount',l.payment_amount::text,'annual_rate',l.annual_rate::text,'rou_asset',l.rou_asset::text,'lease_liability',l.lease_liability::text,'status',l.status,'posted_periods',(SELECT count(*) FROM bmk.lease_postings p WHERE p.lease_id=l.id),'total_periods',(SELECT count(*) FROM bmk.lease_schedule sc WHERE sc.lease_id=l.id)) ORDER BY l.code) FROM bmk.leases l WHERE l.tenant_id=t AND l.company_id=c), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_post_ap_invoice(t uuid, c uuid, b uuid, p_invoice_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t, c, b, 'ap.post'); inv bmk.ap_invoices%rowtype;
        v_ap_acct uuid; v_period uuid; v_journal uuid; v_n int := 0; ln record;
BEGIN
  PERFORM bmk.require_module(t,c,'ap');
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO inv FROM bmk.ap_invoices WHERE id=p_invoice_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF inv.id IS NULL THEN RAISE EXCEPTION 'Invoice not found' USING errcode='42501'; END IF;
  IF inv.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only draft invoices can be posted' USING errcode='22023'; END IF;

  SELECT payable_account_id INTO v_ap_acct FROM bmk.suppliers WHERE id=inv.supplier_id AND tenant_id=t AND company_id=c;
  IF v_ap_acct IS NULL THEN RAISE EXCEPTION 'Supplier has no payable control account' USING errcode='22023'; END IF;
  IF inv.tax_amount > 0 AND inv.tax_account_id IS NULL THEN RAISE EXCEPTION 'Tax account required when tax amount is set' USING errcode='22023'; END IF;

  SELECT id INTO v_period FROM bmk.fiscal_periods
    WHERE tenant_id=t AND company_id=c AND is_open AND inv.invoice_date BETWEEN starts_on AND ends_on
    ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period for the invoice date' USING errcode='22023'; END IF;

  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),b,v_period,inv.invoice_date,'AP invoice '||inv.invoice_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now())
    RETURNING id INTO v_journal;

  -- Dr expense lines
  FOR ln IN SELECT account_id, amount FROM bmk.ap_invoice_lines WHERE tenant_id=t AND company_id=c AND invoice_id=inv.id ORDER BY line_no LOOP
    v_n := v_n + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_journal,v_n,ln.account_id,ln.amount,0);
  END LOOP;
  -- Dr tax
  IF inv.tax_amount > 0 THEN
    v_n := v_n + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_journal,v_n,inv.tax_account_id,inv.tax_amount,0);
  END IF;
  -- Cr payable control (total)
  v_n := v_n + 1;
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES (t,c,v_journal,v_n,v_ap_acct,0,inv.total);

  UPDATE bmk.ap_invoices SET status='POSTED', journal_id=v_journal WHERE id=inv.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'ap.invoice.post','ap_invoice',inv.id,gen_random_uuid(),now());
  RETURN v_journal;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_post_ap_payment(t uuid, c uuid, b uuid, p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'treasury.post'); p bmk.ap_payments%rowtype;
        v_cash_gl uuid; v_ap uuid; v_period uuid; v_j uuid; al record;
BEGIN
  PERFORM bmk.require_module(t,c,'treasury');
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
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_post_ar_invoice(t uuid, c uuid, b uuid, p_invoice_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t, c, b, 'ar.post'); inv bmk.ar_invoices%rowtype;
        v_ar_acct uuid; v_period uuid; v_journal uuid; v_n int := 0; ln record;
BEGIN
  PERFORM bmk.require_module(t,c,'ar');
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO inv FROM bmk.ar_invoices WHERE id=p_invoice_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF inv.id IS NULL THEN RAISE EXCEPTION 'Invoice not found' USING errcode='42501'; END IF;
  IF inv.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only draft invoices can be posted' USING errcode='22023'; END IF;

  SELECT receivable_account_id INTO v_ar_acct FROM bmk.customers WHERE id=inv.customer_id AND tenant_id=t AND company_id=c;
  IF v_ar_acct IS NULL THEN RAISE EXCEPTION 'Customer has no receivable control account' USING errcode='22023'; END IF;
  IF inv.tax_amount > 0 AND inv.tax_account_id IS NULL THEN RAISE EXCEPTION 'Tax account required when tax amount is set' USING errcode='22023'; END IF;

  SELECT id INTO v_period FROM bmk.fiscal_periods
    WHERE tenant_id=t AND company_id=c AND is_open AND inv.invoice_date BETWEEN starts_on AND ends_on
    ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period for the invoice date' USING errcode='22023'; END IF;

  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),b,v_period,inv.invoice_date,'AR invoice '||inv.invoice_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now())
    RETURNING id INTO v_journal;

  -- Dr receivable control (total)
  v_n := v_n + 1;
  INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
    VALUES (t,c,v_journal,v_n,v_ar_acct,inv.total,0);
  -- Cr revenue lines
  FOR ln IN SELECT account_id, amount FROM bmk.ar_invoice_lines WHERE tenant_id=t AND company_id=c AND invoice_id=inv.id ORDER BY line_no LOOP
    v_n := v_n + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_journal,v_n,ln.account_id,0,ln.amount);
  END LOOP;
  -- Cr tax
  IF inv.tax_amount > 0 THEN
    v_n := v_n + 1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
      VALUES (t,c,v_journal,v_n,inv.tax_account_id,0,inv.tax_amount);
  END IF;

  UPDATE bmk.ar_invoices SET status='POSTED', journal_id=v_journal WHERE id=inv.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'ar.invoice.post','ar_invoice',inv.id,gen_random_uuid(),now());
  RETURN v_journal;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_post_ar_receipt(t uuid, c uuid, b uuid, p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'treasury.post'); r bmk.ar_receipts%rowtype;
        v_cash_gl uuid; v_ar uuid; v_period uuid; v_j uuid; al record;
BEGIN
  PERFORM bmk.require_module(t,c,'treasury');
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
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_recurring_workspace(t uuid, c uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'recurring', coalesce((SELECT jsonb_agg(jsonb_build_object('id',r.id,'code',r.code,'name',r.name,'frequency',r.frequency,'next_run',r.next_run,'active',r.active,'lines',jsonb_array_length(r.template),'runs',(SELECT count(*) FROM bmk.recurring_runs rr WHERE rr.recurring_id=r.id)) ORDER BY r.code) FROM bmk.recurring_journals r WHERE r.tenant_id=t AND r.company_id=c), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_ap_invoice(t uuid, c uuid, b uuid, p_id uuid, p_supplier_id uuid, p_number text, p_date date, p_currency text, p_tax_account_id uuid, p_tax_amount numeric, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t, c, b, 'ap.manage'); v_id uuid; v_sub numeric; ln jsonb; v_n int := 0;
BEGIN
  PERFORM bmk.require_module(t,c,'ap');
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) < 1 THEN
    RAISE EXCEPTION 'At least one line required' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v_sub FROM jsonb_array_elements(p_lines) x;
  IF v_sub <= 0 THEN RAISE EXCEPTION 'Invoice subtotal must be positive' USING errcode='22023'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO bmk.ap_invoices(tenant_id,company_id,id,branch_id,supplier_id,invoice_number,invoice_date,currency,status,subtotal,tax_amount,total,tax_account_id,created_by)
      VALUES (t,c,gen_random_uuid(),b,p_supplier_id,p_number,p_date,p_currency,'DRAFT',v_sub,coalesce(p_tax_amount,0),v_sub+coalesce(p_tax_amount,0),p_tax_account_id,v_actor)
      RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.ap_invoices SET supplier_id=p_supplier_id, invoice_number=p_number, invoice_date=p_date, currency=p_currency,
      subtotal=v_sub, tax_amount=coalesce(p_tax_amount,0), total=v_sub+coalesce(p_tax_amount,0), tax_account_id=p_tax_account_id
      WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Draft invoice not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.ap_invoice_lines WHERE tenant_id=t AND company_id=c AND invoice_id=v_id;
  END IF;

  FOR ln IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_n := v_n + 1;
    INSERT INTO bmk.ap_invoice_lines(tenant_id,company_id,invoice_id,line_no,account_id,description,amount)
      VALUES (t,c,v_id,v_n,(ln->>'account_id')::uuid,coalesce(ln->>'description',''),coalesce((ln->>'amount')::numeric,0));
  END LOOP;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_ap_payment(t uuid, c uuid, b uuid, p_id uuid, p_supplier_id uuid, p_number text, p_date date, p_cash_account_id uuid, p_currency text, p_amount numeric, p_allocations jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'treasury.manage'); v_id uuid; a jsonb; v_alloc numeric;
BEGIN
  PERFORM bmk.require_module(t,c,'treasury');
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
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_ar_invoice(t uuid, c uuid, b uuid, p_id uuid, p_customer_id uuid, p_number text, p_date date, p_currency text, p_tax_account_id uuid, p_tax_amount numeric, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t, c, b, 'ar.manage'); v_id uuid; v_sub numeric; ln jsonb; v_n int := 0;
BEGIN
  PERFORM bmk.require_module(t,c,'ar');
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) < 1 THEN
    RAISE EXCEPTION 'At least one line required' USING errcode='22023'; END IF;
  SELECT coalesce(sum((x->>'amount')::numeric),0) INTO v_sub FROM jsonb_array_elements(p_lines) x;
  IF v_sub <= 0 THEN RAISE EXCEPTION 'Invoice subtotal must be positive' USING errcode='22023'; END IF;

  IF p_id IS NULL THEN
    INSERT INTO bmk.ar_invoices(tenant_id,company_id,id,branch_id,customer_id,invoice_number,invoice_date,currency,status,subtotal,tax_amount,total,tax_account_id,created_by)
      VALUES (t,c,gen_random_uuid(),b,p_customer_id,p_number,p_date,p_currency,'DRAFT',v_sub,coalesce(p_tax_amount,0),v_sub+coalesce(p_tax_amount,0),p_tax_account_id,v_actor)
      RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.ar_invoices SET customer_id=p_customer_id, invoice_number=p_number, invoice_date=p_date, currency=p_currency,
      subtotal=v_sub, tax_amount=coalesce(p_tax_amount,0), total=v_sub+coalesce(p_tax_amount,0), tax_account_id=p_tax_account_id
      WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Draft invoice not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.ar_invoice_lines WHERE tenant_id=t AND company_id=c AND invoice_id=v_id;
  END IF;

  FOR ln IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_n := v_n + 1;
    INSERT INTO bmk.ar_invoice_lines(tenant_id,company_id,invoice_id,line_no,account_id,description,amount)
      VALUES (t,c,v_id,v_n,(ln->>'account_id')::uuid,coalesce(ln->>'description',''),coalesce((ln->>'amount')::numeric,0));
  END LOOP;
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_ar_receipt(t uuid, c uuid, b uuid, p_id uuid, p_customer_id uuid, p_number text, p_date date, p_cash_account_id uuid, p_currency text, p_amount numeric, p_allocations jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'treasury.manage'); v_id uuid; a jsonb; v_alloc numeric;
BEGIN
  PERFORM bmk.require_module(t,c,'treasury');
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
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_budget(t uuid, c uuid, p_id uuid, p_fiscal_year_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_ledger_id uuid, p_status text, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'masterdata.manage'); v_id uuid; ln jsonb;
BEGIN
  PERFORM bmk.require_module(t,c,'gl');
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN
    RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.fiscal_years WHERE id=p_fiscal_year_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Fiscal year not found' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.budgets(tenant_id,company_id,fiscal_year_id,code,name,ledger_id,status,created_by)
      VALUES (t,c,p_fiscal_year_id,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),
              p_ledger_id,coalesce(nullif(p_status,''),'DRAFT'),v_actor)
      RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.budgets SET fiscal_year_id=p_fiscal_year_id,code=p_code,
      name=coalesce(nullif(p_name,''),name),ledger_id=p_ledger_id,status=coalesce(nullif(p_status,''),status)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Budget not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.budget_lines WHERE budget_id=v_id;
  END IF;
  PERFORM bmk.set_translations(t,'budget',v_id,'name',
    jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  FOR ln IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    INSERT INTO bmk.budget_lines(tenant_id,company_id,budget_id,account_id,period_id,
                                 cost_center_id,profit_center_id,segment,amount)
      VALUES (t,c,v_id,(ln->>'account_id')::uuid, nullif(ln->>'period_id','')::uuid,
              nullif(ln->>'cost_center_id','')::uuid, nullif(ln->>'profit_center_id','')::uuid,
              nullif(ln->>'segment',''), coalesce((ln->>'amount')::numeric,0));
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,coalesce(v_actor,auth.uid()),'budget.save','budget',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_cash_account(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_gl_account_id uuid, p_currency text, p_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'treasury.manage'); v_id uuid;
BEGIN
  PERFORM bmk.require_module(t,c,'treasury');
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
END $function$;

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
END $function$;

CREATE OR REPLACE FUNCTION bmk.is_group_admin(p_uid uuid, t uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    JOIN bmk.tenant_memberships m ON m.user_id = ra.user_id AND m.tenant_id = ra.tenant_id AND m.active
    WHERE ui.auth_user_id = p_uid AND ra.tenant_id = t AND ra.role_code = 'group_admin'
  )
$function$;

-- Legacy demo tables are not used by the app; remove direct client access.
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.cash_accounts FROM anon, authenticated;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.fiscal_periods FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.bank_reconciliations FROM anon, authenticated;
