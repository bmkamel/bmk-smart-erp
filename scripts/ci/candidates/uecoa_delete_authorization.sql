-- Review candidate only. Run inside a disposable PostgreSQL transaction.
DO $guard$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $guard$;

INSERT INTO bmk.permissions(code) VALUES ('coa.delete') ON CONFLICT DO NOTHING;
INSERT INTO bmk.role_permissions(role_code,permission_code)
VALUES ('company_admin','coa.delete'),('group_admin','coa.delete')
ON CONFLICT DO NOTHING;

-- Return the internal actor only for active membership and an explicitly
-- scoped assignment. No implicit platform administrator bypass.
CREATE FUNCTION bmk.uecoa_delete_actor(t uuid,c uuid)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE actor uuid;
BEGIN
  IF auth.uid() IS NULL OR t IS NULL OR c IS NULL THEN
    RAISE EXCEPTION 'Account deletion access denied' USING ERRCODE='42501';
  END IF;
  SELECT m.user_id INTO actor
  FROM bmk.user_identities i
  JOIN bmk.tenant_memberships m ON m.user_id=i.user_id AND m.tenant_id=t AND m.active
  JOIN bmk.companies co ON co.tenant_id=t AND co.id=c
  WHERE i.auth_user_id=auth.uid()
    AND EXISTS (
      SELECT 1 FROM bmk.role_assignments a
      JOIN bmk.role_permissions rp ON rp.role_code=a.role_code AND rp.permission_code='coa.delete'
      WHERE a.tenant_id=t AND a.user_id=m.user_id AND a.branch_id IS NULL
        AND (a.group_id IS NULL OR a.group_id=co.group_id)
        AND (a.company_id=c OR
          (a.company_id IS NULL AND a.group_id=co.group_id AND a.role_code='group_admin'))
    );
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Account deletion access denied' USING ERRCODE='42501';
  END IF;
  PERFORM bmk.require_module(t,c,'gl');
  RETURN actor;
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_delete_actor(uuid,uuid) FROM PUBLIC, anon, authenticated;
-- Authorization alone never proves an account safe to delete.
-- No DELETE RPC or production grants are introduced by this candidate.
