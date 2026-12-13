-- Disposable candidate: shared account translation lookup, no public access.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
CREATE FUNCTION bmk.uecoa_account_names(t uuid,c uuid,p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO '' AS $fn$
 SELECT coalesce((
 SELECT jsonb_build_object(
 'name_ar',coalesce(nullif(btrim(ar.value),''),a.name),
 'name_en',coalesce(nullif(btrim(en.value),''),a.name))
 FROM bmk.chart_of_accounts a
 LEFT JOIN bmk.translations ar ON ar.tenant_id=a.tenant_id AND ar.entity_id=a.id AND ar.entity_type='account' AND ar.field='name' AND ar.lang='ar'
 LEFT JOIN bmk.translations en ON en.tenant_id=a.tenant_id AND en.entity_id=a.id AND en.entity_type='account' AND en.field='name' AND en.lang='en'
 WHERE a.tenant_id=t AND a.company_id=c AND a.code=p_code
 ),'{}'::jsonb)
$fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_account_names(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
-- Amend only the known JSON row constructors, preserving current authorization and accounting logic.
DO $patch$
DECLARE f regprocedure; old text; new text; needle text; replacement text; entry record;
BEGIN
 FOR entry IN SELECT * FROM (VALUES
 ('public.bmk_trial_balance_report(uuid,uuid,date,date)','''balance'',(dr-cr)::text) ORDER BY code','''balance'',(dr-cr)::text) || bmk.uecoa_account_names(t,c,code) ORDER BY code'),
 ('public.bmk_financial_statements(uuid,uuid,date,date)','''amount'',q.amt::text) ORDER BY q.code','''amount'',q.amt::text) || bmk.uecoa_account_names(t,c,q.code) ORDER BY q.code'),
 ('public.bmk_financial_statements(uuid,uuid,date,date)','''balance'',q.bal::text) ORDER BY q.code','''balance'',q.bal::text) || bmk.uecoa_account_names(t,c,q.code) ORDER BY q.code'),
 ('public.bmk_cash_flow_statement(uuid,uuid,date,date)','''amount'',q.amt::text) ORDER BY q.section,q.code','''amount'',q.amt::text) || bmk.uecoa_account_names(t,c,q.code) ORDER BY q.section,q.code'),
 ('public.bmk_recurring_workspace(uuid,uuid)','''code'',a.code,''name'',a.name) ORDER BY a.code','''code'',a.code,''name'',a.name) || bmk.uecoa_account_names(t,c,a.code) ORDER BY a.code')
 ) AS x(signature,needle,replacement)
 LOOP
 f:=entry.signature::regprocedure;
 old:=pg_get_functiondef(f);
 needle:=entry.needle; replacement:=entry.replacement;
 IF (length(old)-length(replace(old,needle,'')))/length(needle)<>1 THEN
 RAISE EXCEPTION 'Unexpected RPC definition: %',f;
 END IF;
 new:=replace(old,needle,replacement);
 EXECUTE new;
 END LOOP;
END $patch$;
