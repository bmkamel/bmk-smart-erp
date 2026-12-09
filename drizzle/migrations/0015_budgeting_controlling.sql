-- Budgeting & controlling: budgets, recurring journals, cost allocations.

CREATE TABLE public.budgets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  year_label text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','closed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);

CREATE TABLE public.budget_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  budget_id uuid NOT NULL REFERENCES public.budgets(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id),
  cost_center_id uuid REFERENCES public.cost_centers(id),
  fiscal_period_id uuid REFERENCES public.fiscal_periods(id),
  amount numeric(18,2) NOT NULL DEFAULT 0
);
CREATE INDEX ON public.budget_lines(budget_id);
CREATE INDEX ON public.budget_lines(account_id);

CREATE TABLE public.recurring_journals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('weekly','monthly','quarterly','yearly')),
  next_run_date date,
  memo text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.recurring_journal_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  recurring_id uuid NOT NULL REFERENCES public.recurring_journals(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id),
  description text NOT NULL DEFAULT '',
  debit numeric(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  cost_center_id uuid REFERENCES public.cost_centers(id),
  CHECK ((debit = 0) <> (credit = 0))
);
CREATE INDEX ON public.recurring_journal_lines(recurring_id);

CREATE TABLE public.allocation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  source_account_id uuid REFERENCES public.accounts(id),
  basis text NOT NULL DEFAULT 'fixed_percent' CHECK (basis IN ('fixed_percent','headcount','revenue','area','custom')),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.allocation_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rule_id uuid NOT NULL REFERENCES public.allocation_rules(id) ON DELETE CASCADE,
  cost_center_id uuid NOT NULL REFERENCES public.cost_centers(id),
  percent numeric(7,4) NOT NULL CHECK (percent >= 0 AND percent <= 100),
  UNIQUE (rule_id, cost_center_id)
);
CREATE INDEX ON public.allocation_targets(rule_id);

SELECT public.erp_secure_tables(ARRAY[
  'budgets','budget_lines','recurring_journals','recurring_journal_lines',
  'allocation_rules','allocation_targets'
]);
CREATE TRIGGER trg_guard_budget BEFORE UPDATE OR DELETE ON public.budgets FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
