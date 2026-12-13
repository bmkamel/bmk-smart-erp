-- Disposable only. Explicit fixed rule catalog, not arbitrary caller-defined categories.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;

CREATE TABLE bmk.uecoa_posting_rules (
 tenant_id uuid NOT NULL, company_id uuid NOT NULL, rule_key text NOT NULL, account_id uuid NOT NULL,
 changed_by uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,company_id,rule_key)
);
REVOKE ALL ON bmk.uecoa_posting_rules FROM PUBLIC,anon,authenticated;
CREATE FUNCTION bmk.uecoa_set_posting_rule(t uuid,c uuid,k text,a uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; cat text; module_key text;
BEGIN
 actor:=bmk.uecoa_lifecycle_actor(t,c,'coa.update');
 SELECT x.cat,x.mod INTO cat,module_key FROM (VALUES
 ('gl.cash','ASSET','gl'),('gl.retained_earnings','EQUITY','gl'),
 ('ar.control','ASSET','ar'),('ap.control','LIABILITY','ap')
 ) x(key,cat,mod) WHERE x.key=k;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown posting rule' USING ERRCODE='22023'; END IF;
 PERFORM bmk.require_module(t,c,module_key);
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c FOR UPDATE;
 PERFORM bmk.uecoa_check_posting_account(t,c,a,cat);
 INSERT INTO bmk.uecoa_posting_rules(tenant_id,company_id,rule_key,account_id,changed_by)
 VALUES(t,c,k,a,actor) ON CONFLICT(tenant_id,company_id,rule_key)
 DO UPDATE SET account_id=excluded.account_id,changed_by=excluded.changed_by,changed_at=now();
 INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
 VALUES(t,gen_random_uuid(),c,actor,'ledger.account.rule_set','account',a,gen_random_uuid(),now());
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_set_posting_rule(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated;
-- Category alone is not enough to certify control account or bank semantics. No module cutover.

-- Shared resolver for trusted module adapters; validates account on every resolution.
CREATE FUNCTION bmk.uecoa_resolve_posting_rule(t uuid,c uuid,k text) RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $fn$
DECLARE aid uuid; cat text; mod text;
BEGIN
 SELECT x.cat,x.mod INTO cat,mod FROM (VALUES
 ('gl.cash','ASSET','gl'),('gl.retained_earnings','EQUITY','gl'),
 ('ar.control','ASSET','ar'),('ap.control','LIABILITY','ap')
 ) x(key,cat,mod) WHERE x.key=k;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown posting rule' USING ERRCODE='22023'; END IF;
 PERFORM bmk.require_module(t,c,mod);
 SELECT account_id INTO aid FROM bmk.uecoa_posting_rules WHERE tenant_id=t AND company_id=c AND rule_key=k FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Posting rule not configured' USING ERRCODE='55000'; END IF;
 PERFORM bmk.uecoa_check_posting_account(t,c,aid,cat);
 RETURN aid;
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_resolve_posting_rule(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
