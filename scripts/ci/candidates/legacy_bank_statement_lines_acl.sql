-- Disposable review candidate only. Historical direct table grants leave legacy
-- bank-statement lines writable by authenticated PostgREST clients. Keep scoped
-- reads available for compatibility while routing all future writes through a
-- governed server RPC. Service-role privileges are intentionally preserved.
REVOKE ALL PRIVILEGES ON TABLE public.bank_statement_lines
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.bank_statement_lines TO authenticated;
