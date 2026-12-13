-- Disposable review candidate only; no production migration or delete endpoint.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
CREATE TABLE bmk.uecoa_deletion_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL,
 company_id uuid NOT NULL,
 account_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 deleted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 2000),
 account_snapshot jsonb NOT NULL CHECK (jsonb_typeof(account_snapshot)='object'),
 CHECK ((account_snapshot->>'id') IS NOT DISTINCT FROM account_id::text),
 CHECK ((account_snapshot->>'tenant_id') IS NOT DISTINCT FROM tenant_id::text),
 CHECK ((account_snapshot->>'company_id') IS NOT DISTINCT FROM company_id::text)
);
REVOKE ALL ON bmk.uecoa_deletion_audit FROM PUBLIC, anon, authenticated;
CREATE FUNCTION bmk.uecoa_deletion_audit_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
BEGIN
 RAISE EXCEPTION 'Deletion audit is append-only' USING ERRCODE='42501';
END $fn$;
CREATE TRIGGER uecoa_deletion_audit_no_mutation BEFORE UPDATE OR DELETE ON bmk.uecoa_deletion_audit
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_deletion_audit_immutable();
CREATE TRIGGER uecoa_deletion_audit_no_truncate BEFORE TRUNCATE ON bmk.uecoa_deletion_audit
FOR EACH STATEMENT EXECUTE FUNCTION bmk.uecoa_deletion_audit_immutable();
REVOKE ALL ON FUNCTION bmk.uecoa_deletion_audit_immutable() FROM PUBLIC, anon, authenticated;
-- No FK to deleted account: snapshot survives removal.
-- Future deletion engine must write audit and delete in one transaction.
-- No general-purpose audit insertion RPC; no actual account deletion enabled.
