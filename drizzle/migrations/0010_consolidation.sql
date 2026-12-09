-- Group consolidation: ownership, intercompany, eliminations, FX translation.

CREATE TABLE public.company_ownership (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, -- parent
  owned_company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  ownership_percent numeric(7,4) NOT NULL CHECK (ownership_percent > 0 AND ownership_percent <= 100),
  effective_date date NOT NULL DEFAULT current_date,
  consolidation_method text NOT NULL DEFAULT 'full' CHECK (consolidation_method IN ('full','equity','proportional')),
  UNIQUE (company_id, owned_company_id, effective_date),
  CHECK (company_id <> owned_company_id)
);
CREATE INDEX ON public.company_ownership(owned_company_id);

CREATE TABLE public.intercompany_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  counterparty_company_id uuid NOT NULL REFERENCES public.companies(id),
  txn_date date NOT NULL DEFAULT current_date,
  document_type text NOT NULL DEFAULT 'other',
  document_reference text,
  amount numeric(18,2) NOT NULL DEFAULT 0,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  is_eliminated boolean NOT NULL DEFAULT false,
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  CHECK (company_id <> counterparty_company_id)
);
CREATE INDEX ON public.intercompany_transactions(company_id, txn_date);
CREATE INDEX ON public.intercompany_transactions(counterparty_company_id);

CREATE TABLE public.elimination_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  debit_account_id uuid REFERENCES public.accounts(id),
  credit_account_id uuid REFERENCES public.accounts(id),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.consolidation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  run_number text NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','calculated','approved','posted','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, run_number),
  CHECK (period_end >= period_start)
);

CREATE TABLE public.fx_translation_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  currency char(3) NOT NULL REFERENCES public.currencies(code),
  rate_date date NOT NULL,
  rate_type text NOT NULL DEFAULT 'closing' CHECK (rate_type IN ('closing','average','historical')),
  rate numeric(20,10) NOT NULL CHECK (rate > 0),
  UNIQUE (company_id, currency, rate_date, rate_type)
);

SELECT public.erp_secure_tables(ARRAY[
  'company_ownership','intercompany_transactions','elimination_rules','consolidation_runs','fx_translation_rates'
]);

CREATE TRIGGER trg_guard_consol BEFORE UPDATE OR DELETE ON public.consolidation_runs FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
