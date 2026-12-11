-- REVIEW CANDIDATE ONLY. Not a Drizzle migration; do not apply to live DB.
-- Existing public RPC signature preserved. Authorize through current authenticated
-- session scope, not caller-supplied tenant/company IDs. Revisit when bmk_session
-- expands beyond existing workspace roles. Test in isolated PG16 before adoption.
CREATE OR REPLACE FUNCTION public.bmk_my_entitlements(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR t IS NULL OR c IS NULL OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(
      coalesce(public.bmk_session()->'scopes', '[]'::jsonb)
    ) AS permitted(scope)
    WHERE permitted.scope->>'tenant_id' = t::text
      AND permitted.scope->>'company_id' = c::text
  ) THEN
    RAISE EXCEPTION 'Company access denied' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'subscription_active', bmk.subscription_active(t),
    'managed', EXISTS (SELECT 1 FROM bmk.tenant_subscriptions WHERE tenant_id=t),
    'enabled_modules', coalesce((SELECT jsonb_agg(m.code ORDER BY m.sort)
      FROM bmk.modules m WHERE m.active AND bmk.company_module_enabled(t,c,m.code)), '[]'::jsonb)
  );
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_my_entitlements(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_my_entitlements(uuid,uuid) TO authenticated;
