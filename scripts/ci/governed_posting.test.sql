-- 0071 governed posting + bank import/match: catalog/ACL regression.
\set ON_ERROR_STOP on
DO $gov$
DECLARE sig text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='bmk' AND c.relname='governed_posting_requests' AND c.relrowsecurity) THEN
    RAISE EXCEPTION 'governed_posting_requests must exist with RLS';
  END IF;
  IF has_table_privilege('authenticated','bmk.governed_posting_requests','SELECT')
     OR has_table_privilege('anon','bmk.governed_posting_requests','SELECT') THEN
    RAISE EXCEPTION 'governed requests must not be directly readable';
  END IF;
  FOREACH sig IN ARRAY ARRAY[
    'public.bmk_governed_posting_workspace(uuid,uuid)',
    'public.bmk_request_governed_posting(uuid,uuid,text,uuid,date,text,jsonb)',
    'public.bmk_action_governed_posting(uuid,uuid,uuid,text,text)',
    'public.bmk_import_bank_statement_lines(uuid,uuid,jsonb)',
    'public.bmk_match_bank_statement_line(uuid,uuid,uuid)'] LOOP
    IF to_regprocedure(sig) IS NULL
       OR NOT has_function_privilege('authenticated',sig,'EXECUTE')
       OR has_function_privilege('anon',sig,'EXECUTE') THEN
      RAISE EXCEPTION 'governed RPC ACL mismatch: %',sig;
    END IF;
  END LOOP;
  FOREACH sig IN ARRAY ARRAY[
    'public.bmk_post_ar_receipt(uuid,uuid,uuid,uuid)',
    'public.bmk_post_ap_payment(uuid,uuid,uuid,uuid)'] LOOP
    IF has_function_privilege('authenticated',sig,'EXECUTE')
       OR has_function_privilege('anon',sig,'EXECUTE') THEN
      RAISE EXCEPTION 'direct treasury poster must stay revoked: %',sig;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: governed posting ACLs';
END $gov$;
