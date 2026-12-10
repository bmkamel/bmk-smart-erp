-- Accounts Payable on `bmk`: supplier invoices that post to the GL
-- (Dr expense lines, Dr tax, Cr payable control). Mirrors AR (0005).

INSERT INTO bmk.permissions(code) VALUES ('ap.read'),('ap.manage'),('ap.post') ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code, permission_code) VALUES
  ('company_admin','ap.read'),('company_admin','ap.manage'),('company_admin','ap.post'),
  ('system_admin','ap.read'),('system_admin','ap.manage'),('system_admin','ap.post'),
  ('group_admin','ap.read'),('ledger_reader','ap.read')
ON CONFLICT (role_code, permission_code) DO NOTHING;

CREATE TABLE IF NOT EXISTS bmk.ap_invoices (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid, supplier_id uuid NOT NULL,
  invoice_number text NOT NULL, invoice_date date NOT NULL,
  currency text, status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','POSTED','CANCELLED')),
  subtotal numeric(20,4) NOT NULL DEFAULT 0, tax_amount numeric(20,4) NOT NULL DEFAULT 0,
  total numeric(20,4) NOT NULL DEFAULT 0,
  tax_account_id uuid, journal_id uuid, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, supplier_id, invoice_number)
);
CREATE TABLE IF NOT EXISTS bmk.ap_invoice_lines (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  invoice_id uuid NOT NULL, line_no integer NOT NULL,
  account_id uuid NOT NULL, description text, amount numeric(20,4) NOT NULL DEFAULT 0,
  PRIMARY KEY (invoice_id, line_no)
);
ALTER TABLE bmk.ap_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.ap_invoice_lines ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bmk_ap_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'ap.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'ap.manage');
        v_poster uuid := bmk.journal_actor(t, c, b, 'ap.post');
BEGIN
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
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_ap_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_ap_workspace(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_ap_invoice(
  t uuid, c uuid, b uuid, p_id uuid, p_supplier_id uuid, p_number text, p_date date,
  p_currency text, p_tax_account_id uuid, p_tax_amount numeric, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, b, 'ap.manage'); v_id uuid; v_sub numeric; ln jsonb; v_n int := 0;
BEGIN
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
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_ap_invoice(uuid,uuid,uuid,uuid,uuid,text,date,text,uuid,numeric,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_ap_invoice(uuid,uuid,uuid,uuid,uuid,text,date,text,uuid,numeric,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_post_ap_invoice(t uuid, c uuid, b uuid, p_invoice_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, b, 'ap.post'); inv bmk.ap_invoices%rowtype;
        v_ap_acct uuid; v_period uuid; v_journal uuid; v_n int := 0; ln record;
BEGIN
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
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_ap_invoice(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_ap_invoice(uuid,uuid,uuid,uuid) TO authenticated;
