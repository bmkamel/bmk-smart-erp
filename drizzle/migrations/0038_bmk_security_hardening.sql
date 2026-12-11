-- ===== 0038 — Security hardening (audit findings SEC-001, SEC-002, FIN-002) =====
-- SEC-001 (Critical): bmk.is_group_admin conflated 'group_admin' and 'company_admin' and ignored company_id,
--   so a company admin was treated as a group admin tenant-wide -> cross-company privilege escalation via
--   can_admin_company. Fix: is_group_admin recognizes ONLY the true 'group_admin' role; company-scoped admin
--   remains available through can_admin_company's company-scoped branch.
-- FIN-002 (High): bmk.audit_events had no trigger preventing UPDATE/DELETE/TRUNCATE. Fix: append-only triggers.
-- SEC-002: bmk_claim_platform_admin let the first authenticated user claim ownership when the table was empty.
--   Fix: a permanent bootstrap lock set once ownership is established, so an emptied table cannot reopen it.
-- Additive & idempotent. Co-owners continue to be added via bmk_add_platform_admin (requires existing owner).

-- ---- SEC-001 ----
CREATE OR REPLACE FUNCTION bmk.is_group_admin(p_uid uuid, t uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id = ra.user_id
    WHERE ui.auth_user_id = p_uid AND ra.tenant_id = t AND ra.role_code = 'group_admin'
  )
$fn$;

-- ---- FIN-002: append-only audit trail ----
CREATE OR REPLACE FUNCTION bmk.audit_events_immutable()
RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  RAISE EXCEPTION 'bmk.audit_events is append-only; % is not permitted', TG_OP USING errcode='42501';
END $fn$;
DROP TRIGGER IF EXISTS trg_audit_events_immutable ON bmk.audit_events;
CREATE TRIGGER trg_audit_events_immutable BEFORE UPDATE OR DELETE ON bmk.audit_events
  FOR EACH ROW EXECUTE FUNCTION bmk.audit_events_immutable();
DROP TRIGGER IF EXISTS trg_audit_events_no_truncate ON bmk.audit_events;
CREATE TRIGGER trg_audit_events_no_truncate BEFORE TRUNCATE ON bmk.audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION bmk.audit_events_immutable();

-- ---- SEC-002: permanent platform bootstrap lock ----
CREATE TABLE IF NOT EXISTS bmk.platform_lock (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  locked boolean NOT NULL DEFAULT false,
  locked_at timestamptz);
-- seed/lock if ownership already exists (closes the bootstrap window permanently)
INSERT INTO bmk.platform_lock(singleton, locked, locked_at)
  VALUES (true, EXISTS(SELECT 1 FROM bmk.platform_admins), CASE WHEN EXISTS(SELECT 1 FROM bmk.platform_admins) THEN now() END)
  ON CONFLICT (singleton) DO UPDATE
    SET locked = bmk.platform_lock.locked OR EXCLUDED.locked,
        locked_at = coalesce(bmk.platform_lock.locked_at, EXCLUDED.locked_at);

CREATE OR REPLACE FUNCTION public.bmk_claim_platform_admin(p_display_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid; v_locked boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  SELECT locked INTO v_locked FROM bmk.platform_lock;
  -- once bootstrap is locked, only an existing platform admin may call (idempotent self-update); nobody can claim anew
  IF coalesce(v_locked,false) AND NOT bmk.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform bootstrap is closed; owners are added by an existing platform admin' USING errcode='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM bmk.platform_admins) AND NOT bmk.is_platform_admin(v_uid) THEN
    RAISE EXCEPTION 'Platform owner already configured' USING errcode='42501';
  END IF;
  INSERT INTO bmk.platform_admins(id,auth_user_id,display_name)
    VALUES (gen_random_uuid(), v_uid, coalesce(nullif(p_display_name,''),'Platform Owner'))
    ON CONFLICT (auth_user_id) DO UPDATE SET active=true, display_name=excluded.display_name
    RETURNING id INTO v_id;
  -- lock the bootstrap permanently after the first successful claim
  UPDATE bmk.platform_lock SET locked=true, locked_at=coalesce(locked_at, now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_claim_platform_admin(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_claim_platform_admin(text) TO authenticated;
