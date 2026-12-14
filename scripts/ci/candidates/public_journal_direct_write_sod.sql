-- REVIEW CANDIDATE ONLY. Do not apply to the managed Lovable database.
-- The legacy public journal tables are presentation/read surfaces. Direct API
-- writes bypass bmk_transition_journal's distinct maker/checker lifecycle.
-- Keep reads available while requiring server-owned SECURITY DEFINER RPCs for
-- inserts, updates, deletes, truncates, trigger management and references.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.journal_entries, public.journal_lines
  FROM PUBLIC, anon, authenticated;
