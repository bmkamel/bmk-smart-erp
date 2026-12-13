-- Enforce caller scope for entitlement lookups. The authenticated RPC remains
-- available to the app; callers need an active tenant membership and a role
-- assigned to the target company/group. Branch assignments are valid only when
-- the branch belongs to that company. This does not replace write-path guards.
CREATE OR REPLACE FUNCTION public.bmk_my_entitlements(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR t IS NULL OR c IS NULL OR NOT EXISTS (
    SELECT 1
    FROM bmk.companies company
    WHERE company.id = c
      AND company.tenant_id = t
      AND (
        bmk.is_platform_admin(auth.uid())
        OR EXISTS (
          SELECT 1
          FROM bmk.user_identities user_identity
          JOIN bmk.tenant_memberships membership
            ON membership.user_id = user_identity.user_id
           AND membership.tenant_id = t
           AND membership.active
          JOIN bmk.role_assignments role_assignment
            ON role_assignment.tenant_id = membership.tenant_id
           AND role_assignment.user_id = membership.user_id
          WHERE user_identity.auth_user_id = auth.uid()
            AND EXISTS (
              SELECT 1
              FROM bmk.role_permissions role_permission
              WHERE role_permission.role_code = role_assignment.role_code
            )
            AND (
              (
                role_assignment.company_id = company.id
                AND (role_assignment.group_id IS NULL OR role_assignment.group_id = company.group_id)
              )
              OR (
                role_assignment.company_id IS NULL
                AND role_assignment.group_id = company.group_id
              )
              OR (
                role_assignment.role_code = 'system_admin'
                AND role_assignment.company_id IS NULL
                AND role_assignment.group_id IS NULL
              )
            )
            AND (
              role_assignment.branch_id IS NULL
              OR EXISTS (
                SELECT 1
                FROM bmk.branches scoped_branch
                WHERE scoped_branch.id = role_assignment.branch_id
                  AND scoped_branch.tenant_id = t
                  AND scoped_branch.company_id = company.id
              )
            )
        )
      )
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
