-- 0074 canonical bank reconciliation: catalog/ACL regression.
\set ON_ERROR_STOP on
DO $bank$
DECLARE sig text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='bmk' AND c.relname='bank_statement_lines' AND c.relrowsecurity) THEN
    RAISE EXCEPTION 'bmk.bank_statement_lines must exist with RLS';
  END IF;
  IF has_table_privilege('authenticated','bmk.bank_statement_lines','SELECT')
     OR has_table_privilege('authenticated','bmk.bank_statement_lines','INSERT')
     OR has_table_privilege('anon','bmk.bank_statement_lines','SELECT') THEN
    RAISE EXCEPTION 'bank statement lines must not be directly accessible';
  END IF;
  FOREACH sig IN ARRAY ARRAY[
    'public.bmk_bank_reconciliation_workspace(uuid,uuid)',
    'public.bmk_import_bank_statement_lines(uuid,uuid,uuid,jsonb)',
    'public.bmk_match_bank_statement_line(uuid,uuid,uuid,uuid,integer)'] LOOP
    IF to_regprocedure(sig) IS NULL
       OR NOT has_function_privilege('authenticated',sig,'EXECUTE')
       OR has_function_privilege('anon',sig,'EXECUTE') THEN
      RAISE EXCEPTION 'canonical bank reconciliation RPC ACL mismatch: %',sig;
    END IF;
  END LOOP;
  FOREACH sig IN ARRAY ARRAY[
    'public.bmk_import_bank_statement_lines(uuid,uuid,jsonb)',
    'public.bmk_match_bank_statement_line(uuid,uuid,uuid)'] LOOP
    IF has_function_privilege('authenticated',sig,'EXECUTE')
       OR has_function_privilege('anon',sig,'EXECUTE') THEN
      RAISE EXCEPTION 'legacy-table bank RPC must stay revoked: %',sig;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: canonical bank reconciliation ACLs';
END $bank$;
