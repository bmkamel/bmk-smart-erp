-- Disposable candidate; no production schema changes. Requires group templates.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;

CREATE TABLE bmk.uecoa_template_releases (
 tenant_id uuid NOT NULL, group_id uuid NOT NULL, template_id uuid NOT NULL,
 approved_by uuid NOT NULL, approved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,group_id,template_id),
 FOREIGN KEY(tenant_id,group_id,template_id) REFERENCES bmk.uecoa_group_templates(tenant_id,group_id,id)
);
REVOKE ALL ON bmk.uecoa_template_releases FROM PUBLIC,anon,authenticated;
CREATE TRIGGER uecoa_release_no_mutation BEFORE UPDATE OR DELETE ON bmk.uecoa_template_releases
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_group_template_immutable();
CREATE TRIGGER uecoa_release_no_truncate BEFORE TRUNCATE ON bmk.uecoa_template_releases
FOR EACH STATEMENT EXECUTE FUNCTION bmk.uecoa_group_template_immutable();
CREATE FUNCTION bmk.uecoa_approve_template(t uuid,g uuid,tid uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; maker uuid; payload jsonb;
BEGIN
 actor:=bmk.uecoa_group_actor(t,g);
 SELECT created_by,rows INTO maker,payload FROM bmk.uecoa_group_templates WHERE tenant_id=t AND group_id=g AND id=tid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Template missing' USING ERRCODE='22023'; END IF;
 IF actor=maker THEN RAISE EXCEPTION 'Independent approver required' USING ERRCODE='42501'; END IF;
 PERFORM bmk.uecoa_validate_template(payload);
 INSERT INTO bmk.uecoa_template_releases(tenant_id,group_id,template_id,approved_by) VALUES(t,g,tid,actor);
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_approve_template(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
