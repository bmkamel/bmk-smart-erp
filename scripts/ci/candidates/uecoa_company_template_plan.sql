-- Disposable planning candidate. No accounts, posting rules or journals are modified.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;

CREATE FUNCTION bmk.uecoa_company_template_plan(t uuid,c uuid,g uuid,tid uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE template jsonb; result jsonb;
BEGIN
 PERFORM bmk.uecoa_group_actor(t,g);
 PERFORM bmk.require_module(t,c,'gl');
 IF NOT EXISTS(SELECT 1 FROM bmk.companies WHERE tenant_id=t AND id=c AND group_id=g)
 THEN RAISE EXCEPTION 'Company outside template group' USING ERRCODE='42501'; END IF;
 SELECT rows INTO template FROM bmk.uecoa_group_templates WHERE tenant_id=t AND group_id=g AND id=tid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Template unavailable' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
 'template_account_id',x->>'template_account_id','code',x->>'code',
 'parent_code',x->>'parent_code','level',x->'level',
 'local_account_id',a.id,
 'category_conflict',a.id IS NOT NULL AND a.account_category IS DISTINCT FROM upper(x->>'category'),
 'parent_conflict',a.id IS NOT NULL AND coalesce(p.code,'') IS DISTINCT FROM x->>'parent_code',
 'activity_conflict',a.id IS NOT NULL AND a.active IS DISTINCT FROM (x->>'is_active')::boolean,
 'posting_conflict',a.id IS NOT NULL AND a.is_postable IS DISTINCT FROM (x->>'is_postable')::boolean,
 'status',CASE WHEN a.id IS NULL THEN 'missing'
 WHEN a.account_category IS DISTINCT FROM upper(x->>'category') OR coalesce(p.code,'') IS DISTINCT FROM x->>'parent_code'
 OR a.is_postable IS DISTINCT FROM (x->>'is_postable')::boolean
 OR a.active IS DISTINCT FROM (x->>'is_active')::boolean
 OR (x->>'normal_balance'<>'N/A' AND a.normal_side IS DISTINCT FROM CASE x->>'normal_balance' WHEN 'Debit' THEN 'D' WHEN 'Credit' THEN 'C' ELSE x->>'normal_balance' END) THEN 'conflict'
 ELSE 'review_match' END
 ) ORDER BY (x->>'level')::int,x->>'code'),'[]'::jsonb) INTO result
 FROM jsonb_array_elements(template) x
 LEFT JOIN bmk.chart_of_accounts a ON a.tenant_id=t AND a.company_id=c AND a.code=x->>'code'
 LEFT JOIN bmk.chart_of_accounts p ON p.tenant_id=t AND p.company_id=c AND p.id=a.parent_id;
 RETURN jsonb_build_object('rows',result,'ready_to_apply',false);
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_company_template_plan(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
