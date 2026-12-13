-- Disposable review candidate. Never fall back to the legacy sixteen-account chart.
-- Existing group must have exactly one approved template, selected by the owner
-- through the maker/checker release process. New-group bootstrap is a separate gate.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.bmk_seed_accounts(t uuid,c uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE g uuid; tid uuid; releases integer;
BEGIN
 PERFORM bmk.uecoa_create_actor(t,c);
 SELECT group_id INTO STRICT g FROM bmk.companies WHERE tenant_id=t AND id=c;
 PERFORM bmk.uecoa_group_actor(t,g);
 PERFORM 1 FROM bmk.business_groups WHERE tenant_id=t AND id=g FOR UPDATE;
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c AND group_id=g FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Company scope changed' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c) THEN
 RETURN 0;
 END IF;
 SELECT count(*) INTO releases FROM bmk.uecoa_template_releases WHERE tenant_id=t AND group_id=g;
 IF releases=0 AND NOT EXISTS(SELECT 1 FROM bmk.uecoa_group_templates WHERE tenant_id=t AND group_id=g) THEN
 tid:=bmk.uecoa_bootstrap_group(t,g);
 RETURN bmk.uecoa_apply_empty_chart(t,c,g,tid);
 END IF;
 IF releases<>1 THEN
 RAISE EXCEPTION 'Exactly one approved group chart release required for provisioning' USING ERRCODE='55000';
 END IF;
 SELECT template_id INTO STRICT tid FROM bmk.uecoa_template_releases WHERE tenant_id=t AND group_id=g;
 RETURN bmk.uecoa_apply_empty_chart(t,c,g,tid);
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_seed_accounts(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.bmk_seed_accounts(uuid,uuid) TO authenticated;
