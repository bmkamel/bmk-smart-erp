-- Disposable review candidate: link exact existing accounts, never mutate their master data.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
CREATE FUNCTION bmk.uecoa_link_existing(t uuid,c uuid,g uuid,tid uuid,ref_id uuid,local_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; item jsonb; acct bmk.chart_of_accounts%rowtype; parent_code text; side text;
BEGIN
 actor:=bmk.uecoa_group_actor(t,g);
 PERFORM bmk.uecoa_create_actor(t,c);
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c AND group_id=g FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Company outside group' USING ERRCODE='42501'; END IF;
 SELECT x INTO item FROM bmk.uecoa_group_templates v JOIN bmk.uecoa_template_releases rel
 ON (rel.tenant_id,rel.group_id,rel.template_id)=(v.tenant_id,v.group_id,v.id)
 CROSS JOIN LATERAL jsonb_array_elements(v.rows) x
 WHERE v.tenant_id=t AND v.group_id=g AND v.id=tid AND (x->>'template_account_id')::uuid=ref_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved reference missing' USING ERRCODE='22023'; END IF;
 SELECT * INTO acct FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=local_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Local account missing' USING ERRCODE='22023'; END IF;
 SELECT code INTO parent_code FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=acct.parent_id;
 side:=CASE item->>'normal_balance' WHEN 'Debit' THEN 'D' WHEN 'Credit' THEN 'C' ELSE item->>'normal_balance' END;
 IF acct.code IS DISTINCT FROM item->>'code' OR acct.account_category IS DISTINCT FROM upper(item->>'category')
 OR coalesce(parent_code,'') IS DISTINCT FROM item->>'parent_code'
 OR acct.active IS DISTINCT FROM (item->>'is_active')::boolean
 OR acct.is_postable IS DISTINCT FROM (item->>'is_postable')::boolean
 OR (side<>'N/A' AND acct.normal_side IS DISTINCT FROM side)
 THEN RAISE EXCEPTION 'Reference conflict requires manual reconciliation' USING ERRCODE='22023'; END IF;
 IF item->>'parent_code'<>'' AND NOT EXISTS(
 SELECT 1 FROM bmk.uecoa_company_template_links l JOIN bmk.uecoa_group_templates v
 ON (v.tenant_id,v.group_id,v.id)=(l.tenant_id,l.group_id,l.template_id)
 CROSS JOIN LATERAL jsonb_array_elements(v.rows) x
 WHERE l.tenant_id=t AND l.company_id=c AND l.template_id=tid AND l.account_id=acct.parent_id
 AND l.template_account_id=(x->>'template_account_id')::uuid AND x->>'code'=item->>'parent_code')
 THEN RAISE EXCEPTION 'Link parent first' USING ERRCODE='22023'; END IF;
 INSERT INTO bmk.uecoa_company_template_links VALUES(t,c,g,tid,ref_id,local_id);
 INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
 VALUES(t,gen_random_uuid(),c,actor,'ledger.account.reference_link','account',local_id,gen_random_uuid(),now());
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_link_existing(uuid,uuid,uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;

-- Explicit batch selection, all-or-nothing, parent-first. No implicit matching by name.
CREATE FUNCTION bmk.uecoa_link_existing_batch(t uuid,c uuid,g uuid,tid uuid,selection jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE item jsonb; n int:=0; payload jsonb; ref uuid; local_id uuid;
BEGIN
 PERFORM bmk.uecoa_group_actor(t,g);
 PERFORM bmk.uecoa_create_actor(t,c);
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c AND group_id=g FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Company outside group' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(selection) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Selection array required' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(selection) NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'Selection size invalid' USING ERRCODE='22023'; END IF;
 SELECT v.rows INTO payload FROM bmk.uecoa_group_templates v JOIN bmk.uecoa_template_releases rel
 ON (rel.tenant_id,rel.group_id,rel.template_id)=(v.tenant_id,v.group_id,v.id)
 WHERE v.tenant_id=t AND v.group_id=g AND v.id=tid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved reference missing' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(selection) LOOP
 IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR NOT (item ?& ARRAY['reference_id','local_id'])
 OR item-ARRAY['reference_id','local_id']<>'{}'::jsonb
 OR jsonb_typeof(item->'reference_id') IS DISTINCT FROM 'string'
 OR jsonb_typeof(item->'local_id') IS DISTINCT FROM 'string'
 THEN RAISE EXCEPTION 'Invalid mapping selection' USING ERRCODE='22023'; END IF;
 ref:=(item->>'reference_id')::uuid; local_id:=(item->>'local_id')::uuid;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(payload) x WHERE (x->>'template_account_id')::uuid=ref)
 THEN RAISE EXCEPTION 'Unknown reference' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(selection) x GROUP BY (x->>'reference_id')::uuid HAVING count(*)>1)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(selection) x GROUP BY (x->>'local_id')::uuid HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Duplicate mapping selection' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT x.value FROM jsonb_array_elements(selection) x JOIN jsonb_array_elements(payload) y
 ON (x.value->>'reference_id')::uuid=(y.value->>'template_account_id')::uuid
 ORDER BY (y.value->>'level')::int,y.value->>'code' LOOP
 PERFORM bmk.uecoa_link_existing(t,c,g,tid,(item->>'reference_id')::uuid,(item->>'local_id')::uuid);
 n:=n+1;
 END LOOP;
 RETURN n;
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_link_existing_batch(uuid,uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
