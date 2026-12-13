-- Disposable candidate, not a managed migration. Reference versions are immutable.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;

CREATE TABLE bmk.uecoa_group_templates (
 tenant_id uuid NOT NULL, group_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 version text NOT NULL CHECK(length(btrim(version)) BETWEEN 1 AND 80),
 rows jsonb NOT NULL CHECK(jsonb_typeof(rows)='array'),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,group_id,id), UNIQUE(tenant_id,group_id,version)
);
REVOKE ALL ON bmk.uecoa_group_templates FROM PUBLIC,anon,authenticated;
CREATE FUNCTION bmk.uecoa_group_template_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
BEGIN RAISE EXCEPTION 'Reference template is immutable' USING ERRCODE='42501'; END $fn$;
CREATE TRIGGER uecoa_template_no_mutation BEFORE UPDATE OR DELETE ON bmk.uecoa_group_templates
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_group_template_immutable();
CREATE TRIGGER uecoa_template_no_truncate BEFORE TRUNCATE ON bmk.uecoa_group_templates
FOR EACH STATEMENT EXECUTE FUNCTION bmk.uecoa_group_template_immutable();

CREATE FUNCTION bmk.uecoa_group_actor(t uuid,g uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid;
BEGIN
 SELECT m.user_id INTO actor FROM bmk.user_identities i
 JOIN bmk.tenant_memberships m ON m.user_id=i.user_id AND m.tenant_id=t AND m.active
 JOIN bmk.business_groups bg ON bg.tenant_id=t AND bg.id=g
 WHERE i.auth_user_id=auth.uid() AND EXISTS (
 SELECT 1 FROM bmk.role_assignments a WHERE a.tenant_id=t AND a.user_id=m.user_id
 AND a.role_code='group_admin' AND a.group_id=g AND a.company_id IS NULL AND a.branch_id IS NULL);
 IF actor IS NULL THEN RAISE EXCEPTION 'Group template access denied' USING ERRCODE='42501'; END IF;
 RETURN actor;
END $fn$;

-- Validate all 22 reference fields; metadata remains hints, not posting authorization.
CREATE FUNCTION bmk.uecoa_validate_template(rows jsonb) RETURNS void
LANGUAGE plpgsql SET search_path TO '' AS $fn$
DECLARE item jsonb; k text; parent jsonb; lev int; normal text;
 keys text[]:=ARRAY['code','name_ar','name_en','parent_code','level','category','normal_balance','is_active','is_postable','legacy_only','is_contra','subledger_hint','control_candidate','intercompany_candidate','statement_hint','ifrs18_hint','cashflow_policy','reference_hint','version','template_account_id','origin','approval'];
 flags text[]:=ARRAY['is_active','is_postable','legacy_only','is_contra','control_candidate','intercompany_candidate'];
BEGIN
 IF jsonb_typeof(rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Template array required' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(rows) NOT BETWEEN 1 AND 10000 OR pg_column_size(rows)>16000000 THEN RAISE EXCEPTION 'Template size invalid' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(rows) LOOP
 IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid template row' USING ERRCODE='22023'; END IF;
 IF NOT (item ?& keys) OR item-keys<>'{}'::jsonb THEN RAISE EXCEPTION 'Template columns invalid' USING ERRCODE='22023'; END IF;
 FOREACH k IN ARRAY keys LOOP
 IF k='level' THEN
 IF jsonb_typeof(item->k) IS DISTINCT FROM 'number' OR item->>k !~ '^[1-5]$' THEN RAISE EXCEPTION 'Invalid level' USING ERRCODE='22023'; END IF;
 ELSIF k=ANY(flags) THEN
 IF jsonb_typeof(item->k) IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid flag' USING ERRCODE='22023'; END IF;
 ELSIF jsonb_typeof(item->k) IS DISTINCT FROM 'string' OR length(item->>k)>4096 THEN RAISE EXCEPTION 'Invalid text field' USING ERRCODE='22023';
 END IF;
 END LOOP;
 lev:=(item->>'level')::int; normal:=CASE item->>'normal_balance' WHEN 'Debit' THEN 'D' WHEN 'Credit' THEN 'C' ELSE item->>'normal_balance' END;
 IF item->>'code' !~ '^[0-9]{9}$' OR item->>'template_account_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 OR length(btrim(item->>'name_ar')) NOT BETWEEN 1 AND 160 OR length(btrim(item->>'name_en')) NOT BETWEEN 1 AND 160
 OR item->>'category' NOT IN ('asset','liability','equity','revenue','expense') OR normal NOT IN ('D','C','N/A')
 THEN RAISE EXCEPTION 'Invalid account identity or classification' USING ERRCODE='22023'; END IF;
 IF (item->>'legacy_only')::boolean AND (item->>'is_active')::boolean THEN RAISE EXCEPTION 'Active legacy row' USING ERRCODE='22023'; END IF;
 IF (item->>'is_postable')::boolean AND (NOT (item->>'is_active')::boolean OR normal='N/A'
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(rows) x WHERE x->>'parent_code'=item->>'code'))
 THEN RAISE EXCEPTION 'Invalid postable row' USING ERRCODE='22023'; END IF;
 IF item->>'parent_code'='' THEN
 IF lev<>1 THEN RAISE EXCEPTION 'Invalid root level' USING ERRCODE='22023'; END IF;
 ELSE
 SELECT x INTO parent FROM jsonb_array_elements(rows) x WHERE x->>'code'=item->>'parent_code' LIMIT 1;
 IF parent IS NULL OR parent->>'level' IS DISTINCT FROM (lev-1)::text OR parent->>'category' IS DISTINCT FROM item->>'category'
 OR ((item->>'is_active')::boolean AND parent->>'is_active'<>'true')
 THEN RAISE EXCEPTION 'Invalid parent relationship' USING ERRCODE='22023'; END IF;
 END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(rows) x GROUP BY x->>'code' HAVING count(*)>1)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(rows) x GROUP BY lower(x->>'template_account_id') HAVING count(*)>1)
 THEN RAISE EXCEPTION 'Duplicate template identity' USING ERRCODE='22023'; END IF;
END $fn$;

CREATE FUNCTION bmk.uecoa_register_group_template(t uuid,g uuid,v text,rows jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; tid uuid;
BEGIN
 actor:=bmk.uecoa_group_actor(t,g);
 PERFORM bmk.uecoa_validate_template(rows);
 IF v IS NULL OR length(btrim(v)) NOT BETWEEN 1 AND 80 OR EXISTS(SELECT 1 FROM jsonb_array_elements(rows) x WHERE x->>'version' IS DISTINCT FROM v)
 THEN RAISE EXCEPTION 'Template version mismatch' USING ERRCODE='22023'; END IF;
 INSERT INTO bmk.uecoa_group_templates(tenant_id,group_id,version,rows,created_by) VALUES(t,g,v,rows,actor) RETURNING id INTO tid;
 RETURN tid;
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_group_actor(uuid,uuid),bmk.uecoa_validate_template(jsonb),bmk.uecoa_register_group_template(uuid,uuid,text,jsonb),bmk.uecoa_group_template_immutable() FROM PUBLIC,anon,authenticated;
-- Registration is not approval or deployment. No public endpoint.
