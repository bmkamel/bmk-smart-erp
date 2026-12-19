-- Disposable PostgreSQL review candidate only; all ACL changes roll back.
\set ON_ERROR_STOP on
BEGIN;

-- 0070 applied in chain: direct writes must already be closed.

DO $acl$
DECLARE role_name text; privilege_name text;
BEGIN
  -- 0080: legacy finance tables have no direct client read at all.
  IF has_table_privilege('authenticated', 'public.accounts', 'SELECT')
     OR has_table_privilege('anon', 'public.accounts', 'SELECT') THEN
    RAISE EXCEPTION 'Direct client account reads must be closed (0080)';
  END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    FOREACH privilege_name IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
      IF has_table_privilege(role_name, 'public.accounts', privilege_name) THEN
        RAISE EXCEPTION 'Direct account-table privilege remains: %.%', role_name, privilege_name;
      END IF;
    END LOOP;
  END LOOP;
  IF NOT has_table_privilege('service_role','public.accounts','INSERT')
     OR NOT has_table_privilege('service_role','public.accounts','UPDATE')
     OR NOT has_table_privilege('service_role','public.accounts','DELETE') THEN
    RAISE EXCEPTION 'Server-owned account setup privileges must remain available';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='accounts' AND c.relrowsecurity
  ) OR EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='accounts' AND cmd='SELECT'
      AND policyname='scoped read'
  ) THEN
    RAISE EXCEPTION 'RLS must stay on with no scoped-read policy (0080)';
  END IF;
END
$acl$;

SET LOCAL ROLE authenticated;
DO $negative$
DECLARE insert_denied boolean := false; update_denied boolean := false; delete_denied boolean := false;
BEGIN
  BEGIN
    INSERT INTO public.accounts(company_id,code,name_en,name_ar,type)
      VALUES (gen_random_uuid(),'CI-DIRECT','CI','CI','asset');
  EXCEPTION WHEN insufficient_privilege THEN insert_denied := true;
  END;
  BEGIN
    UPDATE public.accounts SET is_postable=false WHERE false;
  EXCEPTION WHEN insufficient_privilege THEN update_denied := true;
  END;
  BEGIN
    DELETE FROM public.accounts WHERE false;
  EXCEPTION WHEN insufficient_privilege THEN delete_denied := true;
  END;
  IF NOT insert_denied OR NOT update_denied OR NOT delete_denied THEN
    RAISE EXCEPTION 'Authenticated direct INSERT/UPDATE/DELETE on legacy accounts must fail';
  END IF;
END
$negative$;
RESET ROLE;

ROLLBACK;
