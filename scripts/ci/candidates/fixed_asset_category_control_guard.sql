-- Disposable, owner-review candidate for the fixed-asset category writer.
-- The historical 0030 migration remains unchanged; production adoption requires a
-- new additive Lovable Cloud migration approved and applied by the project owner.
CREATE OR REPLACE FUNCTION public.bmk_save_asset_category(
  t uuid, c uuid, p_id uuid, p_code text, p_name text,
  p_asset_acct uuid, p_accum_acct uuid, p_expense_acct uuid,
  p_method text, p_useful_life_months int, p_salvage_pct numeric, p_active boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := bmk.journal_actor(t,c,NULL,'masterdata.manage');
  v_id uuid;
  v_method text;
  v_account_id uuid;
BEGIN
  -- Category configuration changes control accounts, so ledger.read is insufficient.
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN
    RAISE EXCEPTION 'Asset category management access denied' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.companies co WHERE co.tenant_id=t AND co.id=c) THEN
    RAISE EXCEPTION 'Company scope denied' USING ERRCODE='42501';
  END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');

  IF nullif(btrim(p_code),'') IS NULL OR nullif(btrim(p_name),'') IS NULL THEN
    RAISE EXCEPTION 'Asset category code and name are required' USING ERRCODE='22023';
  END IF;
  v_method := coalesce(nullif(btrim(p_method),''),'STRAIGHT_LINE');
  IF v_method NOT IN ('STRAIGHT_LINE','DECLINING') THEN
    RAISE EXCEPTION 'Unsupported depreciation method' USING ERRCODE='22023';
  END IF;
  IF p_useful_life_months < 0 THEN
    RAISE EXCEPTION 'Useful life must be positive' USING ERRCODE='22023';
  END IF;
  IF p_salvage_pct IS NOT NULL AND (p_salvage_pct < 0 OR p_salvage_pct > 100) THEN
    RAISE EXCEPTION 'Salvage percentage must be between 0 and 100' USING ERRCODE='22023';
  END IF;

  -- Nullable legacy mappings remain nullable, but every supplied mapping must be
  -- an active, postable leaf in the exact tenant/company being configured.
  FOREACH v_account_id IN ARRAY ARRAY[p_asset_acct,p_accum_acct,p_expense_acct] LOOP
    IF v_account_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM bmk.chart_of_accounts a
      WHERE a.tenant_id=t AND a.company_id=c AND a.id=v_account_id
        AND a.active AND a.is_postable
        AND NOT EXISTS (
          SELECT 1 FROM bmk.chart_of_accounts child
          WHERE child.tenant_id=t AND child.company_id=c AND child.parent_id=a.id
        )
    ) THEN
      RAISE EXCEPTION 'Control account must be an active postable leaf in this company' USING ERRCODE='22023';
    END IF;
  END LOOP;

  IF p_id IS NULL THEN
    INSERT INTO bmk.asset_categories(
      tenant_id,company_id,code,name,asset_account_id,accum_depr_account_id,
      depr_expense_account_id,method,useful_life_months,salvage_pct,active
    ) VALUES (
      t,c,btrim(p_code),btrim(p_name),p_asset_acct,p_accum_acct,p_expense_acct,
      v_method,coalesce(nullif(p_useful_life_months,0),60),coalesce(p_salvage_pct,0),coalesce(p_active,true)
    ) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.asset_categories SET
      code=btrim(p_code), name=btrim(p_name), asset_account_id=p_asset_acct,
      accum_depr_account_id=p_accum_acct, depr_expense_account_id=p_expense_acct,
      method=coalesce(nullif(btrim(p_method),''),method),
      useful_life_months=coalesce(nullif(p_useful_life_months,0),useful_life_months),
      salvage_pct=coalesce(p_salvage_pct,salvage_pct), active=coalesce(p_active,true)
    WHERE id=p_id AND tenant_id=t AND company_id=c
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Category not found' USING ERRCODE='42501'; END IF;
  END IF;
  RETURN v_id;
END
$function$;

REVOKE EXECUTE ON FUNCTION public.bmk_save_asset_category(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,int,numeric,boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_asset_category(uuid,uuid,uuid,text,text,uuid,uuid,uuid,text,int,numeric,boolean)
  TO authenticated;
