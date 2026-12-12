-- Disposable fixture candidate ONLY; not a managed migration.
DO $guard$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $guard$;
CREATE TABLE bmk.uecoa_usage_registry (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  account_id uuid NOT NULL,
  first_recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id,company_id,account_id)
);
REVOKE ALL ON bmk.uecoa_usage_registry FROM PUBLIC, anon, authenticated;
CREATE FUNCTION bmk.uecoa_usage_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
BEGIN
  RAISE EXCEPTION 'Account usage history is append-only' USING ERRCODE='42501';
END $fn$;
CREATE TRIGGER uecoa_usage_no_mutation BEFORE UPDATE OR DELETE ON bmk.uecoa_usage_registry
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_usage_immutable();
CREATE TRIGGER uecoa_usage_no_truncate BEFORE TRUNCATE ON bmk.uecoa_usage_registry
FOR EACH STATEMENT EXECUTE FUNCTION bmk.uecoa_usage_immutable();
CREATE FUNCTION bmk.uecoa_capture_journal_usage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') THEN
    INSERT INTO bmk.uecoa_usage_registry(tenant_id,company_id,account_id)
      VALUES(OLD.tenant_id,OLD.company_id,OLD.account_id) ON CONFLICT DO NOTHING;
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN
    INSERT INTO bmk.uecoa_usage_registry(tenant_id,company_id,account_id)
      VALUES(NEW.tenant_id,NEW.company_id,NEW.account_id) ON CONFLICT DO NOTHING;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $fn$;
-- Serialize the initial backfill with journal writers.
LOCK TABLE bmk.journal_lines IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO bmk.uecoa_usage_registry(tenant_id,company_id,account_id)
SELECT DISTINCT tenant_id,company_id,account_id FROM bmk.journal_lines
ON CONFLICT DO NOTHING;
CREATE TRIGGER uecoa_capture_journal_usage AFTER INSERT OR UPDATE OR DELETE ON bmk.journal_lines
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_capture_journal_usage();
REVOKE ALL ON FUNCTION bmk.uecoa_capture_journal_usage(), bmk.uecoa_usage_immutable() FROM PUBLIC, anon, authenticated;
-- No deletion RPC. Earlier deleted drafts and non-GL references are not covered.
