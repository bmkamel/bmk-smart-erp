-- 1. Removed company admins lose company administration with their membership.
CREATE OR REPLACE FUNCTION bmk.can_admin_company(p_uid uuid, t uuid, c uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT bmk.is_platform_admin(p_uid) OR bmk.is_group_admin(p_uid, t) OR EXISTS (
    SELECT 1 FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    JOIN bmk.tenant_memberships m ON m.user_id = ra.user_id AND m.tenant_id = ra.tenant_id AND m.active
    WHERE ui.auth_user_id = p_uid AND ra.tenant_id = t AND ra.company_id = c AND ra.role_code = 'company_admin'
  )
$function$;

-- 2. Platform ownership can no longer be claimed; only an existing platform admin may call this (idempotent self-update).
CREATE OR REPLACE FUNCTION public.bmk_claim_platform_admin(p_display_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  IF NOT bmk.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform bootstrap is closed; owners are added by an existing platform admin' USING errcode='42501';
  END IF;
  UPDATE bmk.platform_admins
     SET display_name = coalesce(nullif(p_display_name,''), display_name)
   WHERE auth_user_id = v_uid AND active
   RETURNING id INTO v_id;
  UPDATE bmk.platform_lock SET locked=true, locked_at=coalesce(locked_at, now());
  RETURN v_id;
END $function$;

-- 3. Module entitlement checks and academic-year scope check, patched into the live definitions.
DO $mig$
DECLARE r record; d text; n text; k int := 0;
BEGIN
  FOR r IN
    SELECT p.oid, p.proname, m.module
    FROM (VALUES
      ('bmk_create_journal','gl'),
      ('bmk_cash_flow_statement','gl'),
      ('bmk_budget_vs_actual','gl'),
      ('bmk_journal_workspace','gl'),
      ('bmk_general_ledger','gl'),
      ('bmk_financial_statements','gl'),
      ('bmk_clear_items','gl'),
      ('bmk_vat_return','tax')
    ) m(name, module)
    JOIN pg_proc p ON p.proname = m.name
    JOIN pg_namespace ns ON ns.oid = p.pronamespace AND ns.nspname = 'public'
  LOOP
    d := pg_get_functiondef(r.oid);
    IF position('bmk.require_module(' in d) > 0 THEN
      RAISE EXCEPTION 'Function % already has a module check; aborting', r.proname;
    END IF;
    n := regexp_replace(d, '(end if;)', E'\\1\n  PERFORM bmk.require_module(t,c,''' || r.module || ''');', 'i');
    IF n = d THEN RAISE EXCEPTION 'Could not patch %', r.proname; END IF;
    EXECUTE n;
    k := k + 1;
  END LOOP;
  IF k <> 8 THEN RAISE EXCEPTION 'Expected 8 functions, patched %', k; END IF;

  d := pg_get_functiondef('public.bmk_bill_student_fee(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text,date,date,uuid,numeric)'::regprocedure);
  n := replace(d, $a$PERFORM bmk.require_module(t,c,'education');$a$,
    $b$PERFORM bmk.require_module(t,c,'education');
  IF p_year IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.academic_years ay WHERE ay.id=p_year AND ay.tenant_id=t AND ay.company_id=c) THEN
    RAISE EXCEPTION 'Academic year not found' USING errcode='22023';
  END IF;$b$);
  IF n = d THEN RAISE EXCEPTION 'Could not patch bmk_bill_student_fee'; END IF;
  EXECUTE n;
END $mig$;