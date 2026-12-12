-- Disposable candidate: explicit account eligibility for future posting-rule adapters.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;

CREATE FUNCTION bmk.uecoa_check_posting_account(t uuid,c uuid,a uuid,expected_category text) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $fn$
DECLARE acct bmk.chart_of_accounts%rowtype;
BEGIN
 IF expected_category IS NULL OR expected_category NOT IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE')
 THEN RAISE EXCEPTION 'Explicit posting category required' USING ERRCODE='22023'; END IF;
 SELECT * INTO acct FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND id=a FOR KEY SHARE;
 IF NOT FOUND OR acct.active IS DISTINCT FROM true OR acct.is_postable IS DISTINCT FROM true
 OR acct.account_category IS DISTINCT FROM expected_category
 OR EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND parent_id=a)
 THEN RAISE EXCEPTION 'Account not eligible for posting rule' USING ERRCODE='22023'; END IF;
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_check_posting_account(uuid,uuid,uuid,text) FROM PUBLIC,anon,authenticated;
-- No existing module calls this helper yet; caller authorization and rule-specific controls remain mandatory.
