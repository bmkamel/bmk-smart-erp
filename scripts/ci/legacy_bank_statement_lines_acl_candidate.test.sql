-- Disposable PostgreSQL regression for the legacy bank-statement write surface.
-- Demonstrates the replay baseline, applies only a rollback-only candidate, and
-- verifies API-role denial without touching live data or migrations.
\set ON_ERROR_STOP on
BEGIN;
DO $seed$
DECLARE
  tenant_a uuid:=gen_random_uuid(); tenant_b uuid:=gen_random_uuid();
  group_a uuid:=gen_random_uuid(); group_b uuid:=gen_random_uuid();
  company_a uuid:=gen_random_uuid(); company_b uuid:=gen_random_uuid(); company_a2 uuid:=gen_random_uuid();
  multi_user uuid:=gen_random_uuid(); cross_group_user uuid:=gen_random_uuid(); admin_user uuid:=gen_random_uuid();
  auth_user uuid:=gen_random_uuid(); account_a uuid:=gen_random_uuid(); account_b uuid:=gen_random_uuid();
  entry_b uuid:=gen_random_uuid(); line_b uuid:=gen_random_uuid(); cash_a uuid:=gen_random_uuid(); cash_b uuid:=gen_random_uuid();
BEGIN
  INSERT INTO public.tenants(id,code,name_en,name_ar) VALUES
    (tenant_a,'ACL-A-'||tenant_a::text,'ACL A','ACL A'),
    (tenant_b,'ACL-B-'||tenant_b::text,'ACL B','ACL B');
  INSERT INTO public.groups(id,tenant_id,code,name_en,name_ar) VALUES
    (group_a,tenant_a,'G-A','Group A','Group A'),(group_b,tenant_b,'G-B','Group B','Group B');
  INSERT INTO public.companies(id,group_id,code,name_en,name_ar) VALUES
    (company_a,group_a,'C-A','Company A','Company A'),(company_b,group_b,'C-B','Company B','Company B'),
    (company_a2,group_a,'C-A2','Company A2','Company A2');
  INSERT INTO auth.users(id,email) VALUES
    (auth_user,'bank-acl-'||auth_user::text||'@example.invalid'),
    (multi_user,'bank-multi-'||multi_user::text||'@example.invalid'),
    (cross_group_user,'bank-cross-'||cross_group_user::text||'@example.invalid'),
    (admin_user,'bank-admin-'||admin_user::text||'@example.invalid');
  INSERT INTO public.user_company_scopes(user_id,company_id) VALUES
    (multi_user,company_a),(multi_user,company_a2),
    (cross_group_user,company_a),(cross_group_user,company_b);
  INSERT INTO public.user_roles(user_id,role) VALUES(admin_user,'system_admin');
  INSERT INTO public.user_company_scopes(user_id,company_id) VALUES(auth_user,company_a);
  INSERT INTO public.accounts(id,company_id,code,name_en,name_ar,type) VALUES
    (account_a,company_a,'1000','Cash','Cash','asset'),
    (account_b,company_b,'1000','Cash','Cash','asset');
  INSERT INTO public.journal_entries(id,company_id,entry_date,memo,created_by)
    VALUES(entry_b,company_b,current_date,'Foreign company statement reference',auth_user);
  INSERT INTO public.journal_lines(id,entry_id,account_id,debit,credit)
    VALUES(line_b,entry_b,account_b,10,0);
  INSERT INTO public.cash_accounts(id,company_id,gl_account_id,kind,name_en,name_ar) VALUES
    (cash_a,company_a,account_a,'bank','Company A cash','Company A cash'),
    (cash_b,company_b,account_b,'bank','Company B cash','Company B cash');
  INSERT INTO public.bank_statement_lines(company_id,cash_account_id,txn_date,description,amount,matched_line_id)
    VALUES(company_b,cash_b,current_date,'foreign company statement row',9,line_b);
  INSERT INTO public.bank_statement_lines(company_id,cash_account_id,txn_date,description,amount)
    VALUES(company_a2,cash_a,current_date,'same-group intercompany statement row',11);
  INSERT INTO public.bank_statement_lines(company_id,cash_account_id,txn_date,description,amount)
    VALUES(company_a,cash_a,current_date,'cross-company reference probe',10);
  PERFORM set_config('test.uid',auth_user::text,true);
  PERFORM set_config('test.multi_uid',multi_user::text,true);
  PERFORM set_config('test.cross_uid',cross_group_user::text,true);
  PERFORM set_config('test.admin_uid',admin_user::text,true);
  PERFORM set_config('test.bank_company_a',company_a::text,true);
  PERFORM set_config('test.bank_cash_a',cash_a::text,true);
  PERFORM set_config('test.bank_foreign_line',line_b::text,true);
END $seed$;

