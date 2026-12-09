-- After-sales warranty / RMA, and non-profit fund accounting.

CREATE TABLE public.warranties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  warranty_number text NOT NULL,
  item_id uuid REFERENCES public.items(id),
  serial_no text,
  customer_id uuid REFERENCES public.customers(id),
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  terms text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','expired','void')),
  UNIQUE (company_id, warranty_number)
);
CREATE INDEX ON public.warranties(item_id);
CREATE INDEX ON public.warranties(customer_id);

CREATE TABLE public.rma_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  rma_number text NOT NULL,
  reason text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','received','refunded','rejected','closed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, rma_number)
);
CREATE INDEX ON public.rma_requests(customer_id);

CREATE TABLE public.rma_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  rma_id uuid NOT NULL REFERENCES public.rma_requests(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id),
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  reason text
);
CREATE INDEX ON public.rma_lines(rma_id);

CREATE TABLE public.funds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  fund_type text NOT NULL DEFAULT 'unrestricted' CHECK (fund_type IN ('unrestricted','temporarily_restricted','permanently_restricted')),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.grants_received (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  fund_id uuid REFERENCES public.funds(id),
  grant_number text NOT NULL,
  grantor text NOT NULL,
  amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  start_date date,
  end_date date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','completed','cancelled')),
  UNIQUE (company_id, grant_number)
);
CREATE INDEX ON public.grants_received(fund_id);

CREATE TABLE public.donations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  fund_id uuid REFERENCES public.funds(id),
  donor_name text NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  donation_date date NOT NULL DEFAULT current_date,
  receipt_number text,
  journal_entry_id uuid REFERENCES public.journal_entries(id)
);
CREATE INDEX ON public.donations(fund_id);

SELECT public.erp_secure_tables(ARRAY[
  'warranties','rma_requests','rma_lines','funds','grants_received','donations'
]);
CREATE TRIGGER trg_guard_rma BEFORE UPDATE OR DELETE ON public.rma_requests FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
