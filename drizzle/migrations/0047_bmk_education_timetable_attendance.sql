-- ===== 0047 — Timetabling (conflict-free) + attendance (EDU-ACM) =====
-- Teachers, rooms, timetable slots with teacher/room/section double-booking prevention, and daily
-- attendance per section. Module-gated via require_module('education'). Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.teachers (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, email text, phone text, user_id uuid, active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code));
ALTER TABLE bmk.teachers ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.rooms (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, capacity int NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code));
ALTER TABLE bmk.rooms ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.timetable_slots (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid NOT NULL, term_id uuid, section_id uuid NOT NULL, subject_id uuid,
  teacher_id uuid, room_id uuid, day_of_week int NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time time NOT NULL, end_time time NOT NULL CHECK (end_time > start_time),
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE bmk.timetable_slots ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS ix_timetable_lookup ON bmk.timetable_slots (company_id, academic_year_id, day_of_week);

CREATE TABLE IF NOT EXISTS bmk.attendance (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id uuid NOT NULL, student_id uuid NOT NULL, attendance_date date NOT NULL,
  status text NOT NULL DEFAULT 'PRESENT' CHECK (status IN ('PRESENT','ABSENT','LATE','EXCUSED')),
  note text, recorded_by uuid, recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (section_id, student_id, attendance_date));
ALTER TABLE bmk.attendance ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bmk_save_teacher(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_email text, p_phone text, p_user_id uuid, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.teachers(tenant_id,company_id,code,name,email,phone,user_id,active) VALUES (t,c,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),nullif(p_email,''),nullif(p_phone,''),p_user_id,coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE UPDATE bmk.teachers SET code=p_code,name=coalesce(nullif(p_name,''),name),email=nullif(p_email,''),phone=nullif(p_phone,''),user_id=p_user_id,active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Teacher not found' USING errcode='42501'; END IF; END IF;
  PERFORM bmk.set_translations(t,'teacher',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_teacher(uuid,uuid,uuid,text,text,text,text,text,text,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_teacher(uuid,uuid,uuid,text,text,text,text,text,text,uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_room(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_capacity int, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_id IS NULL THEN INSERT INTO bmk.rooms(tenant_id,company_id,code,name,capacity,active) VALUES (t,c,p_code,p_name,coalesce(p_capacity,0),coalesce(p_active,true)) RETURNING id INTO v_id;
  ELSE UPDATE bmk.rooms SET code=p_code,name=p_name,capacity=coalesce(p_capacity,capacity),active=coalesce(p_active,true) WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Room not found' USING errcode='42501'; END IF; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_room(uuid,uuid,uuid,text,text,int,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_room(uuid,uuid,uuid,text,text,int,boolean) TO authenticated;

-- Save a timetable slot, rejecting teacher/room/section double-booking (overlapping time on the same day
-- within the same academic year). Overlap: start < other.end AND other.start < end.
CREATE OR REPLACE FUNCTION public.bmk_save_timetable_slot(t uuid, c uuid, p_id uuid, p_year uuid, p_term uuid, p_section uuid, p_subject uuid, p_teacher uuid, p_room uuid, p_dow int, p_start time, p_end time)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_id uuid; v_conflict text; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  IF p_end <= p_start THEN RAISE EXCEPTION 'end_time must be after start_time' USING errcode='22023'; END IF;
  SELECT CASE WHEN s.section_id=p_section THEN 'section' WHEN s.teacher_id=p_teacher THEN 'teacher' WHEN s.room_id=p_room THEN 'room' END
    INTO v_conflict
    FROM bmk.timetable_slots s
    WHERE s.tenant_id=t AND s.company_id=c AND s.academic_year_id=p_year AND s.day_of_week=p_dow
      AND (p_id IS NULL OR s.id<>p_id)
      AND s.start_time < p_end AND p_start < s.end_time
      AND ( s.section_id=p_section
            OR (p_teacher IS NOT NULL AND s.teacher_id=p_teacher)
            OR (p_room IS NOT NULL AND s.room_id=p_room) )
    ORDER BY CASE WHEN s.section_id=p_section THEN 1 WHEN s.teacher_id=p_teacher THEN 2 ELSE 3 END
    LIMIT 1;
  IF v_conflict IS NOT NULL THEN RAISE EXCEPTION 'Timetable conflict: % is already booked in an overlapping slot', v_conflict USING errcode='22023'; END IF;
  IF p_id IS NULL THEN INSERT INTO bmk.timetable_slots(tenant_id,company_id,academic_year_id,term_id,section_id,subject_id,teacher_id,room_id,day_of_week,start_time,end_time,created_by) VALUES (t,c,p_year,p_term,p_section,p_subject,p_teacher,p_room,p_dow,p_start,p_end,auth.uid()) RETURNING id INTO v_id;
  ELSE UPDATE bmk.timetable_slots SET academic_year_id=p_year,term_id=p_term,section_id=p_section,subject_id=p_subject,teacher_id=p_teacher,room_id=p_room,day_of_week=p_dow,start_time=p_start,end_time=p_end WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id; IF v_id IS NULL THEN RAISE EXCEPTION 'Slot not found' USING errcode='42501'; END IF; END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_timetable_slot(uuid,uuid,uuid,uuid,uuid,uuid,uuid,uuid,uuid,int,time,time) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_timetable_slot(uuid,uuid,uuid,uuid,uuid,uuid,uuid,uuid,uuid,int,time,time) TO authenticated;

-- Record attendance for a section/date. p_rows: [{student_id,status,note}]. Upserts per student/day.
CREATE OR REPLACE FUNCTION public.bmk_record_attendance(t uuid, c uuid, p_section uuid, p_date date, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE x jsonb; v_n int := 0; v_status text; BEGIN
  IF NOT bmk.edu_can_write(t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  FOR x IN SELECT * FROM jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) LOOP
    v_status := upper(coalesce(nullif(x->>'status',''),'PRESENT'));
    IF v_status NOT IN ('PRESENT','ABSENT','LATE','EXCUSED') THEN RAISE EXCEPTION 'Invalid status %', v_status USING errcode='22023'; END IF;
    INSERT INTO bmk.attendance(tenant_id,company_id,section_id,student_id,attendance_date,status,note,recorded_by)
      VALUES (t,c,p_section,(x->>'student_id')::uuid,p_date,v_status,nullif(x->>'note',''),auth.uid())
      ON CONFLICT (section_id, student_id, attendance_date) DO UPDATE SET status=excluded.status, note=excluded.note, recorded_by=excluded.recorded_by, recorded_at=now();
    v_n := v_n+1;
  END LOOP;
  RETURN jsonb_build_object('recorded', v_n);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_record_attendance(uuid,uuid,uuid,date,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_record_attendance(uuid,uuid,uuid,date,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_timetable_workspace(t uuid, c uuid, p_year uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'education');
  RETURN jsonb_build_object(
    'teachers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',te.id,'code',te.code,'name',te.name) ORDER BY te.code) FROM bmk.teachers te WHERE te.tenant_id=t AND te.company_id=c AND te.active), '[]'::jsonb),
    'rooms', coalesce((SELECT jsonb_agg(jsonb_build_object('id',rm.id,'code',rm.code,'name',rm.name,'capacity',rm.capacity) ORDER BY rm.code) FROM bmk.rooms rm WHERE rm.tenant_id=t AND rm.company_id=c AND rm.active), '[]'::jsonb),
    'slots', coalesce((SELECT jsonb_agg(jsonb_build_object('id',sl.id,'section_id',sl.section_id,'subject_id',sl.subject_id,'teacher_id',sl.teacher_id,'room_id',sl.room_id,'day_of_week',sl.day_of_week,'start_time',sl.start_time::text,'end_time',sl.end_time::text) ORDER BY sl.day_of_week, sl.start_time) FROM bmk.timetable_slots sl WHERE sl.tenant_id=t AND sl.company_id=c AND (p_year IS NULL OR sl.academic_year_id=p_year)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_timetable_workspace(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_timetable_workspace(uuid,uuid,uuid) TO authenticated;
