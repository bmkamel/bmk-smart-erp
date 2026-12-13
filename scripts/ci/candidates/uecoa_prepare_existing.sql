-- Disposable candidate. Reconcile exact existing chart without rewriting master rows.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN RAISE EXCEPTION 'Disposable authentication fixture required'; END IF;
END $guard$;
CREATE FUNCTION bmk.uecoa_prepare_existing_chart(t uuid,c uuid,g uuid,tid uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE payload jsonb; selection jsonb; n int; reserved int; ranges int;
BEGIN
 PERFORM bmk.uecoa_group_actor(t,g);
 PERFORM bmk.uecoa_create_actor(t,c);
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c AND group_id=g FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Company outside group' USING ERRCODE='42501'; END IF;
 SELECT v.rows INTO payload FROM bmk.uecoa_group_templates v JOIN bmk.uecoa_template_releases rel
 ON (rel.tenant_id,rel.group_id,rel.template_id)=(v.tenant_id,v.group_id,v.id)
 WHERE v.tenant_id=t AND v.group_id=g AND v.id=tid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved reference missing' USING ERRCODE='22023'; END IF;
 PERFORM bmk.uecoa_validate_template(payload);
 -- No partial adoption, no name-based mapping, no unreviewed extras.
 IF (SELECT count(*) FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c)<>jsonb_array_length(payload)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(payload) x LEFT JOIN bmk.chart_of_accounts a
 ON a.tenant_id=t AND a.company_id=c AND a.code=x->>'code'
 LEFT JOIN bmk.chart_of_accounts p ON p.tenant_id=t AND p.company_id=c AND p.id=a.parent_id
 WHERE a.id IS NULL OR coalesce(p.code,'') IS DISTINCT FROM x->>'parent_code'
 OR a.account_category IS DISTINCT FROM upper(x->>'category')
 OR a.active IS DISTINCT FROM (x->>'is_active')::boolean
 OR a.is_postable IS DISTINCT FROM (x->>'is_postable')::boolean
 OR (x->>'normal_balance'<>'N/A' AND a.normal_side IS DISTINCT FROM CASE x->>'normal_balance' WHEN 'Debit' THEN 'D' WHEN 'Credit' THEN 'C' ELSE x->>'normal_balance' END))
 THEN RAISE EXCEPTION 'Existing chart differs from approved reference' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.uecoa_company_template_links l WHERE l.tenant_id=t AND l.company_id=c AND
 (l.template_id<>tid OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(payload) x JOIN bmk.chart_of_accounts a
 ON a.tenant_id=t AND a.company_id=c AND a.code=x->>'code'
 WHERE l.template_account_id=(x->>'template_account_id')::uuid AND l.account_id=a.id)))
 THEN RAISE EXCEPTION 'Existing reference link conflict' USING ERRCODE='22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('reference_id',x->>'template_account_id','local_id',a.id)),'[]'::jsonb) INTO selection
 FROM jsonb_array_elements(payload) x JOIN bmk.chart_of_accounts a ON a.tenant_id=t AND a.company_id=c AND a.code=x->>'code'
 WHERE NOT EXISTS(SELECT 1 FROM bmk.uecoa_company_template_links l WHERE l.tenant_id=t AND l.company_id=c AND l.template_id=tid AND l.template_account_id=(x->>'template_account_id')::uuid);
 n:=0;
 IF jsonb_array_length(selection)>0 THEN n:=bmk.uecoa_link_existing_batch(t,c,g,tid,selection); END IF;
 IF EXISTS(SELECT 1 FROM bmk.uecoa_code_reservations r JOIN bmk.chart_of_accounts a ON a.tenant_id=r.tenant_id AND a.company_id=r.company_id AND a.code=r.code
 WHERE r.tenant_id=t AND r.company_id=c AND r.parent_id<>coalesce(a.parent_id,a.id))
 THEN RAISE EXCEPTION 'Reservation parent conflict' USING ERRCODE='22023'; END IF;
 INSERT INTO bmk.uecoa_code_reservations(tenant_id,company_id,code,parent_id)
 SELECT t,c,a.code,coalesce(a.parent_id,a.id) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c
 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS reserved=ROW_COUNT;
 INSERT INTO bmk.uecoa_code_ranges(tenant_id,company_id,parent_id,prefix,segment_width,trailing_zeros,next_value)
 SELECT t,c,a.id,left(a.code,z.prefix_len),z.width,9-z.prefix_len-z.width,1
 FROM jsonb_array_elements(payload) x JOIN bmk.chart_of_accounts a ON a.tenant_id=t AND a.company_id=c AND a.code=x->>'code'
 JOIN (VALUES(1,1,1),(2,2,2),(3,4,2),(4,6,3)) z(lev,prefix_len,width) ON z.lev=(x->>'level')::int
 WHERE a.active AND NOT a.is_postable AND a.code=left(a.code,z.prefix_len)||repeat('0',9-z.prefix_len)
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(payload) child WHERE child->>'parent_code'=a.code AND left(child->>'code',z.prefix_len)<>left(a.code,z.prefix_len))
 ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS ranges=ROW_COUNT;
 RETURN jsonb_build_object('linked',n,'reserved',reserved,'ranges_created',ranges,'retired_code_history_certified',false);
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_prepare_existing_chart(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
-- Existing master records and translations are untouched. Historical retired-code evidence remains a separate activation gate.
