-- Isolated review candidate, not a migration. Protect the GL reference path.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
-- A reference writer must lock the exact account row until commit.
-- A future delete engine must take FOR UPDATE on that same scoped row.
CREATE FUNCTION bmk.uecoa_lock_journal_account() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
 PERFORM 1 FROM bmk.chart_of_accounts
 WHERE tenant_id=NEW.tenant_id AND company_id=NEW.company_id AND id=NEW.account_id
 FOR KEY SHARE;
 IF NOT FOUND THEN
   RAISE EXCEPTION 'Account missing or outside company scope' USING ERRCODE='23503';
 END IF;
 RETURN NEW;
END $fn$;
CREATE TRIGGER uecoa_lock_journal_account BEFORE INSERT OR UPDATE OF account_id,tenant_id,company_id
ON bmk.journal_lines FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_lock_journal_account();
REVOKE ALL ON FUNCTION bmk.uecoa_lock_journal_account() FROM PUBLIC, anon, authenticated;
-- Still prohibit deletion: non-GL writers and pre-registry history are unverified.
