-- Review candidate only. Requires uecoa_code_allocator.sql in disposable transaction.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
INSERT INTO bmk.permissions(code) VALUES ('coa.create') ON CONFLICT DO NOTHING;
INSERT INTO bmk.role_permissions(role_code,permission_code)
VALUES ('company_admin','coa.create'),('group_admin','coa.create') ON CONFLICT DO NOTHING;

CREATE FUNCTION bmk.uecoa_create_actor(t uuid,c uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid;
BEGIN
 SELECT m.user_id INTO actor
 FROM bmk.user_identities i
 JOIN bmk.tenant_memberships m ON m.user_id=i.user_id AND m.tenant_id=t AND m.active
 JOIN bmk.companies co ON co.tenant_id=t AND co.id=c
 WHERE i.auth_user_id=auth.uid() AND EXISTS (
 SELECT 1 FROM bmk.role_assignments a JOIN bmk.role_permissions rp
 ON rp.role_code=a.role_code AND rp.permission_code='coa.create'
 WHERE a.tenant_id=t AND a.user_id=m.user_id AND a.branch_id IS NULL
 AND (a.group_id IS NULL OR a.group_id=co.group_id)
 AND (a.company_id=c OR (a.company_id IS NULL AND a.group_id=co.group_id AND a.role_code='group_admin')));
 IF actor IS NULL THEN RAISE EXCEPTION 'Account creation denied' USING ERRCODE='42501'; END IF;
 PERFORM bmk.require_module(t,c,'gl');
 RETURN actor;
END $fn$;

-- No caller-supplied code or category. Only configured, active header parents.
-- Creation, reservation, translation and audit are one transaction.
CREATE FUNCTION bmk.uecoa_create_account(t uuid,c uuid,p uuid,p_ar text,p_en text,p_postable boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; generated text; aid uuid; parent_row bmk.chart_of_accounts%rowtype; side text; depth_count int; cyclic boolean;
BEGIN
 actor:=bmk.uecoa_create_actor(t,c);
 IF p_ar IS NULL OR p_en IS NULL OR length(btrim(p_ar)) NOT BETWEEN 1 AND 160
 OR length(btrim(p_en)) NOT BETWEEN 1 AND 160 OR p_postable IS NULL THEN
 RAISE EXCEPTION 'Valid bilingual names and posting flag required' USING ERRCODE='22023'; END IF;
 generated:=bmk.uecoa_allocate_code(t,c,p);
 SELECT * INTO STRICT parent_row FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=p;
 WITH RECURSIVE ancestry AS (
 SELECT id,parent_id,ARRAY[id] AS visited,false AS cycle FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=p
 UNION ALL
 SELECT x.id,x.parent_id,an.visited||x.id,x.id=ANY(an.visited)
 FROM ancestry an JOIN bmk.chart_of_accounts x ON x.id=an.parent_id AND x.tenant_id=t AND x.company_id=c
 WHERE NOT an.cycle AND cardinality(an.visited)<6
 ) SELECT count(*),coalesce(bool_or(cycle),false) INTO depth_count,cyclic FROM ancestry;
 IF cyclic OR depth_count>=5 OR NOT EXISTS (
 WITH RECURSIVE chain AS (
 SELECT id,parent_id,1 AS d FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=p
 UNION ALL SELECT x.id,x.parent_id,ch.d+1 FROM chain ch JOIN bmk.chart_of_accounts x ON x.id=ch.parent_id AND x.tenant_id=t AND x.company_id=c WHERE ch.d<5
 ) SELECT 1 FROM chain WHERE parent_id IS NULL
 ) THEN RAISE EXCEPTION 'Invalid parent hierarchy or maximum depth' USING ERRCODE='22023'; END IF;
 side:=CASE parent_row.account_category WHEN 'ASSET' THEN 'D' WHEN 'EXPENSE' THEN 'D'
 WHEN 'LIABILITY' THEN 'C' WHEN 'EQUITY' THEN 'C' WHEN 'REVENUE' THEN 'C' ELSE NULL END;
 IF side IS NULL THEN RAISE EXCEPTION 'Parent category invalid' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.journal_lines WHERE tenant_id=t AND company_id=c AND account_id=p)
 THEN RAISE EXCEPTION 'Parent has journal usage' USING ERRCODE='22023'; END IF;
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,display_code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,gen_random_uuid(),p,generated,generated,btrim(p_en),true,p_postable,parent_row.account_category,side)
 RETURNING id INTO aid;
 PERFORM bmk.set_translations(t,'account',aid,'name',jsonb_build_object('ar',btrim(p_ar),'en',btrim(p_en)));
 INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
 VALUES(t,gen_random_uuid(),c,NULL,actor,'ledger.account.create','account',aid,gen_random_uuid(),now());
 RETURN jsonb_build_object('id',aid,'code',generated,'parent_id',p);
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_create_actor(uuid,uuid),bmk.uecoa_create_account(uuid,uuid,uuid,text,text,boolean) FROM PUBLIC,anon,authenticated;
-- Internal review candidate; no public RPC yet. Legacy save paths still require cutover.
-- Contra-account nature and exact workbook level/range mapping require further review.
