-- ===== 0046 — Academic assessment: subjects, assessments, results, moderation/publication (EDU-ACM) =====
-- Vision invariants enforced: results cannot be published before official approval; every mark change is
-- version-logged (result_audit); results are locked once published; mark entry (maker) is separated from
-- approval/publication (admin). Grades use a simple default scale (configurable scales = future slice).
-- Module-gated via require_module('education'). Student data stays tenant+company scoped. Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.subjects (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, grade_level_id uuid, active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code));
ALTER TABLE bmk.subjects ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.assessments (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid, term_id uuid, grade_level_id uuid, subject_id uuid NOT NULL,
  code text NOT NULL, name text NOT NULL, max_marks numeric NOT NULL DEFAULT 100, weight numeric NOT NULL DEFAULT 1,
  assessment_date date, status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','APPROVED','PUBLISHED')),
  approved_by uuid, approved_at timestamptz, published_by uuid, published_at timestamptz,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (company_id, code));
ALTER TABLE bmk.assessments ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.student_results (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id uuid NOT NULL, student_id uuid NOT NULL, marks numeric, grade text,
  entered_by uuid, entered_at timestamptz NOT NULL DEFAULT now(), UNIQUE (assessment_id, student_id));
ALTER TABLE bmk.student_results ENABLE ROW LEVEL SECURITY;

-- append-only version history of mark changes
CREATE TABLE IF NOT EXISTS bmk.result_audit (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_result_id uuid NOT NULL, assessment_id uuid, student_id uuid,
  old_marks numeric, new_marks numeric, changed_by uuid, changed_at timestamptz NOT NULL DEFAULT now(), reason text);
ALTER TABLE bmk.result_audit ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION bmk.result_audit_immutable() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN RAISE EXCEPTION 'bmk.result_audit is append-only; % not permitted', TG_OP USING errcode='42501'; END $fn$;
DROP TRIGGER IF EXISTS trg_result_audit_immutable ON bmk.result_audit;
CREATE TRIGGER trg_result_audit_immutable BEFORE UPDATE OR DELETE ON bmk.result_audit FOR EACH ROW EXECUTE FUNCTION bmk.result_audit_immutable();

-- default letter grade from a percentage (configurable scales are a later slice)
CREATE OR REPLACE FUNCTION bmk.default_grade(p_pct numeric) RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT CASE WHEN p_pct IS NULL THEN NULL WHEN p_pct>=90 THEN 'A' WHEN p_pct>=80 THEN 'B' WHEN p_pct>=70 THEN 'C' WHEN p_pct>=60 THEN 'D' WHEN p_pct>=50 THEN 'E' ELSE 'F' END
$fn$;

