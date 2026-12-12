-- REVIEW ONLY: disposable PostgreSQL fixture; not a migration or live RPC.
-- Conservative discovery of UUID/code references, including nested JSON.
-- Absence of matches is NOT evidence of no historical use.
DO $guard$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION bmk.uecoa_delete_diagnostics(t uuid, c uuid, a uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $fn$
DECLARE acct bmk.chart_of_accounts%rowtype; rel record; hits bigint;
        blockers jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO STRICT acct FROM bmk.chart_of_accounts
    WHERE tenant_id=t AND company_id=c AND id=a;
  FOR rel IN
    SELECT cl.relname FROM pg_catalog.pg_class cl
    JOIN pg_catalog.pg_namespace ns ON ns.oid=cl.relnamespace
    WHERE ns.nspname='bmk' AND cl.relkind IN ('r','p')
      AND NOT cl.relispartition
    ORDER BY cl.relname
  LOOP
    -- The target account's own row is not a dependency. Audit events are
    -- retained separately; a generic audit record alone is not usage proof.
    IF rel.relname='audit_events' THEN CONTINUE; END IF;
    EXECUTE format(
      'SELECT count(*) FROM bmk.%I x WHERE %s
       AND pg_catalog.jsonb_path_exists(to_jsonb(x),
         ''lax $.** ? (@ == $id || @ == $code)''::jsonpath,
         jsonb_build_object(''id'', $1::text, ''code'', $2::text))',
      rel.relname,
      CASE WHEN rel.relname='chart_of_accounts' THEN 'x.id <> $1' ELSE 'true' END
    ) INTO hits USING a, acct.code;
    IF hits>0 THEN
      blockers := blockers || jsonb_build_array(jsonb_build_object('relation',rel.relname,'matches',hits));
    END IF;
  END LOOP;
  RETURN jsonb_build_object('account_id',a,'possible_references',blockers,
    'historical_coverage_verified',false,'concurrency_verified',false,
    'can_delete',false);
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_delete_diagnostics(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
