-- ===== 0044 — Education shared core (Phase 3, EDU-ACM/SCH foundation) =====
-- Academic structure (years/terms/grade levels/sections), students, guardians and links, and enrollment,
-- on the shared backbone. Module-gated via require_module('education'); bilingual names via bmk.translations;
-- dual codes via display_code. Student/guardian data is tenant+company scoped. Fees/finance are handled by
-- the shared AR engine in a later migration (no second ledger). Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.academic_years (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, starts_on date, ends_on date,
  is_current boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code));
ALTER TABLE bmk.academic_years ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.academic_terms (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid NOT NULL, code text NOT NULL, name text NOT NULL, starts_on date, ends_on date,
  UNIQUE (academic_year_id, code));
ALTER TABLE bmk.academic_terms ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.grade_levels (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, sort int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code));
ALTER TABLE bmk.grade_levels ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.sections (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid NOT NULL, grade_level_id uuid NOT NULL, code text NOT NULL, name text NOT NULL,
  capacity int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
  UNIQUE (academic_year_id, grade_level_id, code));
ALTER TABLE bmk.sections ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.students (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_no text NOT NULL, display_code text, name text NOT NULL, dob date, gender text,
  national_id text, customer_id uuid, status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE','GRADUATED','WITHDRAWN')),
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, student_no));
ALTER TABLE bmk.students ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.guardians (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, phone text, email text, national_id text, active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code));
ALTER TABLE bmk.guardians ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.student_guardians (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL, guardian_id uuid NOT NULL, relationship text, is_primary boolean NOT NULL DEFAULT false,
  UNIQUE (student_id, guardian_id));
ALTER TABLE bmk.student_guardians ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.enrollments (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL, academic_year_id uuid NOT NULL, grade_level_id uuid NOT NULL, section_id uuid,
  status text NOT NULL DEFAULT 'ENROLLED' CHECK (status IN ('ENROLLED','PROMOTED','REPEATED','TRANSFERRED','WITHDRAWN')),
  enrolled_on date NOT NULL DEFAULT current_date, created_by uuid,
  UNIQUE (student_id, academic_year_id));
ALTER TABLE bmk.enrollments ENABLE ROW LEVEL SECURITY;

