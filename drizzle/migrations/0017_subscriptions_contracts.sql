-- Subscriptions (recurring billing) and general contracts.

CREATE TABLE public.subscription_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  billing_interval text NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('weekly','monthly','quarterly','yearly')),
  price numeric(18,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  item_id uuid REFERENCES public.items(id),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  plan_id uuid REFERENCES public.subscription_plans(id),
  subscription_number text NOT NULL,
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  next_billing_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('trial','active','paused','cancelled','expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, subscription_number)
);
CREATE INDEX ON public.subscriptions(customer_id);
CREATE INDEX ON public.subscriptions(plan_id);

CREATE TABLE public.subscription_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE CASCADE,
  item_id uuid REFERENCES public.items(id),
  description text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL DEFAULT 1,
  unit_price numeric(18,4) NOT NULL DEFAULT 0
);
CREATE INDEX ON public.subscription_lines(subscription_id);

CREATE TABLE public.contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  contract_number text NOT NULL,
  customer_id uuid REFERENCES public.customers(id),
  supplier_id uuid REFERENCES public.suppliers(id),
  contract_type text NOT NULL DEFAULT 'service' CHECK (contract_type IN ('service','supply','lease','employment','nda','other')),
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  value numeric(18,2) NOT NULL DEFAULT 0,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','expired','terminated','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, contract_number),
  CHECK (customer_id IS NULL OR supplier_id IS NULL)
);
CREATE INDEX ON public.contracts(customer_id);
CREATE INDEX ON public.contracts(supplier_id);

SELECT public.erp_secure_tables(ARRAY[
  'subscription_plans','subscriptions','subscription_lines','contracts'
]);
CREATE TRIGGER trg_guard_contract BEFORE UPDATE OR DELETE ON public.contracts FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
