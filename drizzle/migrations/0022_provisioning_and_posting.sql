-- Provisioning + posting engine RPCs: real server-enforced capabilities that the
-- app calls. Provisioning runs SECURITY DEFINER (creates org + grants caller
-- access); ledger RPCs run SECURITY INVOKER so RLS + posting guards apply.

-- Onboard the caller: create tenant -> group -> company -> branch and grant the
-- caller system_admin + company scope. Returns the new company id.
CREATE FUNCTION public.provision_company(
  p_tenant_code text, p_tenant_name_en text, p_tenant_name_ar text,
  p_group_code text, p_group_name_en text, p_group_name_ar text,
  p_company_code text, p_company_name_en text, p_company_name_ar text,
  p_base_currency char(3),
  p_branch_code text, p_branch_name_en text, p_branch_name_ar text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_uid uuid := auth.uid(); v_tenant uuid; v_group uuid; v_company uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  INSERT INTO tenants(code, name_en, name_ar) VALUES (p_tenant_code, p_tenant_name_en, p_tenant_name_ar)
    RETURNING id INTO v_tenant;
  INSERT INTO groups(tenant_id, code, name_en, name_ar) VALUES (v_tenant, p_group_code, p_group_name_en, p_group_name_ar)
    RETURNING id INTO v_group;
  INSERT INTO companies(group_id, code, name_en, name_ar, base_currency)
    VALUES (v_group, p_company_code, p_company_name_en, p_company_name_ar, coalesce(p_base_currency,'AED'))
    RETURNING id INTO v_company;
  INSERT INTO branches(company_id, code, name_en, name_ar) VALUES (v_company, p_branch_code, p_branch_name_en, p_branch_name_ar);
  INSERT INTO user_roles(user_id, role) VALUES (v_uid, 'system_admin') ON CONFLICT (user_id, role) DO NOTHING;
  INSERT INTO user_company_scopes(user_id, company_id) VALUES (v_uid, v_company) ON CONFLICT DO NOTHING;
  RETURN v_company;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.provision_company(text,text,text,text,text,text,text,text,text,char,text,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.provision_company(text,text,text,text,text,text,text,text,text,char,text,text,text) TO authenticated;

-- Seed a standard starter chart of accounts for a company the caller can access.
CREATE FUNCTION public.seed_default_accounts(p_company_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_count int; r text[];
  parents constant text[][] := ARRAY[
    ARRAY['1000','Assets','الأصول','asset'],
    ARRAY['2000','Liabilities','الالتزامات','liability'],
    ARRAY['3000','Equity','حقوق الملكية','equity'],
    ARRAY['4000','Revenue','الإيرادات','revenue'],
    ARRAY['5000','Expenses','المصروفات','expense']];
  children constant text[][] := ARRAY[
    ARRAY['1100','Cash','النقدية','asset','1000'],
    ARRAY['1200','Accounts Receivable','العملاء','asset','1000'],
    ARRAY['1300','Inventory','المخزون','asset','1000'],
    ARRAY['2100','Accounts Payable','الموردون','liability','2000'],
    ARRAY['2300','VAT Payable','ضريبة القيمة المضافة','liability','2000'],
    ARRAY['3100','Share Capital','رأس المال','equity','3000'],
    ARRAY['3200','Retained Earnings','الأرباح المحتجزة','equity','3000'],
    ARRAY['4100','Sales Revenue','إيرادات المبيعات','revenue','4000'],
    ARRAY['5100','Cost of Goods Sold','تكلفة المبيعات','expense','5000'],
    ARRAY['5200','Salaries Expense','مصروف الرواتب','expense','5000'],
    ARRAY['5300','Rent Expense','مصروف الإيجار','expense','5000']];
BEGIN
  IF p_company_id NOT IN (SELECT public.user_company_ids()) THEN RAISE EXCEPTION 'No access to company'; END IF;
  IF EXISTS (SELECT 1 FROM accounts WHERE company_id = p_company_id) THEN RETURN 0; END IF;
  FOREACH r SLICE 1 IN ARRAY parents LOOP
    INSERT INTO accounts(company_id, code, name_en, name_ar, type, is_postable)
    VALUES (p_company_id, r[1], r[2], r[3], r[4]::public.account_type, false);
  END LOOP;
  FOREACH r SLICE 1 IN ARRAY children LOOP
    INSERT INTO accounts(company_id, parent_id, code, name_en, name_ar, type, is_postable)
    VALUES (p_company_id,
      (SELECT id FROM accounts WHERE company_id = p_company_id AND code = r[5]),
      r[1], r[2], r[3], r[4]::public.account_type, true);
  END LOOP;
  SELECT count(*) INTO v_count FROM accounts WHERE company_id = p_company_id;
  RETURN v_count;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.seed_default_accounts(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.seed_default_accounts(uuid) TO authenticated;

-- Create a draft journal entry with its lines atomically. Lines: jsonb array of
-- {account_id, debit, credit, description?, cost_center_id?, profit_center_id?, department_id?}.
CREATE FUNCTION public.create_journal_entry(
  p_company_id uuid, p_branch_id uuid, p_entry_date date, p_memo text, p_currency char(3), p_lines jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $fn$
DECLARE v_entry uuid; ln jsonb;
BEGIN
  INSERT INTO journal_entries(company_id, branch_id, entry_date, memo, currency, status)
    VALUES (p_company_id, p_branch_id, p_entry_date, coalesce(p_memo,''), coalesce(p_currency,'AED'), 'draft')
    RETURNING id INTO v_entry;
  FOR ln IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    INSERT INTO journal_lines(entry_id, account_id, description, debit, credit, cost_center_id, profit_center_id, department_id)
    VALUES (v_entry, (ln->>'account_id')::uuid, coalesce(ln->>'description',''),
      coalesce((ln->>'debit')::numeric,0), coalesce((ln->>'credit')::numeric,0),
      (ln->>'cost_center_id')::uuid, (ln->>'profit_center_id')::uuid, (ln->>'department_id')::uuid);
  END LOOP;
  RETURN v_entry;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.create_journal_entry(uuid,uuid,date,text,char,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_journal_entry(uuid,uuid,date,text,char,jsonb) TO authenticated;

-- Post a draft entry (the DB guard validates balance/period/accounts).
CREATE FUNCTION public.post_journal_entry(p_entry_id uuid)
RETURNS public.journal_entries LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $fn$
DECLARE v_row public.journal_entries;
BEGIN
  UPDATE journal_entries SET status = 'posted' WHERE id = p_entry_id RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'Entry not found or not accessible'; END IF;
  RETURN v_row;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.post_journal_entry(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.post_journal_entry(uuid) TO authenticated;

-- Reverse a posted entry: create a mirror entry (debit/credit swapped), post it,
-- and mark the original reversed.
CREATE FUNCTION public.reverse_journal_entry(p_entry_id uuid, p_date date)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $fn$
DECLARE v_src public.journal_entries; v_new uuid;
BEGIN
  SELECT * INTO v_src FROM journal_entries WHERE id = p_entry_id;
  IF v_src.id IS NULL THEN RAISE EXCEPTION 'Entry not found or not accessible'; END IF;
  IF v_src.status <> 'posted' THEN RAISE EXCEPTION 'Only posted entries can be reversed'; END IF;
  INSERT INTO journal_entries(company_id, branch_id, entry_date, memo, currency, status, reverses_id)
    VALUES (v_src.company_id, v_src.branch_id, coalesce(p_date, current_date),
            'Reversal of '||coalesce(v_src.memo,''), v_src.currency, 'draft', v_src.id)
    RETURNING id INTO v_new;
  INSERT INTO journal_lines(entry_id, account_id, description, debit, credit, cost_center_id, profit_center_id, department_id)
    SELECT v_new, account_id, description, credit, debit, cost_center_id, profit_center_id, department_id
    FROM journal_lines WHERE entry_id = v_src.id;
  UPDATE journal_entries SET status = 'posted' WHERE id = v_new;
  UPDATE journal_entries SET status = 'reversed' WHERE id = v_src.id;
  RETURN v_new;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.reverse_journal_entry(uuid, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.reverse_journal_entry(uuid, date) TO authenticated;
