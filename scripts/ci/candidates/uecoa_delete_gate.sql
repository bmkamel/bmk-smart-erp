-- Disposable candidate. Fail closed until all dependency/history and writer coverage is proven.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;

CREATE FUNCTION bmk.uecoa_request_delete(t uuid,c uuid,a uuid,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; report jsonb;
BEGIN
 actor:=bmk.uecoa_delete_actor(t,c);
 IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 2000 THEN
 RAISE EXCEPTION 'Deletion reason required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c FOR UPDATE;
 PERFORM 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=a FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account not found' USING ERRCODE='22023'; END IF;
 report:=bmk.uecoa_delete_diagnostics(t,c,a);
 -- The diagnostic contract intentionally cannot authorize hard deletion yet.
 -- Do not expose cross-scope discovery details to the caller.
 RAISE EXCEPTION 'Account deletion unavailable: dependency and historical coverage not certified' USING ERRCODE='55000';
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_request_delete(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;

-- Scoped, non-disclosing status for an authorized operator. Never promises eligibility.
CREATE FUNCTION bmk.uecoa_delete_status(t uuid,c uuid,a uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE report jsonb; used boolean; children boolean; configured boolean;
BEGIN
 PERFORM bmk.uecoa_delete_actor(t,c);
 PERFORM 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=a;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account not found' USING ERRCODE='22023'; END IF;
 report:=bmk.uecoa_delete_diagnostics(t,c,a);
 SELECT EXISTS(SELECT 1 FROM bmk.uecoa_usage_registry WHERE tenant_id=t AND company_id=c AND account_id=a) INTO used;
 SELECT EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND parent_id=a) INTO children;
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(report->'possible_references') x
 WHERE x->>'relation' NOT IN ('uecoa_code_reservations','translations','uecoa_deletion_audit','uecoa_usage_registry')) INTO configured;
 RETURN jsonb_build_object('historical_usage',used,'has_children',children,'possible_dependency',configured,
 'coverage_certified',false,'can_delete',false);
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_delete_status(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
