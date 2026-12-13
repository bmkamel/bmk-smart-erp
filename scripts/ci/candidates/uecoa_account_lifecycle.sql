-- Disposable review candidate only. Requires usage registry and diagnostics candidates.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
INSERT INTO bmk.permissions(code) VALUES ('coa.update'),('coa.deactivate'),('coa.reactivate') ON CONFLICT DO NOTHING;
INSERT INTO bmk.role_permissions(role_code,permission_code)
SELECT r.code,p.code FROM (VALUES ('company_admin'),('group_admin')) r(code)
CROSS JOIN (VALUES ('coa.update'),('coa.deactivate'),('coa.reactivate')) p(code)
ON CONFLICT DO NOTHING;

CREATE FUNCTION bmk.uecoa_lifecycle_actor(t uuid,c uuid,p_permission text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid;
BEGIN
 IF p_permission IS NULL OR p_permission NOT IN ('coa.update','coa.deactivate','coa.reactivate') THEN
 RAISE EXCEPTION 'Unsupported lifecycle permission' USING ERRCODE='42501'; END IF;
 SELECT m.user_id INTO actor
 FROM bmk.user_identities i
 JOIN bmk.tenant_memberships m ON m.user_id=i.user_id AND m.tenant_id=t AND m.active
 JOIN bmk.companies co ON co.tenant_id=t AND co.id=c
 WHERE i.auth_user_id=auth.uid() AND EXISTS (
 SELECT 1 FROM bmk.role_assignments a JOIN bmk.role_permissions rp
 ON rp.role_code=a.role_code AND rp.permission_code=p_permission
 WHERE a.tenant_id=t AND a.user_id=m.user_id AND a.branch_id IS NULL
 AND (a.group_id IS NULL OR a.group_id=co.group_id)
 AND (a.company_id=c OR (a.company_id IS NULL AND a.group_id=co.group_id AND a.role_code='group_admin')));
 IF actor IS NULL THEN RAISE EXCEPTION 'Account lifecycle access denied' USING ERRCODE='42501'; END IF;
 PERFORM bmk.require_module(t,c,'gl');
 RETURN actor;
END $fn$;

-- Names only; immutable code, parent, classification and posting nature are not accepted.
CREATE FUNCTION bmk.uecoa_rename_account(t uuid,c uuid,a uuid,p_ar text,p_en text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid;
BEGIN
 actor:=bmk.uecoa_lifecycle_actor(t,c,'coa.update');
 IF p_ar IS NULL OR p_en IS NULL OR length(btrim(p_ar)) NOT BETWEEN 1 AND 160
 OR length(btrim(p_en)) NOT BETWEEN 1 AND 160 THEN
 RAISE EXCEPTION 'Valid bilingual names required' USING ERRCODE='22023'; END IF;
 UPDATE bmk.chart_of_accounts SET name=btrim(p_en) WHERE tenant_id=t AND company_id=c AND id=a;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account not found' USING ERRCODE='22023'; END IF;
 PERFORM bmk.set_translations(t,'account',a,'name',jsonb_build_object('ar',btrim(p_ar),'en',btrim(p_en)));
 INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
 VALUES(t,gen_random_uuid(),c,actor,'ledger.account.rename','account',a,gen_random_uuid(),now());
END $fn$;

-- Conservative status change: no cascading child changes. Block open items and
-- operational dependencies until the dedicated dependency catalog is verified.
-- Historical usage is temporarily a blocker pending typed operational review.
CREATE FUNCTION bmk.uecoa_set_account_active(t uuid,c uuid,a uuid,p_active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; acct bmk.chart_of_accounts%rowtype;
BEGIN
 IF p_active IS NULL THEN RAISE EXCEPTION 'Status required' USING ERRCODE='22023'; END IF;
 actor:=bmk.uecoa_lifecycle_actor(t,c,CASE WHEN p_active THEN 'coa.reactivate' ELSE 'coa.deactivate' END);
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c FOR UPDATE;
 SELECT * INTO acct FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=a FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account not found' USING ERRCODE='22023'; END IF;
 IF acct.active IS NOT DISTINCT FROM p_active THEN RETURN; END IF;
 IF p_active AND acct.parent_id IS NOT NULL AND NOT EXISTS(
 SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=acct.parent_id AND active)
 THEN RAISE EXCEPTION 'Parent inactive or missing' USING ERRCODE='22023'; END IF;
 IF NOT p_active THEN
 IF EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND parent_id=a AND active)
 THEN RAISE EXCEPTION 'Active children exist' USING ERRCODE='22023'; END IF;
 -- No deactivation of previously used or configured accounts until operational
 -- dependencies, open items and balances can be independently assessed.
 IF EXISTS(SELECT 1 FROM bmk.uecoa_usage_registry WHERE tenant_id=t AND company_id=c AND account_id=a)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(bmk.uecoa_delete_diagnostics(t,c,a)->'possible_references') AS ref
 WHERE ref->>'relation' NOT IN ('uecoa_code_reservations','translations','uecoa_deletion_audit'))
 THEN RAISE EXCEPTION 'Account dependencies require review' USING ERRCODE='22023'; END IF;
 END IF;
 UPDATE bmk.chart_of_accounts SET active=p_active WHERE tenant_id=t AND company_id=c AND id=a;
 INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
 VALUES(t,gen_random_uuid(),c,actor,CASE WHEN p_active THEN 'ledger.account.reactivate' ELSE 'ledger.account.deactivate' END,'account',a,gen_random_uuid(),now());
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_lifecycle_actor(uuid,uuid,text),bmk.uecoa_rename_account(uuid,uuid,uuid,text,text),bmk.uecoa_set_account_active(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
-- Not a public endpoint. Historical name versioning, complete dependency catalog,
-- legacy account mutation cutover and concurrent operational writers remain open.
