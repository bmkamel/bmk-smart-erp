-- 0075 governed depreciation/recurring generation: catalog/ACL regression.
\set ON_ERROR_STOP on
DO $gen$
DECLARE sig text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='bmk' AND table_name='governed_posting_requests'
      AND column_name IN ('source_type','source_id','source_payload')
    GROUP BY table_name HAVING count(*)=3) THEN
    RAISE EXCEPTION 'governed source linkage columns missing';
  END IF;
  IF to_regclass('bmk.governed_posting_source_uidx') IS NULL THEN
    RAISE EXCEPTION 'governed source duplicate guard index missing';
  END IF;
  FOREACH sig IN ARRAY ARRAY[
    'public.bmk_generate_depreciation_request(uuid,uuid,uuid)',
    'public.bmk_generate_recurring_request(uuid,uuid,uuid,uuid)'] LOOP
    IF to_regprocedure(sig) IS NULL
       OR NOT has_function_privilege('authenticated',sig,'EXECUTE')
       OR has_function_privilege('anon',sig,'EXECUTE') THEN
      RAISE EXCEPTION 'governed generation RPC ACL mismatch: %',sig;
    END IF;
  END LOOP;
  IF has_function_privilege('authenticated','bmk.apply_governed_source(uuid,uuid,uuid)','EXECUTE')
     OR has_function_privilege('anon','bmk.apply_governed_source(uuid,uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'apply_governed_source must stay internal';
  END IF;
  RAISE NOTICE 'PASS: governed generation ACLs';
END $gen$;