-- Migration 0066 is already in the chain; re-applying the candidate proves idempotency.
\ir candidates/legacy_bank_statement_lines_acl.sql

SET LOCAL ROLE authenticated;
DO $test$
DECLARE
  relation_id oid := 'public.bank_statement_lines'::regclass;
  privilege_name text;
BEGIN
  IF NOT has_table_privilege('authenticated',relation_id,'SELECT') THEN
    RAISE EXCEPTION 'Authenticated scoped read compatibility must be preserved';
  END IF;
  FOREACH privilege_name IN ARRAY ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'] LOOP
    IF has_table_privilege('authenticated',relation_id,privilege_name)
       OR has_table_privilege('anon',relation_id,privilege_name) THEN
      RAISE EXCEPTION 'Direct API write/DDL privilege remains: %', privilege_name;
    END IF;
  END LOOP;
  IF has_table_privilege('anon',relation_id,'SELECT') THEN
    RAISE EXCEPTION 'Anonymous bank-statement reads must remain denied';
  END IF;
  -- The authenticated fixture is scoped only to company A. Row-level security
  -- must hide both company B's statement and its referenced journal line.
  IF (SELECT count(*) FROM public.bank_statement_lines
      WHERE description='cross-company reference probe'
        AND company_id=current_setting('test.bank_company_a')::uuid) <> 1 THEN
    RAISE EXCEPTION 'Company A must retain read access to its own statement row';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bank_statement_lines
             WHERE description='foreign company statement row') THEN
    RAISE EXCEPTION 'Company A read a company B bank-statement row';
  END IF;
  -- 0080: legacy journal tables have no direct client read at all, so the
  -- foreign-reference read must be denied outright (not merely RLS-empty).
  BEGIN
    PERFORM 1 FROM public.journal_lines
      WHERE id=current_setting('test.bank_foreign_line')::uuid;
    RAISE EXCEPTION 'Company A read a company B journal line through its foreign reference';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
    IF NOT has_table_privilege('service_role',relation_id,privilege_name) THEN
      RAISE EXCEPTION 'Server-owned reconciliation access was removed: %', privilege_name;
    END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relname='bank_statement_lines' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Existing company-scope RLS must remain enabled';
  END IF;
  BEGIN
    INSERT INTO public.bank_statement_lines(company_id,cash_account_id,txn_date,description,amount,matched_line_id)
    VALUES(current_setting('test.bank_company_a')::uuid,current_setting('test.bank_cash_a')::uuid,
           current_date,'blocked cross-company reference probe',7,current_setting('test.bank_foreign_line')::uuid);
    RAISE EXCEPTION 'Authenticated client wrote a bank-statement line after the ACL candidate';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    UPDATE public.bank_statement_lines
      SET matched_line_id=current_setting('test.bank_foreign_line')::uuid
      WHERE description='cross-company reference probe';
    RAISE EXCEPTION 'Authenticated client updated a bank-statement line after ACL revocation';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  BEGIN
    DELETE FROM public.bank_statement_lines
      WHERE description='cross-company reference probe';
    RAISE EXCEPTION 'Authenticated client deleted a bank-statement line after ACL revocation';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  IF EXISTS (SELECT 1 FROM public.bank_statement_lines WHERE description='blocked cross-company reference probe') THEN
    RAISE EXCEPTION 'Denied bank-statement write left persistent state';
  END IF;
  -- Positive: explicit scopes to two companies in the same group (intercompany).
  PERFORM set_config('test.uid',current_setting('test.multi_uid'),true);
  IF (SELECT count(*) FROM public.bank_statement_lines WHERE description IN ('cross-company reference probe','same-group intercompany statement row')) <> 2 THEN
    RAISE EXCEPTION 'Same-group multi-company user must read both scoped companies';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bank_statement_lines WHERE description='foreign company statement row') THEN
    RAISE EXCEPTION 'Same-group multi-company user read another group';
  END IF;
  -- Negative: scopes spanning different groups fail closed.
  PERFORM set_config('test.uid',current_setting('test.cross_uid'),true);
  IF EXISTS (SELECT 1 FROM public.bank_statement_lines) THEN
    RAISE EXCEPTION 'Cross-group scoped user must fail closed';
  END IF;
  -- Negative: system_admin without explicit company scope gets no blanket access.
  PERFORM set_config('test.uid',current_setting('test.admin_uid'),true);
  IF EXISTS (SELECT 1 FROM public.bank_statement_lines) THEN
    RAISE EXCEPTION 'Unscoped system_admin read bank-statement lines';
  END IF;
  RAISE NOTICE 'PASS: scoped reads, same-group intercompany positive, cross-group/admin negative, write denial, server grants and RLS retained';
END $test$;
RESET ROLE;
ROLLBACK;
