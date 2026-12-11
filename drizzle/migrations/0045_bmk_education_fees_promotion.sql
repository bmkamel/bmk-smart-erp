-- ===== 0045 — Education fees (via shared AR) + academic-year promotion/rollover (Phase 3) =====
-- Fee catalog + student fee billing that posts through the shared AR engine (bmk_save_ar_invoice /
-- bmk_post_ar_invoice) against the student's linked customer — no second ledger. Plus year rollover
-- (promotion/repetition) preserving prior enrollment records and enforcing section capacity.
-- Module-gated via require_module('education'). Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.fee_items (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, amount numeric NOT NULL DEFAULT 0, revenue_account_id uuid,
  active boolean NOT NULL DEFAULT true, UNIQUE (company_id, code));
ALTER TABLE bmk.fee_items ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.student_fees (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL, academic_year_id uuid, fee_item_id uuid NOT NULL, amount numeric NOT NULL,
  due_date date, status text NOT NULL DEFAULT 'BILLED' CHECK (status IN ('BILLED','CANCELLED')),
  ar_invoice_id uuid, created_by uuid, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE bmk.student_fees ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bmk_save_fee_item(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_amount numeric, p_revenue_account uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.fee_items(tenant_id,company_id,code,name,amount,revenue_account_id,active) VALUES (t,c,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),coalesce(p_amount,0),p_revenue_account,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE UPDATE bmk.fee_items SET code=p_code,name=coalesce(nullif(p_name,''),name),amount=coalesce(p_amount,amount),revenue_account_id=p_revenue_account,active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Fee item not found' USING errcode='42501'; END IF; END IF;
  PERFORM bmk.set_translations(t,'fee_item',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_fee_item(uuid,uuid,uuid,text,text,text,text,numeric,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_fee_item(uuid,uuid,uuid,text,text,text,text,numeric,uuid,boolean) TO authenticated;

-- Bill a student fee: raises an AR invoice via the shared AR engine against the student's linked customer.
CREATE OR REPLACE FUNCTION public.bmk_bill_student_fee(t uuid, c uuid, b uuid, p_student uuid, p_year uuid, p_fee_item uuid, p_amount numeric, p_invoice_number text, p_invoice_date date, p_due_date date, p_tax_account uuid, p_tax_amount numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE st bmk.students%rowtype; fi bmk.fee_items%rowtype; v_amt numeric; v_inv uuid; v_sf uuid; BEGIN
  IF bmk.journal_actor(t,c,b,'journal.post') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  SELECT * INTO st FROM bmk.students WHERE id=p_student AND tenant_id=t AND company_id=c;
  IF st.id IS NULL THEN RAISE EXCEPTION 'Student not found' USING errcode='22023'; END IF;
  IF st.customer_id IS NULL THEN RAISE EXCEPTION 'Student has no linked AR customer; link one before billing' USING errcode='22023'; END IF;
  SELECT * INTO fi FROM bmk.fee_items WHERE id=p_fee_item AND tenant_id=t AND company_id=c AND active;
  IF fi.id IS NULL THEN RAISE EXCEPTION 'Fee item not found' USING errcode='22023'; END IF;
  IF fi.revenue_account_id IS NULL THEN RAISE EXCEPTION 'Fee item has no revenue account' USING errcode='22023'; END IF;
  v_amt := coalesce(p_amount, fi.amount);
  v_inv := public.bmk_save_ar_invoice(t,c,b, NULL, st.customer_id, p_invoice_number, coalesce(p_invoice_date,current_date), NULL, p_tax_account, coalesce(p_tax_amount,0),
             jsonb_build_array(jsonb_build_object('account_id', fi.revenue_account_id, 'description', 'Fee: '||fi.name||' ('||st.student_no||')', 'amount', v_amt)));
  PERFORM public.bmk_post_ar_invoice(t,c,b,v_inv);
  INSERT INTO bmk.student_fees(tenant_id,company_id,student_id,academic_year_id,fee_item_id,amount,due_date,status,ar_invoice_id,created_by)
    VALUES (t,c,p_student,p_year,p_fee_item,v_amt,p_due_date,'BILLED',v_inv,auth.uid()) RETURNING id INTO v_sf;
  RETURN jsonb_build_object('student_fee_id', v_sf, 'ar_invoice_id', v_inv, 'amount', v_amt::text);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_bill_student_fee(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text,date,date,uuid,numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_bill_student_fee(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text,date,date,uuid,numeric) TO authenticated;

-- Academic-year rollover: for each student, close the from-year enrollment (PROMOTED/REPEATED) and open a
-- to-year enrollment, preserving the prior record. p_rows: [{student_id,to_grade_level_id,to_section_id,action}]
CREATE OR REPLACE FUNCTION public.bmk_promote_students(t uuid, c uuid, p_from_year uuid, p_to_year uuid, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE x jsonb; v_student uuid; v_grade uuid; v_section uuid; v_action text; v_cap int; v_used int; v_done int := 0; v_skipped int := 0; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_from_year = p_to_year THEN RAISE EXCEPTION 'from and to academic years must differ' USING errcode='22023'; END IF;
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) LOOP
    v_student := (x->>'student_id')::uuid; v_grade := (x->>'to_grade_level_id')::uuid; v_section := (x->>'to_section_id')::uuid;
    v_action := upper(coalesce(nullif(x->>'action',''),'PROMOTED'));
    IF v_action NOT IN ('PROMOTED','REPEATED') THEN RAISE EXCEPTION 'Invalid action %', v_action USING errcode='22023'; END IF;
    -- must have a from-year enrollment; skip if already has a to-year one (idempotent re-run)
    IF NOT EXISTS (SELECT 1 FROM bmk.enrollments WHERE student_id=v_student AND academic_year_id=p_from_year) THEN v_skipped := v_skipped+1; CONTINUE; END IF;
    IF EXISTS (SELECT 1 FROM bmk.enrollments WHERE student_id=v_student AND academic_year_id=p_to_year) THEN v_skipped := v_skipped+1; CONTINUE; END IF;
    IF v_section IS NOT NULL THEN
      SELECT capacity INTO v_cap FROM bmk.sections WHERE id=v_section AND tenant_id=t AND company_id=c;
      IF v_cap IS NOT NULL AND v_cap > 0 THEN SELECT count(*) INTO v_used FROM bmk.enrollments WHERE section_id=v_section AND status IN ('ENROLLED','REPEATED'); IF v_used >= v_cap THEN RAISE EXCEPTION 'Section is full (capacity %) for student %', v_cap, v_student USING errcode='22023'; END IF; END IF;
    END IF;
    -- preserve prior record: mark its status, do not delete
    UPDATE bmk.enrollments SET status=v_action WHERE student_id=v_student AND academic_year_id=p_from_year;
    INSERT INTO bmk.enrollments(tenant_id,company_id,student_id,academic_year_id,grade_level_id,section_id,status,enrolled_on,created_by)
      VALUES (t,c,v_student,p_to_year,v_grade,v_section,'ENROLLED',current_date,auth.uid());
    v_done := v_done+1;
  END LOOP;
  RETURN jsonb_build_object('promoted', v_done, 'skipped', v_skipped);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_promote_students(uuid,uuid,uuid,uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_promote_students(uuid,uuid,uuid,uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_fees_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  RETURN jsonb_build_object(
    'fee_items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'name',f.name,'amount',f.amount::text,'revenue_account_id',f.revenue_account_id) ORDER BY f.code) FROM bmk.fee_items f WHERE f.tenant_id=t AND f.company_id=c AND f.active), '[]'::jsonb),
    'billed_total', (SELECT coalesce(sum(amount),0)::text FROM bmk.student_fees WHERE tenant_id=t AND company_id=c AND status='BILLED'),
    'recent_fees', coalesce((SELECT jsonb_agg(row_to_json(q)) FROM (SELECT sf.id,sf.student_id,sf.fee_item_id,sf.amount,sf.status,sf.ar_invoice_id,sf.due_date FROM bmk.student_fees sf WHERE sf.tenant_id=t AND sf.company_id=c ORDER BY sf.created_at DESC LIMIT 200) q), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_fees_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_fees_workspace(uuid,uuid) TO authenticated;
