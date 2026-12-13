-- Disposable candidate only. Existing legacy codes are preserved but cannot be
-- assigned to newly created accounts or introduced by code changes.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
CREATE FUNCTION bmk.uecoa_guard_account_code() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
BEGIN
 IF TG_OP='UPDATE' THEN
 IF NEW.code IS DISTINCT FROM OLD.code THEN
 RAISE EXCEPTION 'Account code is immutable; controlled reconciliation required' USING ERRCODE='22023';
 END IF;
 ELSE
 IF NEW.code IS NULL OR NEW.code !~ '^[0-9]{9}$' THEN
 RAISE EXCEPTION 'Account code must contain exactly nine ASCII digits' USING ERRCODE='22023';
 END IF;
 END IF;
 IF NEW.display_code IS NOT NULL AND NEW.display_code IS DISTINCT FROM NEW.code THEN
 IF TG_OP='INSERT' THEN
 RAISE EXCEPTION 'Account display code must match account code' USING ERRCODE='22023';
 ELSIF NEW.display_code IS DISTINCT FROM OLD.display_code THEN
 RAISE EXCEPTION 'Account display code must match account code' USING ERRCODE='22023';
 END IF;
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER uecoa_guard_account_code BEFORE INSERT OR UPDATE OF code,display_code ON bmk.chart_of_accounts
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_guard_account_code();
REVOKE ALL ON FUNCTION bmk.uecoa_guard_account_code() FROM PUBLIC,anon,authenticated;
