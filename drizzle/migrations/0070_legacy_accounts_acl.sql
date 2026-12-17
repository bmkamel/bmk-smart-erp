-- Close broad direct-write grants on legacy public.accounts (candidate reviewed in
-- scripts/ci/legacy_account_table_acl_candidate.test.sql). Scoped SELECT remains;
-- account creation/mutation only via authorized RPCs / service_role.
REVOKE ALL PRIVILEGES ON TABLE public.accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.accounts TO authenticated;
