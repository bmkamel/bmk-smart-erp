CREATE TYPE public.cash_account_kind AS ENUM ('cash_box','bank');
CREATE TABLE public.cash_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, branch_id uuid REFERENCES public.branches(id), gl_account_id uuid NOT NULL REFERENCES public.accounts(id), kind public.cash_account_kind NOT NULL, name_en text NOT NULL, name_ar text NOT NULL, bank_name text, iban text, currency char(3) NOT NULL DEFAULT 'AED', is_active boolean NOT NULL DEFAULT true, UNIQUE (company_id, gl_account_id));
CREATE INDEX ON public.cash_accounts(branch_id); CREATE INDEX ON public.cash_accounts(gl_account_id);
CREATE TABLE public.bank_reconciliations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, cash_account_id uuid NOT NULL REFERENCES public.cash_accounts(id) ON DELETE CASCADE, statement_date date NOT NULL, statement_balance numeric(18,2) NOT NULL, book_balance numeric(18,2) NOT NULL, is_completed boolean NOT NULL DEFAULT false, completed_by uuid, completed_at timestamptz, UNIQUE (cash_account_id, statement_date));
CREATE INDEX ON public.bank_reconciliations(company_id);
CREATE TABLE public.bank_statement_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, cash_account_id uuid NOT NULL REFERENCES public.cash_accounts(id) ON DELETE CASCADE, txn_date date NOT NULL, description text NOT NULL DEFAULT '', reference text, amount numeric(18,2) NOT NULL CHECK (amount <> 0), matched_line_id uuid REFERENCES public.journal_lines(id), reconciliation_id uuid REFERENCES public.bank_reconciliations(id));
CREATE INDEX ON public.bank_statement_lines(cash_account_id, txn_date); CREATE INDEX ON public.bank_statement_lines(company_id); CREATE INDEX ON public.bank_statement_lines(matched_line_id); CREATE INDEX ON public.bank_statement_lines(reconciliation_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cash_accounts, public.bank_reconciliations, public.bank_statement_lines TO authenticated;
GRANT ALL ON public.cash_accounts, public.bank_reconciliations, public.bank_statement_lines TO service_role;
ALTER TABLE public.cash_accounts ENABLE ROW LEVEL SECURITY; ALTER TABLE public.bank_reconciliations ENABLE ROW LEVEL SECURITY; ALTER TABLE public.bank_statement_lines ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['cash_accounts','bank_reconciliations','bank_statement_lines'] LOOP
  EXECUTE format('CREATE POLICY "scoped read" ON public.%I FOR SELECT TO authenticated USING (company_id IN (select public.user_company_ids()))', t);
  EXECUTE format('CREATE POLICY "scoped insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (company_id IN (select public.user_company_ids()))', t);
  EXECUTE format('CREATE POLICY "scoped update" ON public.%I FOR UPDATE TO authenticated USING (company_id IN (select public.user_company_ids())) WITH CHECK (company_id IN (select public.user_company_ids()))', t);
  EXECUTE format('CREATE POLICY "scoped delete" ON public.%I FOR DELETE TO authenticated USING (company_id IN (select public.user_company_ids()))', t);
  EXECUTE format('CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_audit()', t);
END LOOP; END $$;
CREATE FUNCTION public.guard_reconciliation() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN
  IF TG_TABLE_NAME = 'bank_reconciliations' THEN
    IF TG_OP <> 'INSERT' AND OLD.is_completed THEN RAISE EXCEPTION 'Completed reconciliations are locked'; END IF;
  ELSIF EXISTS (SELECT 1 FROM bank_reconciliations WHERE is_completed AND id = coalesce(OLD.reconciliation_id, NEW.reconciliation_id)) THEN
    RAISE EXCEPTION 'Statement lines of a completed reconciliation are locked';
  END IF;
  RETURN coalesce(NEW, OLD); END $$;
CREATE TRIGGER trg_guard_rec BEFORE UPDATE OR DELETE ON public.bank_reconciliations FOR EACH ROW EXECUTE FUNCTION public.guard_reconciliation();
CREATE TRIGGER trg_guard_bsl BEFORE UPDATE OR DELETE ON public.bank_statement_lines FOR EACH ROW EXECUTE FUNCTION public.guard_reconciliation();