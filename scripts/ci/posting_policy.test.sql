-- 0073 company posting policy: catalog/ACL regression.
\set ON_ERROR_STOP on
DO $policy$
DECLARE v_default text; v_def text;
BEGIN
  SELECT column_default INTO v_default FROM information_schema.columns
   WHERE table_schema='bmk' AND table_name='company_settings' AND column_name='posting_policy';
  IF v_default IS NULL OR v_default NOT LIKE '%maker_checker_poster%' THEN
    RAISE EXCEPTION 'posting_policy must default to maker_checker_poster: %',v_default;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='company_settings_posting_policy_check') THEN
    RAISE EXCEPTION 'posting_policy check constraint missing';
  END IF;
  IF to_regprocedure('public.bmk_set_company_posting_policy(uuid,uuid,text)') IS NULL
     OR NOT has_function_privilege('authenticated','public.bmk_set_company_posting_policy(uuid,uuid,text)','EXECUTE')
     OR has_function_privilege('anon','public.bmk_set_company_posting_policy(uuid,uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'posting policy RPC ACL mismatch';
  END IF;
  IF has_function_privilege('authenticated','bmk.company_posting_policy(uuid,uuid)','EXECUTE')
     OR has_function_privilege('authenticated','bmk.direct_post_journal(uuid,uuid,uuid,uuid,uuid)','EXECUTE') THEN
    RAISE EXCEPTION 'internal posting policy helpers must not be client-callable';
  END IF;
  SELECT pg_get_functiondef('public.bmk_request_governed_posting(uuid,uuid,text,uuid,date,text,jsonb)'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%direct_post%' OR v_def NOT LIKE '%post_balanced_journal%' THEN
    RAISE EXCEPTION 'governed save must direct-post only via balanced journal primitive';
  END IF;
  SELECT pg_get_functiondef('public.bmk_create_journal(uuid,uuid,uuid,uuid,date,text,uuid,jsonb)'::regprocedure) INTO v_def;
  IF v_def NOT LIKE '%direct_post_journal%' THEN
    RAISE EXCEPTION 'manual journal save must honor direct policy server-side';
  END IF;
  IF v_def NOT LIKE '%require_module%' OR v_def NOT LIKE '%''gl''%' THEN
    RAISE EXCEPTION 'manual journal save must keep the gl module entitlement gate';
  END IF;
  RAISE NOTICE 'PASS: company posting policy catalog and ACLs';
END $policy$;
