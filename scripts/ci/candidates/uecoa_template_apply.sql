-- Disposable only. Apply an approved immutable reference version to an EMPTY chart.
-- Existing company charts require explicit reconciliation, never overwrite.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;

CREATE TABLE bmk.uecoa_company_template_links (
 tenant_id uuid NOT NULL, company_id uuid NOT NULL, group_id uuid NOT NULL,
 template_id uuid NOT NULL, template_account_id uuid NOT NULL, account_id uuid NOT NULL,
 PRIMARY KEY(tenant_id,company_id,template_id,template_account_id),
 UNIQUE(tenant_id,company_id,template_id,account_id),
 FOREIGN KEY(tenant_id,group_id,template_id) REFERENCES bmk.uecoa_template_releases(tenant_id,group_id,template_id)
);
REVOKE ALL ON bmk.uecoa_company_template_links FROM PUBLIC,anon,authenticated;
CREATE TRIGGER uecoa_link_no_mutation BEFORE UPDATE OR DELETE ON bmk.uecoa_company_template_links
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_group_template_immutable();
CREATE TRIGGER uecoa_link_no_truncate BEFORE TRUNCATE ON bmk.uecoa_company_template_links
FOR EACH STATEMENT EXECUTE FUNCTION bmk.uecoa_group_template_immutable();

CREATE FUNCTION bmk.uecoa_apply_empty_chart(t uuid,c uuid,g uuid,tid uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid; payload jsonb; item jsonb; parent_uuid uuid; aid uuid; side text; n int:=0;
BEGIN
 actor:=bmk.uecoa_group_actor(t,g);
 PERFORM bmk.uecoa_create_actor(t,c);
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c AND group_id=g FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Company outside group' USING ERRCODE='42501'; END IF;
 SELECT x.rows INTO payload FROM bmk.uecoa_group_templates x JOIN bmk.uecoa_template_releases y
 ON (y.tenant_id,y.group_id,y.template_id)=(x.tenant_id,x.group_id,x.id)
 WHERE x.tenant_id=t AND x.group_id=g AND x.id=tid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved template required' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c)
 OR EXISTS(SELECT 1 FROM bmk.uecoa_code_reservations WHERE tenant_id=t AND company_id=c)
 THEN RAISE EXCEPTION 'Existing chart or retired codes require reconciliation' USING ERRCODE='55000'; END IF;
 PERFORM bmk.uecoa_validate_template(payload);
 FOR item IN SELECT value FROM jsonb_array_elements(payload) ORDER BY (value->>'level')::int,value->>'code' LOOP
 parent_uuid:=NULL;
 IF item->>'parent_code'<>'' THEN
 SELECT id INTO STRICT parent_uuid FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code=item->>'parent_code';
 END IF;
 side:=CASE WHEN item->>'normal_balance' IN ('D','Debit') THEN 'D' WHEN item->>'normal_balance' IN ('C','Credit') THEN 'C'
 WHEN item->>'category' IN ('asset','expense') THEN 'D' ELSE 'C' END;
 INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,display_code,name,active,is_postable,account_category,normal_side)
 VALUES(t,c,gen_random_uuid(),parent_uuid,item->>'code',item->>'code',item->>'name_en',(item->>'is_active')::boolean,(item->>'is_postable')::boolean,upper(item->>'category'),side) RETURNING id INTO aid;
 INSERT INTO bmk.uecoa_code_reservations(tenant_id,company_id,code,parent_id) VALUES(t,c,item->>'code',coalesce(parent_uuid,aid));
 PERFORM bmk.set_translations(t,'account',aid,'name',jsonb_build_object('ar',item->>'name_ar','en',item->>'name_en'));
 INSERT INTO bmk.uecoa_company_template_links VALUES(t,c,g,tid,(item->>'template_account_id')::uuid,aid);
 INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
 VALUES(t,gen_random_uuid(),c,actor,'ledger.account.template_import','account',aid,gen_random_uuid(),now());
 IF item->>'level' IN ('1','2','3','4') AND (item->>'is_active')::boolean AND NOT (item->>'is_postable')::boolean THEN
 -- Level 2 code segment is one digit (prefix length 1); subsequent segments are 2/2/3.
 -- Use explicit observed reference layout: parent prefix lengths 1,2,4,6.
 INSERT INTO bmk.uecoa_code_ranges(tenant_id,company_id,parent_id,prefix,segment_width,trailing_zeros,next_value)
 SELECT t,c,aid,left(item->>'code',z.prefix_len),z.width,9-z.prefix_len-z.width,1
 FROM (VALUES (1,1,1),(2,2,2),(3,4,2),(4,6,3)) z(lev,prefix_len,width)
 WHERE z.lev=(item->>'level')::int
 AND item->>'code'=left(item->>'code',z.prefix_len)||repeat('0',9-z.prefix_len)
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(payload) child WHERE child->>'parent_code'=item->>'code' AND left(child->>'code',z.prefix_len)<>left(item->>'code',z.prefix_len));
 END IF;
 n:=n+1;
 END LOOP;
 RETURN n;
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_apply_empty_chart(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
-- Reference import preserves original codes. Standard ranges are configured only for compatible branches.
