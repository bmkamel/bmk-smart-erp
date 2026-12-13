-- Disposable candidate: operator-installed immutable global release, never caller supplied.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN RAISE EXCEPTION 'Disposable authentication fixture required'; END IF;
END $guard$;
CREATE TABLE bmk.uecoa_platform_release (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 version text NOT NULL,
 rows jsonb NOT NULL CHECK(jsonb_typeof(rows)='array'),
 maker uuid NOT NULL,
 checker uuid NOT NULL CHECK(maker<>checker),
 approved_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON bmk.uecoa_platform_release FROM PUBLIC,anon,authenticated;
CREATE TRIGGER uecoa_platform_release_immutable BEFORE UPDATE OR DELETE ON bmk.uecoa_platform_release
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_group_template_immutable();
CREATE TRIGGER uecoa_platform_release_no_truncate BEFORE TRUNCATE ON bmk.uecoa_platform_release
FOR EACH STATEMENT EXECUTE FUNCTION bmk.uecoa_group_template_immutable();
-- Bootstrap inherits the platform release only on a genuinely empty group.
CREATE FUNCTION bmk.uecoa_bootstrap_group(t uuid,g uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; rel bmk.uecoa_platform_release%rowtype; tid uuid;
BEGIN
 actor:=bmk.uecoa_group_actor(t,g);
 PERFORM 1 FROM bmk.business_groups WHERE tenant_id=t AND id=g FOR UPDATE;
 IF EXISTS(SELECT 1 FROM bmk.uecoa_group_templates WHERE tenant_id=t AND group_id=g)
 OR EXISTS(SELECT 1 FROM bmk.chart_of_accounts a JOIN bmk.companies co ON co.tenant_id=a.tenant_id AND co.id=a.company_id WHERE co.tenant_id=t AND co.group_id=g)
 THEN RAISE EXCEPTION 'Group already has chart history or template' USING ERRCODE='55000'; END IF;
 SELECT * INTO rel FROM bmk.uecoa_platform_release WHERE singleton;
 IF NOT FOUND THEN RAISE EXCEPTION 'Platform chart release not installed' USING ERRCODE='55000'; END IF;
 PERFORM bmk.uecoa_validate_template(rel.rows);
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(rel.rows) x WHERE x->>'version' IS DISTINCT FROM rel.version)
 THEN RAISE EXCEPTION 'Platform version mismatch' USING ERRCODE='22023'; END IF;
 INSERT INTO bmk.uecoa_group_templates(tenant_id,group_id,version,rows,created_by)
 VALUES(t,g,rel.version,rel.rows,rel.maker) RETURNING id INTO tid;
 INSERT INTO bmk.uecoa_template_releases(tenant_id,group_id,template_id,approved_by)
 VALUES(t,g,tid,rel.checker);
 RETURN tid;
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_bootstrap_group(uuid,uuid) FROM PUBLIC,anon,authenticated;
