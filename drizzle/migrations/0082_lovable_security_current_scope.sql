-- ===== 0082 — Lovable Security current-findings scope (Group 1 completion) =====
-- Closes the five real findings from the 2026-12-19 Advanced checks re-run
-- (0044 education, 0037/0040 sales, 0018 FX, 0008 inventory, 0080 workspaces).
-- 0041 was a false positive: already closed by 0060/0076/0078/0080.
-- Additive/idempotent: function redefinitions + two write permissions only.

INSERT INTO bmk.permissions(code) VALUES ('education.manage'),('sales.manage')
ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code,permission_code) VALUES
  ('company_admin','education.manage'),('system_admin','education.manage'),
  ('company_admin','sales.manage'),('system_admin','sales.manage')
ON CONFLICT (role_code,permission_code) DO NOTHING;

-- 1) Education: a read-only ledger user must not write education data.
CREATE OR REPLACE FUNCTION bmk.edu_can_write(t uuid, c uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT (bmk.journal_actor(t,c,NULL,'education.manage') IS NOT NULL OR bmk.can_admin_company(auth.uid(),t,c))
$fn$;


CREATE OR REPLACE FUNCTION public.bmk_save_term(t uuid, c uuid, p_id uuid, p_year uuid, p_code text, p_name text, p_starts date, p_ends date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF NOT EXISTS (SELECT 1 FROM bmk.academic_years WHERE id=p_year AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Academic year outside company' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN INSERT INTO bmk.academic_terms(tenant_id,company_id,academic_year_id,code,name,starts_on,ends_on) VALUES (t,c,p_year,p_code,p_name,p_starts,p_ends) RETURNING id INTO v_id;
  ELSE UPDATE bmk.academic_terms SET academic_year_id=p_year,code=p_code,name=p_name,starts_on=p_starts,ends_on=p_ends WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Term not found' USING errcode='42501'; END IF; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_term(uuid,uuid,uuid,uuid,text,text,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_term(uuid,uuid,uuid,uuid,text,text,date,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_section(t uuid, c uuid, p_id uuid, p_year uuid, p_grade uuid, p_code text, p_name text, p_capacity int, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF NOT EXISTS (SELECT 1 FROM bmk.academic_years WHERE id=p_year AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Academic year outside company' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.grade_levels WHERE id=p_grade AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Grade level outside company' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN INSERT INTO bmk.sections(tenant_id,company_id,academic_year_id,grade_level_id,code,name,capacity,active) VALUES (t,c,p_year,p_grade,p_code,p_name,coalesce(p_capacity,0),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE UPDATE bmk.sections SET academic_year_id=p_year,grade_level_id=p_grade,code=p_code,name=p_name,capacity=coalesce(p_capacity,capacity),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Section not found' USING errcode='42501'; END IF; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_section(uuid,uuid,uuid,uuid,uuid,text,text,int,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_section(uuid,uuid,uuid,uuid,uuid,text,text,int,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_student(t uuid, c uuid, p_id uuid, p_student_no text, p_name text, p_name_ar text, p_name_en text, p_dob date, p_gender text, p_national_id text, p_customer_id uuid, p_status text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_disp text; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_customer_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.customers WHERE id=p_customer_id AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Customer outside company' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.students(tenant_id,company_id,student_no,name,dob,gender,national_id,customer_id,status,created_by) VALUES (t,c,p_student_no,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_student_no)),p_dob,nullif(p_gender,''),nullif(p_national_id,''),p_customer_id,coalesce(nullif(p_status,''),'ACTIVE'),auth.uid()) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'student'); IF v_disp IS NOT NULL THEN UPDATE bmk.students SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.students SET student_no=p_student_no,name=coalesce(nullif(p_name,''),name),dob=p_dob,gender=nullif(p_gender,''),national_id=nullif(p_national_id,''),customer_id=coalesce(p_customer_id,customer_id),status=coalesce(nullif(p_status,''),status) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Student not found' USING errcode='42501'; END IF;
  END IF;
  PERFORM bmk.set_translations(t,'student',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_student(uuid,uuid,uuid,text,text,text,text,date,text,text,uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_student(uuid,uuid,uuid,text,text,text,text,date,text,text,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_link_guardian(t uuid, c uuid, p_student uuid, p_guardian uuid, p_relationship text, p_is_primary boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF NOT EXISTS (SELECT 1 FROM bmk.students WHERE id=p_student AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Student outside company' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.guardians WHERE id=p_guardian AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Guardian outside company' USING errcode='22023'; END IF;
  INSERT INTO bmk.student_guardians(tenant_id,company_id,student_id,guardian_id,relationship,is_primary) VALUES (t,c,p_student,p_guardian,nullif(p_relationship,''),coalesce(p_is_primary,false))
    ON CONFLICT (student_id, guardian_id) DO UPDATE SET relationship=excluded.relationship, is_primary=excluded.is_primary RETURNING id INTO v_id;
  IF coalesce(p_is_primary,false) THEN UPDATE bmk.student_guardians SET is_primary=false WHERE student_id=p_student AND tenant_id=t AND company_id=c AND id<>v_id; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_link_guardian(uuid,uuid,uuid,uuid,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_link_guardian(uuid,uuid,uuid,uuid,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_enroll_student(t uuid, c uuid, p_student uuid, p_year uuid, p_grade uuid, p_section uuid, p_enrolled_on date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_cap int; v_used int; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF NOT EXISTS (SELECT 1 FROM bmk.students WHERE id=p_student AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Student outside company' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.academic_years WHERE id=p_year AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Academic year outside company' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.grade_levels WHERE id=p_grade AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Grade level outside company' USING errcode='22023'; END IF;
  IF p_section IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.sections WHERE id=p_section AND tenant_id=t AND company_id=c AND academic_year_id=p_year AND grade_level_id=p_grade) THEN RAISE EXCEPTION 'Section outside company/year/grade' USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.enrollments WHERE student_id=p_student AND academic_year_id=p_year) THEN RAISE EXCEPTION 'Student already enrolled for this academic year' USING errcode='22023'; END IF;
  IF p_section IS NOT NULL THEN
    SELECT capacity INTO v_cap FROM bmk.sections WHERE id=p_section AND tenant_id=t AND company_id=c;
    IF v_cap IS NULL THEN RAISE EXCEPTION 'Section not found' USING errcode='22023'; END IF;
    IF v_cap > 0 THEN
      SELECT count(*) INTO v_used FROM bmk.enrollments WHERE section_id=p_section AND status IN ('ENROLLED','REPEATED');
      IF v_used >= v_cap THEN RAISE EXCEPTION 'Section is full (capacity %)', v_cap USING errcode='22023'; END IF;
    END IF;
  END IF;
  INSERT INTO bmk.enrollments(tenant_id,company_id,student_id,academic_year_id,grade_level_id,section_id,enrolled_on,created_by) VALUES (t,c,p_student,p_year,p_grade,p_section,coalesce(p_enrolled_on,current_date),auth.uid()) RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_enroll_student(uuid,uuid,uuid,uuid,uuid,uuid,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_enroll_student(uuid,uuid,uuid,uuid,uuid,uuid,date) TO authenticated;

-- 2) Sales: write permission, scoped customer/item/account/tax references.
CREATE OR REPLACE FUNCTION public.bmk_save_so(t uuid, c uuid, b uuid, p_id uuid, p_customer uuid, p_so_number text, p_order_date date, p_currency text, p_notes text, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'sales.manage'); v_id uuid; x jsonb; v_no int := 0; v_sub numeric := 0; v_tax numeric := 0; v_rate numeric; v_amt numeric; v_dec int; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'sales');
  IF p_customer IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.customers WHERE id=p_customer AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Customer outside company' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=c; v_dec := coalesce(v_dec,2);
  IF p_id IS NULL THEN
    INSERT INTO bmk.sales_orders(tenant_id,company_id,branch_id,so_number,customer_id,order_date,currency,status,notes,created_by) VALUES (t,c,b,p_so_number,p_customer,p_order_date,nullif(p_currency,''),'DRAFT',nullif(p_notes,''),auth.uid()) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'so'); IF v_disp IS NOT NULL THEN UPDATE bmk.sales_orders SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.sales_orders SET customer_id=p_customer,so_number=p_so_number,order_date=p_order_date,currency=nullif(p_currency,''),notes=nullif(p_notes,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'SO not found or not editable (must be DRAFT)' USING errcode='42501'; END IF;
    DELETE FROM bmk.sales_order_lines WHERE so_id=v_id;
  END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_lines,'[]'::jsonb)) LOOP
    v_no := v_no+1; v_amt := round(coalesce((x->>'quantity')::numeric,0) * coalesce((x->>'unit_price')::numeric,0), v_dec);
    IF nullif(x->>'item_id','') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.items WHERE id=nullif(x->>'item_id','')::uuid AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Item outside company' USING errcode='22023'; END IF;
    IF nullif(x->>'revenue_account_id','') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=nullif(x->>'revenue_account_id','')::uuid AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Revenue account outside company' USING errcode='22023'; END IF;
    v_rate := 0; IF nullif(x->>'tax_code_id','') IS NOT NULL THEN SELECT rate_percent INTO v_rate FROM bmk.tax_codes WHERE id=nullif(x->>'tax_code_id','')::uuid AND tenant_id=t AND company_id=c; IF v_rate IS NULL THEN RAISE EXCEPTION 'Tax code outside company' USING errcode='22023'; END IF; END IF;
    v_sub := v_sub + v_amt; v_tax := v_tax + round(v_amt * coalesce(v_rate,0)/100.0, v_dec);
    INSERT INTO bmk.sales_order_lines(tenant_id,company_id,so_id,line_no,item_id,description,quantity,unit_price,line_amount,revenue_account_id,tax_code_id) VALUES (t,c,v_id,v_no,nullif(x->>'item_id','')::uuid,nullif(x->>'description',''),coalesce((x->>'quantity')::numeric,0),coalesce((x->>'unit_price')::numeric,0),v_amt,nullif(x->>'revenue_account_id','')::uuid,nullif(x->>'tax_code_id','')::uuid);
  END LOOP;
  UPDATE bmk.sales_orders SET subtotal=v_sub, tax_amount=v_tax, total=v_sub+v_tax WHERE id=v_id;
  RETURN v_id;
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_save_exchange_rate(t uuid, c uuid, p_from text, p_to text, p_date date, p_rate numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'fx.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  IF p_from = p_to THEN RAISE EXCEPTION 'from and to must differ' USING errcode='22023'; END IF;
  IF p_rate <= 0 THEN RAISE EXCEPTION 'rate must be positive' USING errcode='22023'; END IF;
  INSERT INTO bmk.exchange_rates(tenant_id,company_id,id,from_code,to_code,rate_date,rate)
    VALUES (t,c,gen_random_uuid(),upper(p_from),upper(p_to),p_date,p_rate)
    ON CONFLICT (company_id,from_code,to_code,rate_date) DO UPDATE SET rate=excluded.rate RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_exchange_rate(uuid,uuid,text,text,date,numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_exchange_rate(uuid,uuid,text,text,date,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_fx_revalue(t uuid, c uuid, b uuid, p_monetary_account uuid, p_foreign_amount numeric,
  p_old_rate numeric, p_new_rate numeric, p_as_of date, p_gain_account uuid, p_loss_account uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'journal.post'); v_period uuid; v_diff numeric; v_j uuid; v_pl uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  IF p_monetary_account IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_monetary_account AND tenant_id=t AND company_id=c) THEN RAISE EXCEPTION 'Monetary account outside company' USING errcode='22023'; END IF;
  SELECT id INTO v_period FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND is_open AND p_as_of BETWEEN starts_on AND ends_on ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open period' USING errcode='22023'; END IF;
  v_diff := round(coalesce(p_foreign_amount,0) * (p_new_rate - p_old_rate), 4);
  IF v_diff = 0 THEN RETURN jsonb_build_object('diff','0','journal',NULL); END IF;
  v_pl := CASE WHEN v_diff > 0 THEN p_gain_account ELSE p_loss_account END;
  IF v_pl IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=v_pl AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Gain/Loss account required' USING errcode='22023'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),b,v_period,p_as_of,'FX revaluation',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_j;
  IF v_diff > 0 THEN   -- gain: Dr monetary / Cr gain
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,p_monetary_account,v_diff,0),(t,c,v_j,2,v_pl,0,v_diff);
  ELSE                 -- loss: Dr loss / Cr monetary
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,v_pl,-v_diff,0),(t,c,v_j,2,p_monetary_account,0,-v_diff);
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'fx.revalue','journal_entry',v_j,gen_random_uuid(),now());
  RETURN jsonb_build_object('diff',v_diff::text,'journal',v_j);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_fx_revalue(uuid,uuid,uuid,uuid,numeric,numeric,numeric,date,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_fx_revalue(uuid,uuid,uuid,uuid,numeric,numeric,numeric,date,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_warehouse(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_branch_id uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'inventory.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  IF p_id IS NULL THEN
    INSERT INTO bmk.warehouses(tenant_id,company_id,id,branch_id,code,name,active)
      VALUES (t,c,gen_random_uuid(),p_branch_id,p_code,p_name,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.warehouses SET branch_id=p_branch_id,code=p_code,name=p_name,active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'inventory.warehouse.save','warehouse',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_warehouse(uuid,uuid,uuid,text,text,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_warehouse(uuid,uuid,uuid,text,text,uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_item(t uuid, c uuid, p_id uuid, p_sku text, p_name text, p_item_type text, p_tracked boolean,
  p_uom_id uuid, p_inventory_account_id uuid, p_cogs_account_id uuid, p_revenue_account_id uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'inventory.manage'); v_id uuid;
        v_type text := coalesce(p_item_type,'GOODS'); v_tracked boolean := coalesce(p_tracked,true);
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  IF v_type NOT IN ('GOODS','SERVICE') THEN RAISE EXCEPTION 'Invalid item type' USING errcode='22023'; END IF;
  IF v_type = 'SERVICE' THEN v_tracked := false; END IF;
  IF p_uom_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.units_of_measure WHERE id=p_uom_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid unit of measure' USING errcode='22023'; END IF;
  IF v_tracked AND (p_inventory_account_id IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_inventory_account_id AND tenant_id=t AND company_id=c)) THEN
    RAISE EXCEPTION 'Stock-tracked item needs a valid inventory account' USING errcode='22023'; END IF;
  IF p_cogs_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_cogs_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid COGS account' USING errcode='22023'; END IF;
  IF p_revenue_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_revenue_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Invalid revenue account' USING errcode='22023'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.items(tenant_id,company_id,id,sku,name,item_type,tracked,uom_id,inventory_account_id,cogs_account_id,revenue_account_id,active)
      VALUES (t,c,gen_random_uuid(),p_sku,p_name,v_type,v_tracked,p_uom_id,p_inventory_account_id,p_cogs_account_id,p_revenue_account_id,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.items SET sku=p_sku,name=p_name,item_type=v_type,tracked=v_tracked,uom_id=p_uom_id,
      inventory_account_id=p_inventory_account_id,cogs_account_id=p_cogs_account_id,revenue_account_id=p_revenue_account_id,active=coalesce(p_active,true)
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'inventory.item.save','item',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_item(uuid,uuid,uuid,text,text,text,boolean,uuid,uuid,uuid,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_item(uuid,uuid,uuid,text,text,text,boolean,uuid,uuid,uuid,uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_create_stock_movement(t uuid, c uuid, b uuid, p_item_id uuid, p_warehouse_id uuid, p_date date,
  p_type text, p_quantity numeric, p_unit_cost numeric, p_offset_account_id uuid, p_number text, p_reference text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'inventory.manage'); v_id uuid; it bmk.items%rowtype;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  IF p_type NOT IN ('RECEIPT','ISSUE','ADJUST') THEN RAISE EXCEPTION 'Invalid movement type' USING errcode='22023'; END IF;
  SELECT * INTO it FROM bmk.items WHERE id=p_item_id AND tenant_id=t AND company_id=c;
  IF it.id IS NULL THEN RAISE EXCEPTION 'Item not found' USING errcode='22023'; END IF;
  IF NOT it.tracked THEN RAISE EXCEPTION 'Item is not stock-tracked' USING errcode='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.warehouses WHERE id=p_warehouse_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Warehouse not found' USING errcode='22023'; END IF;
  IF coalesce(p_quantity,0) = 0 THEN RAISE EXCEPTION 'Quantity must be non-zero' USING errcode='22023'; END IF;
  IF p_type IN ('RECEIPT','ISSUE') AND p_quantity <= 0 THEN RAISE EXCEPTION 'Quantity must be positive' USING errcode='22023'; END IF;
  IF p_type = 'RECEIPT' AND coalesce(p_unit_cost,0) < 0 THEN RAISE EXCEPTION 'Unit cost must be non-negative' USING errcode='22023'; END IF;
  IF p_offset_account_id IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_offset_account_id AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'A valid offset account is required' USING errcode='22023'; END IF;
  INSERT INTO bmk.stock_movements(tenant_id,company_id,id,branch_id,movement_number,movement_date,item_id,warehouse_id,movement_type,quantity,unit_cost,offset_account_id,reference,status,created_by)
    VALUES (t,c,gen_random_uuid(),b,p_number,p_date,p_item_id,p_warehouse_id,p_type,p_quantity,coalesce(p_unit_cost,0),p_offset_account_id,p_reference,'DRAFT',v_actor) RETURNING id INTO v_id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'inventory.movement.create','stock_movement',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_create_stock_movement(uuid,uuid,uuid,uuid,uuid,date,text,numeric,numeric,uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_create_stock_movement(uuid,uuid,uuid,uuid,uuid,date,text,numeric,numeric,uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_post_stock_movement(t uuid, c uuid, b uuid, p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'inventory.post'); m bmk.stock_movements%rowtype;
        it bmk.items%rowtype; st bmk.item_stock%rowtype; v_period uuid; v_j uuid;
        v_inbound boolean; v_qty numeric; v_value numeric; v_new_onhand numeric; v_new_avg numeric; v_eff_cost numeric;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'inventory');
  SELECT * INTO m FROM bmk.stock_movements WHERE id=p_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF m.id IS NULL THEN RAISE EXCEPTION 'Movement not found' USING errcode='42501'; END IF;
  IF m.status <> 'DRAFT' THEN RAISE EXCEPTION 'Only draft movements can be posted' USING errcode='22023'; END IF;
  SELECT * INTO it FROM bmk.items WHERE id=m.item_id AND tenant_id=t AND company_id=c;
  IF it.inventory_account_id IS NULL THEN RAISE EXCEPTION 'Item has no inventory account' USING errcode='22023'; END IF;
  SELECT id INTO v_period FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND is_open AND m.movement_date BETWEEN starts_on AND ends_on ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open fiscal period' USING errcode='22023'; END IF;

  -- lock / create the per-location stock row
  SELECT * INTO st FROM bmk.item_stock WHERE item_id=m.item_id AND warehouse_id=m.warehouse_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF st.item_id IS NULL THEN
    INSERT INTO bmk.item_stock(tenant_id,company_id,item_id,warehouse_id,on_hand,avg_cost) VALUES (t,c,m.item_id,m.warehouse_id,0,0);
    st.on_hand := 0; st.avg_cost := 0;
  END IF;

  v_inbound := (m.movement_type = 'RECEIPT') OR (m.movement_type = 'ADJUST' AND m.quantity > 0);
  v_qty := abs(m.quantity);

  IF v_inbound THEN
    v_eff_cost := m.unit_cost;
    v_value := v_qty * v_eff_cost;
    v_new_onhand := st.on_hand + v_qty;
    v_new_avg := CASE WHEN v_new_onhand > 0 THEN (st.on_hand*st.avg_cost + v_value) / v_new_onhand ELSE st.avg_cost END;
  ELSE
    IF v_qty > st.on_hand THEN RAISE EXCEPTION 'Issue exceeds quantity on hand' USING errcode='22023'; END IF;
    v_eff_cost := st.avg_cost;                 -- outbound costed at current moving average
    v_value := v_qty * v_eff_cost;
    v_new_onhand := st.on_hand - v_qty;
    v_new_avg := st.avg_cost;
  END IF;

  UPDATE bmk.item_stock SET on_hand=v_new_onhand, avg_cost=v_new_avg
    WHERE item_id=m.item_id AND warehouse_id=m.warehouse_id AND tenant_id=t AND company_id=c;

  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),b,v_period,m.movement_date,'Stock '||m.movement_type||' '||m.movement_number,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_j;
  IF v_inbound THEN
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,it.inventory_account_id,v_value,0),(t,c,v_j,2,m.offset_account_id,0,v_value);
  ELSE
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,m.offset_account_id,v_value,0),(t,c,v_j,2,it.inventory_account_id,0,v_value);
  END IF;

  UPDATE bmk.stock_movements SET status='POSTED', journal_id=v_j, value=v_value, unit_cost=v_eff_cost WHERE id=m.id;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'inventory.movement.post','stock_movement',m.id,gen_random_uuid(),now());
  RETURN v_j;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_stock_movement(uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_stock_movement(uuid,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_partners_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_reader uuid := bmk.journal_actor(t, c, b, 'partners.read');
        v_manager uuid := bmk.journal_actor(t, c, b, 'partners.manage');
BEGIN
  IF NOT (bmk.company_module_enabled(t,c,'ar') OR bmk.company_module_enabled(t,c,'ap')) THEN RAISE EXCEPTION 'Module ar/ap is not enabled for this company' USING errcode='42501'; END IF;
  IF coalesce(v_reader, v_manager) IS NULL THEN RAISE EXCEPTION 'Partners access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL,
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,
        'tax_registration',x.tax_registration,'payment_term_id',x.payment_term_id,'currency',x.currency,
        'receivable_account_id',x.receivable_account_id,'active',x.active) ORDER BY x.code)
      FROM bmk.customers x WHERE x.tenant_id=t AND x.company_id=c), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,
        'tax_registration',x.tax_registration,'payment_term_id',x.payment_term_id,'currency',x.currency,
        'payable_account_id',x.payable_account_id,'active',x.active) ORDER BY x.code)
      FROM bmk.suppliers x WHERE x.tenant_id=t AND x.company_id=c), '[]'::jsonb),
    'payment_terms', coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'code',p.code,'name',p.name) ORDER BY p.code)
      FROM bmk.payment_terms p WHERE p.tenant_id=t AND p.company_id=c AND p.active), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb) ELSE '[]'::jsonb END,
    'currencies', coalesce((SELECT jsonb_agg(jsonb_build_object('code',k.code) ORDER BY k.code) FROM bmk.currencies k), '[]'::jsonb)
  );
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_inventory_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'inventory.read');
        v_manage uuid := bmk.journal_actor(t,c,b,'inventory.manage');
        v_post uuid := bmk.journal_actor(t,c,b,'inventory.post');
BEGIN
  PERFORM bmk.require_module(t,c,'inventory');
  IF coalesce(v_read,v_manage,v_post) IS NULL THEN RAISE EXCEPTION 'Inventory access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manage IS NOT NULL, 'can_post', v_post IS NOT NULL,
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code)
      FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active AND (w.branch_id IS NULL OR w.branch_id=b)), '[]'::jsonb),
    'uoms', coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.id,'code',u.code,'name',u.name) ORDER BY u.code)
      FROM bmk.units_of_measure u WHERE u.tenant_id=t AND u.company_id=c AND u.active), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb) ELSE '[]'::jsonb END,
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'item_type',i.item_type,'tracked',i.tracked,
        'uom_id',i.uom_id,'inventory_account_id',i.inventory_account_id,'cogs_account_id',i.cogs_account_id,'revenue_account_id',i.revenue_account_id) ORDER BY i.sku)
      FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'stock', coalesce((SELECT jsonb_agg(jsonb_build_object('item_id',s.item_id,'warehouse_id',s.warehouse_id,'on_hand',s.on_hand::text,'avg_cost',s.avg_cost::text,'value',(s.on_hand*s.avg_cost)::text))
      FROM bmk.item_stock s WHERE s.tenant_id=t AND s.company_id=c AND s.on_hand <> 0), '[]'::jsonb),
    'movements', coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'number',m.movement_number,'date',m.movement_date,'item_id',m.item_id,'warehouse_id',m.warehouse_id,
        'type',m.movement_type,'quantity',m.quantity::text,'unit_cost',m.unit_cost::text,'value',m.value::text,'status',m.status,'journal_id',m.journal_id) ORDER BY m.movement_date DESC, m.created_at DESC)
      FROM bmk.stock_movements m WHERE m.tenant_id=t AND m.company_id=c AND (m.branch_id IS NULL OR m.branch_id=b)), '[]'::jsonb),
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC)
      FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb)
  );
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_tax_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'tax.read');
BEGIN
  PERFORM bmk.require_module(t,c,'tax');
  IF v_read IS NULL THEN RAISE EXCEPTION 'Tax access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'company_country', (SELECT country_code FROM bmk.company_settings WHERE company_id=c),
    'can_manage', bmk.journal_actor(t,c,NULL,'tax.manage') IS NOT NULL,
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active),'[]'::jsonb) ELSE '[]'::jsonb END,
    'codes', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'kind',x.kind,'rate',x.rate_percent::text,'country',x.country_code,'account_id',x.account_id) ORDER BY x.code) FROM bmk.tax_codes x WHERE x.tenant_id=t AND x.company_id=c AND x.active),'[]'::jsonb));
END $fn$;
