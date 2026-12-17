-- Issue #270 owner-approved isolation closure.
-- Direct client writes are removed. Reads require an explicit company scope;
-- a user scoped to companies in more than one group fails closed. Thus a
-- multi-company user may read intercompany companies only within one group.
-- No blanket system_admin access is granted by this policy. Future writes go
-- through a governed server RPC (service_role), never direct table writes.
CREATE OR REPLACE FUNCTION public.bank_statement_company_accessible(_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_company_scopes s
    WHERE s.user_id = auth.uid()
      AND s.company_id = _company_id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.user_company_scopes s
    JOIN public.companies scoped_company ON scoped_company.id = s.company_id
    JOIN public.companies target_company ON target_company.id = _company_id
    WHERE s.user_id = auth.uid()
      AND scoped_company.group_id <> target_company.group_id
  )
$$;
REVOKE EXECUTE ON FUNCTION public.bank_statement_company_accessible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bank_statement_company_accessible(uuid) TO authenticated, service_role;

ALTER TABLE public.bank_statement_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "scoped read" ON public.bank_statement_lines;
DROP POLICY IF EXISTS "scoped insert" ON public.bank_statement_lines;
DROP POLICY IF EXISTS "scoped update" ON public.bank_statement_lines;
DROP POLICY IF EXISTS "scoped delete" ON public.bank_statement_lines;
CREATE POLICY "scoped read" ON public.bank_statement_lines
  FOR SELECT TO authenticated
  USING (public.bank_statement_company_accessible(company_id));

REVOKE ALL PRIVILEGES ON TABLE public.bank_statement_lines
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.bank_statement_lines TO authenticated;
