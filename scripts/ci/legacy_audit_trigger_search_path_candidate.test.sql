-- Disposable PostgreSQL only. Reproduce audit diversion through an authenticated
-- temporary relation, then verify a schema-qualified SECURITY DEFINER candidate.
-- The candidate DDL and seeded records are rolled back at the end.
\set ON_ERROR_STOP on
BEGIN;
-- 0070 closed direct account writes and 0080 closed direct reads; grant
-- SELECT+UPDATE inside this rollback-only transaction solely to exercise
-- the audit trigger path (UPDATE ... WHERE needs SELECT on the key column).
GRANT SELECT, UPDATE ON public.accounts TO authenticated;
-- 0080 also dropped the scoped policies; without one RLS makes the UPDATE
-- affect zero rows and the trigger never fires. Rollback-only test policy.
CREATE POLICY "ci audit trigger probe" ON public.accounts
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "ci audit trigger probe read" ON public.accounts
  FOR SELECT TO authenticated USING (true);

DO $fixture$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
  IF NOT has_database_privilege('authenticated', current_database(), 'TEMP') THEN
    RAISE EXCEPTION 'Fixture role must model the authenticated TEMP privilege';
  END IF;
END $fixture$;

INSERT INTO public.tenants (id, code, name_en, name_ar)
VALUES ('00000000-0000-4000-8000-000000000111', 'audit-path-tenant', 'Audit path test', 'اختبار مسار التدقيق');
INSERT INTO public.groups (id, tenant_id, code, name_en, name_ar)
VALUES ('00000000-0000-4000-8000-000000000211', '00000000-0000-4000-8000-000000000111', 'audit-path-group', 'Audit path group', 'مجموعة اختبار التدقيق');
INSERT INTO public.companies (id, group_id, code, name_en, name_ar)
VALUES ('00000000-0000-4000-8000-000000000311', '00000000-0000-4000-8000-000000000211', 'audit-path-company', 'Audit path company', 'شركة اختبار التدقيق');
INSERT INTO public.user_company_scopes (user_id, company_id)
VALUES ('00000000-0000-4000-8000-000000000411', '00000000-0000-4000-8000-000000000311');
INSERT INTO public.accounts (id, company_id, code, name_en, name_ar, type)
VALUES ('00000000-0000-4000-8000-000000000511', '00000000-0000-4000-8000-000000000311', 'audit-path-cash', 'Cash', 'نقدية', 'asset');

SELECT set_config('test.uid', '00000000-0000-4000-8000-000000000411', true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE audit_log (
  company_id uuid,
  table_name text,
  row_id uuid,
  action text,
  actor uuid,
  old_data jsonb,
  new_data jsonb,
  at timestamptz DEFAULT now()
);
CREATE TEMP TABLE audit_baseline_counts (
  diverted_events integer NOT NULL,
  canonical_events integer NOT NULL
);
UPDATE public.accounts SET name_en = 'Legacy path update' WHERE id = '00000000-0000-4000-8000-000000000511';

DO $reproduction$
DECLARE
  diverted_events integer;
  canonical_events integer;
BEGIN
  SELECT count(*) INTO diverted_events FROM pg_temp.audit_log
  WHERE table_name = 'accounts' AND row_id = '00000000-0000-4000-8000-000000000511' AND action = 'UPDATE';
  SELECT count(*) INTO canonical_events FROM public.audit_log
  WHERE company_id = '00000000-0000-4000-8000-000000000311'
    AND table_name = 'accounts' AND row_id = '00000000-0000-4000-8000-000000000511' AND action = 'UPDATE';
  IF (diverted_events, canonical_events) NOT IN ((1, 0), (0, 1)) THEN
    RAISE EXCEPTION 'Unexpected baseline audit routing (temporary %, canonical %)',
      diverted_events, canonical_events;
  END IF;
  INSERT INTO pg_temp.audit_baseline_counts (diverted_events, canonical_events)
  VALUES (diverted_events, canonical_events);
  IF diverted_events = 1 THEN
    RAISE NOTICE 'Reproduced legacy audit diversion into authenticated temporary relation';
  ELSE
    RAISE NOTICE 'Audit helper already writes canonically before candidate';
  END IF;
END $reproduction$;

RESET ROLE;
\ir candidates/legacy_audit_trigger_search_path.sql
SET LOCAL ROLE authenticated;
UPDATE public.accounts SET name_ar = 'تحديث المسار الآمن' WHERE id = '00000000-0000-4000-8000-000000000511';

DO $assertions$
DECLARE
  diverted_events integer;
  canonical_events integer;
  baseline_diverted integer;
  baseline_canonical integer;
  options text[];
BEGIN
  SELECT audit_baseline_counts.diverted_events, audit_baseline_counts.canonical_events
    INTO baseline_diverted, baseline_canonical
    FROM pg_temp.audit_baseline_counts;
  SELECT count(*) INTO diverted_events FROM pg_temp.audit_log
  WHERE table_name = 'accounts' AND row_id = '00000000-0000-4000-8000-000000000511' AND action = 'UPDATE';
  SELECT count(*) INTO canonical_events FROM public.audit_log
  WHERE company_id = '00000000-0000-4000-8000-000000000311'
    AND table_name = 'accounts' AND row_id = '00000000-0000-4000-8000-000000000511' AND action = 'UPDATE';
  SELECT proconfig INTO options FROM pg_catalog.pg_proc
  WHERE oid = 'public.write_audit()'::regprocedure;
  IF diverted_events <> baseline_diverted OR canonical_events <> baseline_canonical + 1 THEN
    RAISE EXCEPTION 'Audit not canonical after candidate (baseline temp/public %, %; after %, %)',
      baseline_diverted, baseline_canonical, diverted_events, canonical_events;
  END IF;
  IF NOT coalesce(options @> ARRAY['search_path=""'], false) THEN
    RAISE EXCEPTION 'Candidate did not pin an empty search_path: %', options;
  END IF;
  RAISE NOTICE 'PASS: authenticated temporary relations cannot divert SECURITY DEFINER audit writes';
END $assertions$;

RESET ROLE;
ROLLBACK;
