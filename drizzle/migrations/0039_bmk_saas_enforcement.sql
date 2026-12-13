-- ===== 0039 — SaaS entitlement enforcement in the execution path (audit SaaS-001) =====
-- bmk.journal_actor (the universal authorization gate used by every RPC) checked membership + permission only;
-- it never consulted subscription_active / company_module_enabled, so an expired subscription or a non-entitled
-- module could still execute server-side. Fix: journal_actor now also requires an active subscription.
-- Tenants with NO subscription row remain unaffected (subscription_active returns true for them).
-- Also adds bmk.require_module(t,c,module) for module RPCs to enforce per-module entitlement at their entry.
-- Additive & idempotent.

CREATE OR REPLACE FUNCTION bmk.journal_actor(t uuid, c uuid, b uuid, p text)
RETURNS uuid LANGUAGE sql STABLE SET search_path TO '' AS $fn$
  SELECT m.user_id
  FROM bmk.user_identities i
  JOIN bmk.tenant_memberships m ON m.user_id=i.user_id AND m.active AND m.tenant_id=t
  WHERE i.auth_user_id=auth.uid()
    AND bmk.subscription_active(t)
    AND EXISTS (
      SELECT 1 FROM bmk.role_assignments a
      JOIN bmk.role_permissions rp ON rp.role_code=a.role_code AND rp.permission_code=p
      WHERE a.tenant_id=t AND a.user_id=m.user_id AND a.company_id=c
        AND (a.branch_id IS NULL OR a.branch_id=b)
    );
$fn$;

-- Per-module entitlement guard for module entry RPCs. Raises when the subscription is inactive or the module
-- is not entitled/activated for the company. No-op for tenants without a subscription row (unmanaged).
CREATE OR REPLACE FUNCTION bmk.require_module(t uuid, c uuid, p_module text)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF NOT bmk.subscription_active(t) THEN
    RAISE EXCEPTION 'Subscription is not active for this tenant' USING errcode='42501';
  END IF;
  IF NOT bmk.company_module_enabled(t, c, p_module) THEN
    RAISE EXCEPTION 'Module % is not enabled for this company', p_module USING errcode='42501';
  END IF;
END $fn$;
REVOKE EXECUTE ON FUNCTION bmk.require_module(uuid,uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION bmk.require_module(uuid,uuid,text) TO authenticated;
