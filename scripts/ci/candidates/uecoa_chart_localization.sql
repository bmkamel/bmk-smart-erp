-- Disposable review candidate; preserves RPC signature and existing English name field.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
CREATE OR REPLACE FUNCTION public.bmk_chart_workspace(t uuid, c uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'accounts', coalesce((
      WITH RECURSIVE tree AS (
        SELECT a.id, a.parent_id, a.code, a.name, a.active, a.is_postable, a.account_category, a.normal_side, 1 AS depth
        FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.parent_id IS NULL
        UNION ALL
        SELECT a.id, a.parent_id, a.code, a.name, a.active, a.is_postable, a.account_category, a.normal_side, tr.depth+1
        FROM bmk.chart_of_accounts a JOIN tree tr ON a.parent_id = tr.id
        WHERE a.tenant_id=t AND a.company_id=c
      )
      SELECT jsonb_agg(jsonb_build_object('id',id,'parent_id',parent_id,'code',code,'name',name,
        'name_ar',coalesce((SELECT nullif(btrim(x.value),'') FROM bmk.translations x
          WHERE x.tenant_id=t AND x.entity_type='account' AND x.entity_id=tree.id AND x.lang='ar' AND x.field='name'),name),
        'name_en',coalesce((SELECT nullif(btrim(x.value),'') FROM bmk.translations x
          WHERE x.tenant_id=t AND x.entity_type='account' AND x.entity_id=tree.id AND x.lang='en' AND x.field='name'),name),
        'active',active,
        'depth',depth,'category',account_category,'normal_side',normal_side,
        'has_children',EXISTS(SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.tenant_id=t AND ch.company_id=c AND ch.parent_id=tree.id),
        'postable', is_postable AND NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.tenant_id=t AND ch.company_id=c AND ch.parent_id=tree.id)
      ) ORDER BY code) FROM tree), '[]'::jsonb)
  );
END $function$
;
