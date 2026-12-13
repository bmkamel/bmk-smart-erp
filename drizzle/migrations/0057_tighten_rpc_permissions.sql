CREATE OR REPLACE FUNCTION public.bmk_claim_invite()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid uuid := auth.uid(); v_email text; v_user uuid; inv record; n int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id=v_uid AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN 0; END IF;
  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id=v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id,display_name) VALUES (gen_random_uuid(), split_part(v_email,'@',1)) RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES (v_uid,v_user);
  END IF;
  FOR inv IN SELECT * FROM bmk.admin_invites WHERE lower(email)=lower(v_email) AND NOT claimed FOR UPDATE LOOP
    INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (inv.tenant_id,v_user,true) ON CONFLICT DO NOTHING;
    INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
      VALUES (gen_random_uuid(),inv.tenant_id,v_user,inv.role_code,inv.group_id,inv.company_id,inv.branch_id);
    UPDATE bmk.admin_invites SET claimed=true WHERE id=inv.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_account(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_parent_id uuid, p_category text, p_active boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'masterdata.manage'); v_id uuid; v_cat text; v_side text; v_cur uuid;
BEGIN
  -- any company member with ledger access may maintain the chart; posting rights are separate
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_parent_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_parent_id AND tenant_id=t AND company_id=c) THEN
      RAISE EXCEPTION 'Parent account not found' USING errcode='22023'; END IF;
    -- cycle guard: parent must not be the account itself or one of its descendants
    IF p_id IS NOT NULL THEN
      v_cur := p_parent_id;
      WHILE v_cur IS NOT NULL LOOP
        IF v_cur = p_id THEN RAISE EXCEPTION 'Cyclic parent' USING errcode='22023'; END IF;
        SELECT parent_id INTO v_cur FROM bmk.chart_of_accounts WHERE id=v_cur;
      END LOOP;
    END IF;
    -- cannot nest under an account that already carries journal lines
    IF EXISTS (SELECT 1 FROM bmk.journal_lines WHERE account_id=p_parent_id AND tenant_id=t AND company_id=c) THEN
      RAISE EXCEPTION 'Parent already has postings; cannot add sub-accounts' USING errcode='22023'; END IF;
    SELECT account_category INTO v_cat FROM bmk.chart_of_accounts WHERE id=p_parent_id;
  END IF;
  v_cat := COALESCE(nullif(p_category,''), v_cat);
  v_side := CASE v_cat WHEN 'ASSET' THEN 'D' WHEN 'EXPENSE' THEN 'D' WHEN 'LIABILITY' THEN 'C'
                       WHEN 'EQUITY' THEN 'C' WHEN 'REVENUE' THEN 'C' ELSE NULL END;
  IF p_id IS NULL THEN
    INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
      VALUES (t,c,gen_random_uuid(),p_parent_id,p_code,p_name,coalesce(p_active,true),true,v_cat,v_side) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.chart_of_accounts SET parent_id=p_parent_id,code=p_code,name=p_name,active=coalesce(p_active,true),
      account_category=v_cat, normal_side=v_side
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Account not found' USING errcode='42501'; END IF;
  END IF;
  -- a parent is never postable; refresh the parent's flag
  IF p_parent_id IS NOT NULL THEN
    UPDATE bmk.chart_of_accounts SET is_postable=false WHERE id=p_parent_id;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'ledger.account.save','account',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_asset(t uuid, c uuid, p_id uuid, p_category_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_acq_date date, p_cost numeric, p_salvage numeric, p_useful_life_months integer, p_cost_center uuid, p_profit_center uuid, p_segment text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'masterdata.manage'); v_id uuid; v_cat bmk.asset_categories%rowtype; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  SELECT * INTO v_cat FROM bmk.asset_categories WHERE id=p_category_id AND tenant_id=t AND company_id=c;
  IF v_cat.id IS NULL THEN RAISE EXCEPTION 'Category not found' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.fixed_assets(tenant_id,company_id,category_id,code,name,acquisition_date,cost,salvage_value,useful_life_months,method,cost_center_id,profit_center_id,segment,created_by) VALUES (t,c,p_category_id,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),p_acq_date,p_cost,coalesce(p_salvage, round(p_cost*v_cat.salvage_pct/100.0,2)),coalesce(nullif(p_useful_life_months,0),v_cat.useful_life_months),v_cat.method,p_cost_center,p_profit_center,nullif(p_segment,''),v_actor) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'asset'); IF v_disp IS NOT NULL THEN UPDATE bmk.fixed_assets SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.fixed_assets SET category_id=p_category_id,code=p_code,name=coalesce(nullif(p_name,''),name),acquisition_date=p_acq_date,cost=p_cost,salvage_value=coalesce(p_salvage,salvage_value),useful_life_months=coalesce(nullif(p_useful_life_months,0),useful_life_months),cost_center_id=p_cost_center,profit_center_id=p_profit_center,segment=nullif(p_segment,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='ACTIVE' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Asset not found or not editable' USING errcode='42501'; END IF;
  END IF;
  PERFORM bmk.set_translations(t,'asset',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_save_lease(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_lessor text, p_commence date, p_term_months integer, p_payment numeric, p_freq_months integer, p_annual_rate numeric, p_rou_acct uuid, p_liab_acct uuid, p_int_acct uuid, p_amort_acct uuid, p_cost_center uuid, p_profit_center uuid, p_segment text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'masterdata.manage'); v_id uuid; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.leases(tenant_id,company_id,code,name,lessor,commencement_date,term_months,payment_amount,payment_freq_months,annual_rate,rou_asset_account_id,lease_liability_account_id,interest_expense_account_id,amortization_expense_account_id,cost_center_id,profit_center_id,segment,created_by) VALUES (t,c,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),nullif(p_lessor,''),p_commence,p_term_months,p_payment,coalesce(nullif(p_freq_months,0),1),coalesce(p_annual_rate,0),p_rou_acct,p_liab_acct,p_int_acct,p_amort_acct,p_cost_center,p_profit_center,nullif(p_segment,''),v_actor) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'lease'); IF v_disp IS NOT NULL THEN UPDATE bmk.leases SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.leases SET code=p_code,name=coalesce(nullif(p_name,''),name),lessor=nullif(p_lessor,''),commencement_date=p_commence,term_months=p_term_months,payment_amount=p_payment,payment_freq_months=coalesce(nullif(p_freq_months,0),1),annual_rate=coalesce(p_annual_rate,0),rou_asset_account_id=p_rou_acct,lease_liability_account_id=p_liab_acct,interest_expense_account_id=p_int_acct,amortization_expense_account_id=p_amort_acct,cost_center_id=p_cost_center,profit_center_id=p_profit_center,segment=nullif(p_segment,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='ACTIVE' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Lease not found or not editable' USING errcode='42501'; END IF;
  END IF;
  PERFORM bmk.set_translations(t,'lease',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  PERFORM bmk.build_lease_schedule(v_id); RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.bmk_approve_po(t uuid, c uuid, b uuid, p_po uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'ap.manage'); v_id uuid; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  UPDATE bmk.purchase_orders SET status='APPROVED' WHERE id=p_po AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'PO not found or not in DRAFT' USING errcode='22023'; END IF;
END $function$;
