-- Point of Sale / Retail.

CREATE TABLE public.pos_terminals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  warehouse_id uuid REFERENCES public.warehouses(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.pos_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  terminal_id uuid NOT NULL REFERENCES public.pos_terminals(id),
  opened_by uuid,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  opening_float numeric(18,2) NOT NULL DEFAULT 0,
  closing_amount numeric(18,2),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed'))
);
CREATE INDEX ON public.pos_sessions(terminal_id);

CREATE TABLE public.pos_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.pos_sessions(id),
  order_number text NOT NULL,
  customer_id uuid REFERENCES public.customers(id),
  order_date timestamptz NOT NULL DEFAULT now(),
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','paid','refunded','void')),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  UNIQUE (company_id, order_number)
);
CREATE INDEX ON public.pos_orders(session_id);

CREATE TABLE public.pos_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.pos_orders(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  item_id uuid NOT NULL REFERENCES public.items(id),
  quantity numeric(18,4) NOT NULL CHECK (quantity <> 0),
  unit_price numeric(18,4) NOT NULL DEFAULT 0,
  discount_percent numeric(9,4) NOT NULL DEFAULT 0,
  tax_code_id uuid REFERENCES public.tax_codes(id),
  line_total numeric(18,2) NOT NULL DEFAULT 0,
  UNIQUE (order_id, line_no)
);
CREATE INDEX ON public.pos_order_lines(order_id);

CREATE TABLE public.pos_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.pos_orders(id) ON DELETE CASCADE,
  payment_method text NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash','card','wallet','credit','voucher')),
  amount numeric(18,2) NOT NULL CHECK (amount <> 0),
  cash_account_id uuid REFERENCES public.cash_accounts(id)
);
CREATE INDEX ON public.pos_payments(order_id);

SELECT public.erp_secure_tables(ARRAY[
  'pos_terminals','pos_sessions','pos_orders','pos_order_lines','pos_payments'
]);
CREATE TRIGGER trg_guard_posorder BEFORE UPDATE OR DELETE ON public.pos_orders FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
