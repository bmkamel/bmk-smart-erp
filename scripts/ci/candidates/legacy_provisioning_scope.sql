-- REVIEW CANDIDATE ONLY. Do not apply to the managed database.
-- The application now bootstraps unscoped accounts through bmk_signup_group,
-- which enforces the public-signup flag and one-group-per-account rule.
-- Remove the obsolete arbitrary tenant/company provisioning entry point.
REVOKE ALL ON FUNCTION public.bmk_provision_company(
  text,text,text,text,text,text,text,text,text,text
) FROM PUBLIC, anon, authenticated;
