-- Review candidate only. Keep the old account table readable for existing scoped
-- views, but require all account creation and mutation to use authorized RPCs.
REVOKE ALL PRIVILEGES ON TABLE public.accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.accounts TO authenticated;