CREATE OR REPLACE FUNCTION public.bmk_save_subject(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_grade_level uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.subjects(tenant_id,company_id,code,name,grade_level_id,active) VALUES (t,c,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),p_grade_level,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE UPDATE bmk.subjects SET code=p_code,name=coalesce(nullif(p_name,''),name),grade_level_id=p_grade_level,active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Subject not found' USING errcode='42501'; END IF; END IF;
  PERFORM bmk.set_translations(t,'subject',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_subject(uuid,uuid,uuid,text,text,text,text,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_subject(uuid,uuid,uuid,text,text,text,text,uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_assessment(t uuid, c uuid, p_id uuid, p_year uuid, p_term uuid, p_grade uuid, p_subject uuid, p_code text, p_name text, p_max_marks numeric, p_weight numeric, p_date date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.assessments(tenant_id,company_id,academic_year_id,term_id,grade_level_id,subject_id,code,name,max_marks,weight,assessment_date,created_by) VALUES (t,c,p_year,p_term,p_grade,p_subject,p_code,p_name,coalesce(p_max_marks,100),coalesce(p_weight,1),p_date,auth.uid()) RETURNING id INTO v_id;
  ELSE UPDATE bmk.assessments SET academic_year_id=p_year,term_id=p_term,grade_level_id=p_grade,subject_id=p_subject,code=p_code,name=p_name,max_marks=coalesce(p_max_marks,max_marks),weight=coalesce(p_weight,weight),assessment_date=p_date WHERE id=p_id AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Assessment not found or not editable (must be DRAFT)' USING errcode='42501'; END IF; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_assessment(uuid,uuid,uuid,uuid,uuid,uuid,uuid,text,text,numeric,numeric,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_assessment(uuid,uuid,uuid,uuid,uuid,uuid,uuid,text,text,numeric,numeric,date) TO authenticated;

-- Enter/update a mark. Rejects when the assessment is PUBLISHED (locked). Logs every change to result_audit.
CREATE OR REPLACE FUNCTION public.bmk_enter_result(t uuid, c uuid, p_assessment uuid, p_student uuid, p_marks numeric, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE asm bmk.assessments%rowtype; v_id uuid; v_old numeric; v_grade text; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  SELECT * INTO asm FROM bmk.assessments WHERE id=p_assessment AND tenant_id=t AND company_id=c;
  IF asm.id IS NULL THEN RAISE EXCEPTION 'Assessment not found' USING errcode='22023'; END IF;
  IF asm.status = 'PUBLISHED' THEN RAISE EXCEPTION 'Results are published and locked' USING errcode='42501'; END IF;
  IF p_marks IS NOT NULL AND (p_marks < 0 OR p_marks > asm.max_marks) THEN RAISE EXCEPTION 'Marks % out of range [0, %]', p_marks, asm.max_marks USING errcode='22023'; END IF;
  v_grade := bmk.default_grade(CASE WHEN asm.max_marks>0 THEN p_marks/asm.max_marks*100 ELSE NULL END);
  SELECT id, marks INTO v_id, v_old FROM bmk.student_results WHERE assessment_id=p_assessment AND student_id=p_student;
  IF v_id IS NULL THEN
    INSERT INTO bmk.student_results(tenant_id,company_id,assessment_id,student_id,marks,grade,entered_by) VALUES (t,c,p_assessment,p_student,p_marks,v_grade,auth.uid()) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.student_results SET marks=p_marks, grade=v_grade, entered_by=auth.uid(), entered_at=now() WHERE id=v_id;
  END IF;
  IF v_old IS DISTINCT FROM p_marks THEN
    INSERT INTO bmk.result_audit(tenant_id,company_id,student_result_id,assessment_id,student_id,old_marks,new_marks,changed_by,reason) VALUES (t,c,v_id,p_assessment,p_student,v_old,p_marks,auth.uid(),nullif(p_reason,''));
  END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_enter_result(uuid,uuid,uuid,uuid,numeric,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_enter_result(uuid,uuid,uuid,uuid,numeric,text) TO authenticated;

-- Approve (admin; maker/approver separation): DRAFT -> APPROVED, requires at least one entered result.
CREATE OR REPLACE FUNCTION public.bmk_approve_assessment(t uuid, c uuid, p_assessment uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Only a company admin may approve results' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF NOT EXISTS (SELECT 1 FROM bmk.student_results WHERE assessment_id=p_assessment AND marks IS NOT NULL) THEN RAISE EXCEPTION 'No entered results to approve' USING errcode='22023'; END IF;
  UPDATE bmk.assessments SET status='APPROVED', approved_by=auth.uid(), approved_at=now() WHERE id=p_assessment AND tenant_id=t AND company_id=c AND status='DRAFT' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'Assessment not found or not in DRAFT' USING errcode='22023'; END IF;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_approve_assessment(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_approve_assessment(uuid,uuid,uuid) TO authenticated;

-- Publish (admin): APPROVED -> PUBLISHED. Cannot publish before approval (vision invariant).
CREATE OR REPLACE FUNCTION public.bmk_publish_assessment(t uuid, c uuid, p_assessment uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Only a company admin may publish results' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  UPDATE bmk.assessments SET status='PUBLISHED', published_by=auth.uid(), published_at=now() WHERE id=p_assessment AND tenant_id=t AND company_id=c AND status='APPROVED' RETURNING id INTO v_id;
  IF v_id IS NULL THEN RAISE EXCEPTION 'Assessment must be APPROVED before publishing' USING errcode='22023'; END IF;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_publish_assessment(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_publish_assessment(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_assessment_results(t uuid, c uuid, p_assessment uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); asm bmk.assessments%rowtype; BEGIN
  IF v_read IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  SELECT * INTO asm FROM bmk.assessments WHERE id=p_assessment AND tenant_id=t AND company_id=c;
  IF asm.id IS NULL THEN RAISE EXCEPTION 'Assessment not found' USING errcode='22023'; END IF;
  RETURN jsonb_build_object(
    'assessment', jsonb_build_object('id',asm.id,'code',asm.code,'name',asm.name,'max_marks',asm.max_marks::text,'status',asm.status,'approved_at',asm.approved_at,'published_at',asm.published_at),
    'results', coalesce((SELECT jsonb_agg(jsonb_build_object('student_id',r.student_id,'marks',r.marks::text,'grade',r.grade,'changes',(SELECT count(*) FROM bmk.result_audit ra WHERE ra.student_result_id=r.id)) ORDER BY r.student_id) FROM bmk.student_results r WHERE r.assessment_id=p_assessment), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_assessment_results(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_assessment_results(uuid,uuid,uuid) TO authenticated;
