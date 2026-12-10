-- Onboarding/provisioning RPCs for the canonical `bmk` schema.
-- SECURITY DEFINER, fully qualified, search_path '' (matching the live bmk_* style).
-- Closes the foundation gap: a new authenticated user can create their first
-- tenant/company and gain workspace access, seed a chart of accounts, and open a
-- fiscal year — after which the existing bmk_* journal RPCs work.

-- Create tenant -> group -> company -> branch, ensure the caller's bmk identity +
-- membership, and grant company-scoped roles (full capability; per-entry separation
-- of duties still applies). Returns the new company id.
CREATE OR REPLACE FUNCTION public.bmk_provision_company(
  tenant_code text, tenant_name text, group_code text, group_name text,
  company_code text, company_name text, base_currency text,
  branch_code text, branch_name text, display_name text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_user uuid; v_tenant uuid; v_group uuid; v_company uuid; v_branch uuid;
  v_ccy text := upper(coalesce(nullif(base_currency,''),'AED'));
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  INSERT INTO bmk.currencies(code, decimals) VALUES (v_ccy, 2) ON CONFLICT (code) DO NOTHING;

  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id = v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id, display_name) VALUES (gen_random_uuid(), coalesce(nullif(display_name,''),'User'))
      RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id, user_id) VALUES (v_uid, v_user);
  END IF;

  INSERT INTO bmk.tenants(id, code, name) VALUES (gen_random_uuid(), tenant_code, tenant_name) RETURNING id INTO v_tenant;
  INSERT INTO bmk.business_groups(tenant_id, id, code, name) VALUES (v_tenant, gen_random_uuid(), group_code, group_name) RETURNING id INTO v_group;
  INSERT INTO bmk.companies(tenant_id, id, group_id, code, name, base_currency)
    VALUES (v_tenant, gen_random_uuid(), v_group, company_code, company_name, v_ccy) RETURNING id INTO v_company;
  INSERT INTO bmk.branches(tenant_id, company_id, id, code, name)
    VALUES (v_tenant, v_company, gen_random_uuid(), branch_code, branch_name) RETURNING id INTO v_branch;

  INSERT INTO bmk.tenant_currencies(tenant_id, currency_code) VALUES (v_tenant, v_ccy) ON CONFLICT DO NOTHING;
  INSERT INTO bmk.tenant_memberships(tenant_id, user_id, active) VALUES (v_tenant, v_user, true) ON CONFLICT DO NOTHING;

  INSERT INTO bmk.role_assignments(id, tenant_id, user_id, role_code, group_id, company_id, branch_id)
  SELECT gen_random_uuid(), v_tenant, v_user, rc, NULL, v_company, NULL
  FROM (VALUES ('company_admin'),('journal_maker'),('journal_checker'),('journal_poster'),('ledger_reader')) AS r(rc);

  INSERT INTO bmk.audit_events(tenant_id, id, company_id, branch_id, actor_id, action, entity_type, entity_id, request_id, occurred_at)
  VALUES (v_tenant, gen_random_uuid(), v_company, v_branch, v_user, 'company.provision', 'company', v_company, gen_random_uuid(), now());

  RETURN v_company;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_provision_company(text,text,text,text,text,text,text,text,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_provision_company(text,text,text,text,text,text,text,text,text,text) TO authenticated;

-- Seed a starter chart of accounts for a company the caller can access.
CREATE OR REPLACE FUNCTION public.bmk_seed_accounts(t uuid, c uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, NULL, 'workspace.access'); v_count int; r text[];
  parents constant text[][] := ARRAY[
    ARRAY['1000','Assets'],ARRAY['2000','Liabilities'],ARRAY['3000','Equity'],
    ARRAY['4000','Revenue'],ARRAY['5000','Expenses']];
  children constant text[][] := ARRAY[
    ARRAY['1100','Cash','1000'],ARRAY['1200','Accounts Receivable','1000'],ARRAY['1300','Inventory','1000'],
    ARRAY['2100','Accounts Payable','2000'],ARRAY['2300','VAT Payable','2000'],
    ARRAY['3100','Share Capital','3000'],ARRAY['3200','Retained Earnings','3000'],
    ARRAY['4100','Sales Revenue','4000'],
    ARRAY['5100','Cost of Goods Sold','5000'],ARRAY['5200','Salaries Expense','5000'],ARRAY['5300','Rent Expense','5000']];
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c) THEN RETURN 0; END IF;
  FOREACH r SLICE 1 IN ARRAY parents LOOP
    INSERT INTO bmk.chart_of_accounts(tenant_id, company_id, id, code, name, active)
    VALUES (t, c, gen_random_uuid(), r[1], r[2], true);
  END LOOP;
  FOREACH r SLICE 1 IN ARRAY children LOOP
    INSERT INTO bmk.chart_of_accounts(tenant_id, company_id, id, parent_id, code, name, active)
    VALUES (t, c, gen_random_uuid(),
      (SELECT id FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code=r[3]),
      r[1], r[2], true);
  END LOOP;
  SELECT count(*) INTO v_count FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c;
  RETURN v_count;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_seed_accounts(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_seed_accounts(uuid,uuid) TO authenticated;

-- Create a fiscal year and its 12 open monthly periods for a company the caller can access.
CREATE OR REPLACE FUNCTION public.bmk_setup_fiscal_year(t uuid, c uuid, year_code text, starts_on date, ends_on date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t, c, NULL, 'workspace.access'); v_year uuid; m int; ps date; pe date;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF ends_on < starts_on THEN RAISE EXCEPTION 'Invalid fiscal year range' USING errcode='22023'; END IF;
  INSERT INTO bmk.fiscal_years(tenant_id, company_id, id, code, starts_on, ends_on)
    VALUES (t, c, gen_random_uuid(), year_code, starts_on, ends_on) RETURNING id INTO v_year;
  FOR m IN 0..11 LOOP
    ps := (date_trunc('month', starts_on) + (m || ' month')::interval)::date;
    EXIT WHEN ps > ends_on;
    pe := (date_trunc('month', ps) + interval '1 month - 1 day')::date;
    INSERT INTO bmk.fiscal_periods(tenant_id, company_id, id, fiscal_year_id, code, starts_on, ends_on, is_open)
    VALUES (t, c, gen_random_uuid(), v_year, year_code || '-' || to_char(ps,'MM'), ps, LEAST(pe, ends_on), true);
  END LOOP;
  RETURN v_year;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_setup_fiscal_year(uuid,uuid,text,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_setup_fiscal_year(uuid,uuid,text,date,date) TO authenticated;
