-- Disposable, owner-review candidate for cost-allocation rule maintenance.
-- Production adoption requires a new additive migration reviewed and applied
-- through the owner-approved Lovable Cloud database workflow.
CREATE OR REPLACE FUNCTION public.bmk_save_allocation(
  t uuid, c uuid, p_id uuid, p_code text, p_name text,
  p_source_account uuid, p_source_cc uuid, p_targets jsonb, p_active boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_actor uuid := bmk.journal_actor(t,c,NULL,'masterdata.manage');
  v_id uuid;
  v_sum numeric;
  v_target jsonb;
  v_pct numeric;
  v_target_id uuid;
BEGIN
  -- Allocation rules control future cost-center journal distributions.
  -- Read access to the ledger is not permission to change those rules.
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN
    RAISE EXCEPTION 'Allocation management access denied' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.companies co WHERE co.tenant_id=t AND co.id=c) THEN
    RAISE EXCEPTION 'Company scope denied' USING ERRCODE='42501';
  END IF;
  PERFORM bmk.require_module(t,c,'gl');

  IF nullif(btrim(p_code),'') IS NULL OR nullif(btrim(p_name),'') IS NULL THEN
    RAISE EXCEPTION 'Allocation code and name are required' USING ERRCODE='22023';
  END IF;
  IF p_source_account IS NULL OR NOT EXISTS (
    SELECT 1 FROM bmk.chart_of_accounts a
    WHERE a.tenant_id=t AND a.company_id=c AND a.id=p_source_account
      AND a.active AND a.is_postable
      AND NOT EXISTS (
        SELECT 1 FROM bmk.chart_of_accounts child
        WHERE child.tenant_id=t AND child.company_id=c AND child.parent_id=a.id
      )
  ) THEN
    RAISE EXCEPTION 'Source account must be an active postable leaf in this company' USING ERRCODE='22023';
  END IF;
  IF p_targets IS NULL OR jsonb_typeof(p_targets)<>'array' OR jsonb_array_length(p_targets)=0 THEN
    RAISE EXCEPTION 'At least one allocation target is required' USING ERRCODE='22023';
  END IF;

  v_sum:=0;
  FOR v_target IN SELECT * FROM jsonb_array_elements(p_targets) LOOP
    v_pct:=nullif(v_target->>'pct','')::numeric;
    v_target_id:=nullif(v_target->>'target_cost_center_id','')::uuid;
    IF v_target_id IS NULL OR v_pct IS NULL OR v_pct<=0 OR v_pct>100 THEN
      RAISE EXCEPTION 'Each allocation target needs an id and a percentage in (0,100]' USING ERRCODE='22023';
    END IF;
    v_sum:=v_sum+v_pct;
  END LOOP;
  IF round(v_sum,6)<>100 THEN
    RAISE EXCEPTION 'Target percentages must sum to 100 (got %)',v_sum USING ERRCODE='22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO bmk.allocation_rules(
      tenant_id,company_id,code,name,source_account_id,source_cost_center_id,active
    ) VALUES (t,c,btrim(p_code),btrim(p_name),p_source_account,p_source_cc,coalesce(p_active,true))
    RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.allocation_rules SET
      code=btrim(p_code),name=btrim(p_name),source_account_id=p_source_account,
      source_cost_center_id=p_source_cc,active=coalesce(p_active,true)
    WHERE id=p_id AND tenant_id=t AND company_id=c
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Allocation rule not found' USING ERRCODE='42501'; END IF;
  END IF;

  DELETE FROM bmk.allocation_targets WHERE tenant_id=t AND company_id=c AND rule_id=v_id;
  FOR v_target IN SELECT * FROM jsonb_array_elements(p_targets) LOOP
    INSERT INTO bmk.allocation_targets(tenant_id,company_id,rule_id,target_cost_center_id,pct)
    VALUES (t,c,v_id,(v_target->>'target_cost_center_id')::uuid,(v_target->>'pct')::numeric);
  END LOOP;
  RETURN v_id;
END
$function$;

REVOKE EXECUTE ON FUNCTION public.bmk_save_allocation(uuid,uuid,uuid,text,text,uuid,uuid,jsonb,boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_allocation(uuid,uuid,uuid,text,text,uuid,uuid,jsonb,boolean)
  TO authenticated;