-- authorization helper for education writes
CREATE OR REPLACE FUNCTION bmk.edu_can_write(t uuid, c uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT (bmk.journal_actor(t,c,NULL,'ledger.read') IS NOT NULL OR bmk.can_admin_company(auth.uid(),t,c))
$fn$;

CREATE OR REPLACE FUNCTION public.bmk_save_academic_year(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_starts date, p_ends date, p_is_current boolean, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN
    INSERT INTO bmk.academic_years(tenant_id,company_id,code,name,starts_on,ends_on,is_current,active) VALUES (t,c,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),p_starts,p_ends,coalesce(p_is_current,false),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.academic_years SET code=p_code,name=coalesce(nullif(p_name,''),name),starts_on=p_starts,ends_on=p_ends,is_current=coalesce(p_is_current,is_current),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Academic year not found' USING errcode='42501'; END IF;
  END IF;
  IF coalesce(p_is_current,false) THEN UPDATE bmk.academic_years SET is_current=false WHERE tenant_id=t AND company_id=c AND id<>v_id; END IF;
  PERFORM bmk.set_translations(t,'academic_year',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_academic_year(uuid,uuid,uuid,text,text,text,text,date,date,boolean,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_academic_year(uuid,uuid,uuid,text,text,text,text,date,date,boolean,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_term(t uuid, c uuid, p_id uuid, p_year uuid, p_code text, p_name text, p_starts date, p_ends date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.academic_terms(tenant_id,company_id,academic_year_id,code,name,starts_on,ends_on) VALUES (t,c,p_year,p_code,p_name,p_starts,p_ends) RETURNING id INTO v_id;
  ELSE UPDATE bmk.academic_terms SET academic_year_id=p_year,code=p_code,name=p_name,starts_on=p_starts,ends_on=p_ends WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Term not found' USING errcode='42501'; END IF; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_term(uuid,uuid,uuid,uuid,text,text,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_term(uuid,uuid,uuid,uuid,text,text,date,date) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_grade_level(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_sort int, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.grade_levels(tenant_id,company_id,code,name,sort,active) VALUES (t,c,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),coalesce(p_sort,0),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE UPDATE bmk.grade_levels SET code=p_code,name=coalesce(nullif(p_name,''),name),sort=coalesce(p_sort,sort),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Grade level not found' USING errcode='42501'; END IF; END IF;
  PERFORM bmk.set_translations(t,'grade_level',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_grade_level(uuid,uuid,uuid,text,text,text,text,int,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_grade_level(uuid,uuid,uuid,text,text,text,text,int,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_section(t uuid, c uuid, p_id uuid, p_year uuid, p_grade uuid, p_code text, p_name text, p_capacity int, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.sections(tenant_id,company_id,academic_year_id,grade_level_id,code,name,capacity,active) VALUES (t,c,p_year,p_grade,p_code,p_name,coalesce(p_capacity,0),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE UPDATE bmk.sections SET academic_year_id=p_year,grade_level_id=p_grade,code=p_code,name=p_name,capacity=coalesce(p_capacity,capacity),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Section not found' USING errcode='42501'; END IF; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_section(uuid,uuid,uuid,uuid,uuid,text,text,int,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_section(uuid,uuid,uuid,uuid,uuid,text,text,int,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_guardian(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_phone text, p_email text, p_national_id text, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.guardians(tenant_id,company_id,code,name,phone,email,national_id,active) VALUES (t,c,p_code,p_name,nullif(p_phone,''),nullif(p_email,''),nullif(p_national_id,''),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE UPDATE bmk.guardians SET code=p_code,name=p_name,phone=nullif(p_phone,''),email=nullif(p_email,''),national_id=nullif(p_national_id,''),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Guardian not found' USING errcode='42501'; END IF; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_guardian(uuid,uuid,uuid,text,text,text,text,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_guardian(uuid,uuid,uuid,text,text,text,text,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_student(t uuid, c uuid, p_id uuid, p_student_no text, p_name text, p_name_ar text, p_name_en text, p_dob date, p_gender text, p_national_id text, p_customer_id uuid, p_status text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_disp text; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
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
  INSERT INTO bmk.student_guardians(tenant_id,company_id,student_id,guardian_id,relationship,is_primary) VALUES (t,c,p_student,p_guardian,nullif(p_relationship,''),coalesce(p_is_primary,false))
    ON CONFLICT (student_id, guardian_id) DO UPDATE SET relationship=excluded.relationship, is_primary=excluded.is_primary RETURNING id INTO v_id;
  IF coalesce(p_is_primary,false) THEN UPDATE bmk.student_guardians SET is_primary=false WHERE student_id=p_student AND id<>v_id; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_link_guardian(uuid,uuid,uuid,uuid,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_link_guardian(uuid,uuid,uuid,uuid,text,boolean) TO authenticated;

-- Enroll a student for a year/grade/section, enforcing section capacity and one enrollment per year.
CREATE OR REPLACE FUNCTION public.bmk_enroll_student(t uuid, c uuid, p_student uuid, p_year uuid, p_grade uuid, p_section uuid, p_enrolled_on date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_cap int; v_used int; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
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

CREATE OR REPLACE FUNCTION public.bmk_education_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  RETURN jsonb_build_object(
    'academic_years', coalesce((SELECT jsonb_agg(jsonb_build_object('id',y.id,'code',y.code,'name',y.name,'starts_on',y.starts_on,'ends_on',y.ends_on,'is_current',y.is_current) ORDER BY y.starts_on DESC NULLS LAST, y.code) FROM bmk.academic_years y WHERE y.tenant_id=t AND y.company_id=c AND y.active), '[]'::jsonb),
    'grade_levels', coalesce((SELECT jsonb_agg(jsonb_build_object('id',g.id,'code',g.code,'name',g.name,'sort',g.sort) ORDER BY g.sort, g.code) FROM bmk.grade_levels g WHERE g.tenant_id=t AND g.company_id=c AND g.active), '[]'::jsonb),
    'sections', coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'academic_year_id',s.academic_year_id,'grade_level_id',s.grade_level_id,'code',s.code,'name',s.name,'capacity',s.capacity,'enrolled',(SELECT count(*) FROM bmk.enrollments e WHERE e.section_id=s.id AND e.status IN ('ENROLLED','REPEATED'))) ORDER BY s.code) FROM bmk.sections s WHERE s.tenant_id=t AND s.company_id=c AND s.active), '[]'::jsonb),
    'students_count', (SELECT count(*) FROM bmk.students st WHERE st.tenant_id=t AND st.company_id=c AND st.status='ACTIVE'),
    'students', coalesce((SELECT jsonb_agg(row_to_json(q)) FROM (SELECT st.id,st.student_no,st.display_code,st.name,st.status,st.customer_id FROM bmk.students st WHERE st.tenant_id=t AND st.company_id=c ORDER BY st.student_no LIMIT 500) q), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_education_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_education_workspace(uuid,uuid) TO authenticated;
