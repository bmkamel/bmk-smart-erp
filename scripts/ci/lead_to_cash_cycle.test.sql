-- Lead-to-Cash integration regression: sales order -> delivery -> AR invoice -> receipt -> GL.
-- Runs only in the disposable PostgreSQL replay fixture and rolls all synthetic data back.
\set ON_ERROR_STOP on
BEGIN;
DO $test$
DECLARE
  t uuid:=gen_random_uuid(); t_other uuid:=gen_random_uuid(); g uuid:=gen_random_uuid();
  c uuid:=gen_random_uuid(); c_other uuid:=gen_random_uuid(); b uuid:=gen_random_uuid();
  auth_actor uuid:=gen_random_uuid(); actor uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); period_id uuid:=gen_random_uuid();
  ar_account uuid:=gen_random_uuid(); cash_gl uuid:=gen_random_uuid(); revenue uuid:=gen_random_uuid();
  customer uuid:=gen_random_uuid(); service_item uuid:=gen_random_uuid(); cash_account uuid;
  so uuid; so_line uuid; invoice uuid; invoice_journal uuid; receipt uuid; receipt_journal uuid;
  excess_receipt uuid; denied boolean; n integer; ar_net numeric; cash_net numeric; revenue_net numeric;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES
    (t,'LTC-'||t::text,'Lead to cash test'),(t_other,'LTC-OTHER-'||t_other::text,'Other tenant');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES(t,g,'G','Sales group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t,c,g,'C','Sales company','AED'),(t_other,c_other,NULL,'OTHER','Other company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES(t,c,b,'B','Sales branch');

  INSERT INTO auth.users(id,email) VALUES(auth_actor,'ltc-'||auth_actor::text||'@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES(actor,'Lead-to-Cash actor');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(auth_actor,actor);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(t,actor,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id)
    VALUES(t,actor,'company_admin',c),(t,actor,'ledger_reader',c),(t,actor,'journal_poster',c);

  INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side,open_item_managed)
    VALUES(t,c,ar_account,'1100','Accounts receivable',true,true,'ASSET','D',true),
          (t,c,cash_gl,'1000','Cash at bank',true,true,'ASSET','D',false),
          (t,c,revenue,'4000','Service revenue',true,true,'REVENUE','C',false);
  INSERT INTO bmk.customers(tenant_id,company_id,id,code,name,receivable_account_id,currency)
    VALUES(t,c,customer,'C-1','Lead-to-Cash customer',ar_account,'AED');
  INSERT INTO bmk.items(tenant_id,company_id,id,sku,name,item_type,tracked,revenue_account_id)
    VALUES(t,c,service_item,'SVC-1','Consulting service','SERVICE',false,revenue);
  INSERT INTO bmk.tenant_subscriptions(tenant_id,starts_on,ends_on,status)
    VALUES(t,current_date-1,current_date+30,'ACTIVE');
  INSERT INTO bmk.tenant_module_subscriptions(tenant_id,module_code,enabled)
    VALUES(t,'gl',true),(t,'sales',true),(t,'ar',true),(t,'treasury',true);
  INSERT INTO bmk.company_module_activations(tenant_id,company_id,module_code,enabled)
    VALUES(t,c,'gl',true),(t,c,'sales',true),(t,c,'ar',true),(t,c,'treasury',true);

  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'FY-LTC',make_date(extract(year FROM current_date)::int,1,1),
      make_date(extract(year FROM current_date)::int,12,31),false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,period_id,fy,'OPEN',make_date(extract(year FROM current_date)::int,1,1),
      make_date(extract(year FROM current_date)::int,12,31),true);

  PERFORM set_config('test.uid',auth_actor::text,true);
  so:=public.bmk_save_so(t,c,b,NULL,customer,'LTC-SO',current_date,'AED',NULL,
    jsonb_build_array(jsonb_build_object('item_id',service_item,'description','Consulting',
      'quantity',2,'unit_price',50,'revenue_account_id',revenue)));
  PERFORM public.bmk_confirm_so(t,c,b,so);
  SELECT id INTO so_line FROM bmk.sales_order_lines WHERE tenant_id=t AND company_id=c AND so_id=so;
  PERFORM public.bmk_deliver_so(t,c,b,so,current_date,NULL,
    jsonb_build_array(jsonb_build_object('so_line_id',so_line,'quantity',2,'warehouse_id',NULL)));
  invoice:=public.bmk_invoice_so(t,c,b,so,'LTC-INV',current_date,NULL,0,
    jsonb_build_array(jsonb_build_object('so_line_id',so_line,'quantity',2,'amount',100)));
  SELECT journal_id INTO invoice_journal FROM bmk.ar_invoices
    WHERE tenant_id=t AND company_id=c AND id=invoice AND status='POSTED';
  IF invoice_journal IS NULL THEN RAISE EXCEPTION 'Sales invoice did not post to AR'; END IF;

  cash_account:=public.bmk_save_cash_account(t,c,NULL,'LTC-CASH','Lead-to-Cash bank',cash_gl,'AED',true);
  receipt:=public.bmk_save_ar_receipt(t,c,b,NULL,customer,'LTC-RCPT',current_date,cash_account,'AED',100,
    jsonb_build_array(jsonb_build_object('invoice_id',invoice,'amount',100)));
  receipt_journal:=public.bmk_post_ar_receipt(t,c,b,receipt);

  SELECT count(*) INTO n FROM bmk.journal_entries
    WHERE tenant_id=t AND company_id=c AND id IN (invoice_journal,receipt_journal) AND status='POSTED';
  IF n<>2 THEN RAISE EXCEPTION 'Invoice and receipt journal chain is incomplete'; END IF;
  SELECT sum(jl.debit-jl.credit) INTO ar_net FROM bmk.journal_lines jl
    WHERE jl.tenant_id=t AND jl.company_id=c AND jl.account_id=ar_account
      AND jl.journal_id IN (invoice_journal,receipt_journal);
  SELECT sum(jl.debit-jl.credit) INTO cash_net FROM bmk.journal_lines jl
    WHERE jl.tenant_id=t AND jl.company_id=c AND jl.account_id=cash_gl AND jl.journal_id=receipt_journal;
  SELECT sum(jl.debit-jl.credit) INTO revenue_net FROM bmk.journal_lines jl
    WHERE jl.tenant_id=t AND jl.company_id=c AND jl.account_id=revenue AND jl.journal_id=invoice_journal;
  IF ar_net IS DISTINCT FROM 0 OR cash_net IS DISTINCT FROM 100 OR revenue_net IS DISTINCT FROM -100 THEN
    RAISE EXCEPTION 'Lead-to-Cash subledger does not reconcile to GL: AR %, cash %, revenue %',ar_net,cash_net,revenue_net;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.ar_invoices WHERE tenant_id=t AND company_id=c AND id=invoice
      AND status='POSTED' AND total=100 AND paid_amount=100)
    OR NOT EXISTS (SELECT 1 FROM bmk.ar_receipts WHERE tenant_id=t AND company_id=c AND id=receipt
      AND status='POSTED' AND journal_id=receipt_journal)
    OR NOT EXISTS (SELECT 1 FROM bmk.sales_orders WHERE tenant_id=t AND company_id=c AND id=so
      AND status='INVOICED')
    THEN RAISE EXCEPTION 'Source-document states or paid amount did not advance with the posting chain'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.audit_events WHERE tenant_id=t AND company_id=c
      AND action='ar.invoice.post' AND entity_id=invoice)
    OR NOT EXISTS (SELECT 1 FROM bmk.audit_events WHERE tenant_id=t AND company_id=c
      AND action='treasury.ar_receipt.post' AND entity_id=receipt)
    THEN RAISE EXCEPTION 'Source-to-cash audit links are missing'; END IF;

  denied:=false;
  BEGIN PERFORM public.bmk_post_ar_receipt(t,c,b,receipt);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Posted AR receipt was posted twice'; END IF;

  denied:=false;
  BEGIN PERFORM public.bmk_save_ar_receipt(t,c,b,NULL,customer,'LTC-OVER',current_date,cash_account,'AED',100,
    jsonb_build_array(jsonb_build_object('invoice_id',invoice,'amount',101)));
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Receipt allocations above the receipt total were accepted'; END IF;

  excess_receipt:=public.bmk_save_ar_receipt(t,c,b,NULL,customer,'LTC-OUTSTANDING',current_date,cash_account,'AED',1,
    jsonb_build_array(jsonb_build_object('invoice_id',invoice,'amount',1)));
  denied:=false;
  BEGIN PERFORM public.bmk_post_ar_receipt(t,c,b,excess_receipt);
    EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Receipt allocation beyond invoice outstanding was accepted'; END IF;

  denied:=false;
  BEGIN PERFORM public.bmk_treasury_workspace(t_other,c_other,NULL);
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant treasury workspace read was accepted'; END IF;

  SELECT count(*) INTO n FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c;
  IF n<>2 THEN RAISE EXCEPTION 'Rejected receipt attempts created extra journals'; END IF;
  SELECT paid_amount INTO ar_net FROM bmk.ar_invoices WHERE tenant_id=t AND company_id=c AND id=invoice;
  IF ar_net IS DISTINCT FROM 100 THEN RAISE EXCEPTION 'Rejected receipt changed invoice paid amount'; END IF;
  RAISE NOTICE 'PASS: Lead-to-Cash order, delivery, AR invoice, receipt, GL tie, duplicate/outstanding rejection and tenant scope';
END $test$;
ROLLBACK;
