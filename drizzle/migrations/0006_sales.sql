-- Order-to-Cash: price lists, quotations, sales orders, deliveries, AR invoices, receipts.

CREATE TABLE public.price_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.price_list_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  price_list_id uuid NOT NULL REFERENCES public.price_lists(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  unit_price numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  min_qty numeric(18,4) NOT NULL DEFAULT 0,
  UNIQUE (price_list_id, item_id, min_qty)
);
CREATE INDEX ON public.price_list_items(item_id);

CREATE TABLE public.sales_quotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  quote_number text NOT NULL,
  quote_date date NOT NULL DEFAULT current_date,
  valid_until date,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','sent','accepted','rejected','expired','cancelled')),
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, quote_number)
);
CREATE INDEX ON public.sales_quotations(customer_id);

CREATE TABLE public.sales_quotation_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  quotation_id uuid NOT NULL REFERENCES public.sales_quotations(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  item_id uuid REFERENCES public.items(id),
  description text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  uom_id uuid REFERENCES public.units_of_measure(id),
  unit_price numeric(18,4) NOT NULL DEFAULT 0,
  discount_percent numeric(9,4) NOT NULL DEFAULT 0,
  tax_code_id uuid REFERENCES public.tax_codes(id),
  line_total numeric(18,2) NOT NULL DEFAULT 0,
  UNIQUE (quotation_id, line_no)
);
CREATE INDEX ON public.sales_quotation_lines(quotation_id);

CREATE TABLE public.sales_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  quotation_id uuid REFERENCES public.sales_quotations(id),
  so_number text NOT NULL,
  order_date date NOT NULL DEFAULT current_date,
  delivery_date date,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  payment_term_id uuid REFERENCES public.payment_terms(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','confirmed','partially_delivered','delivered','invoiced','closed','cancelled')),
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, so_number)
);
CREATE INDEX ON public.sales_orders(customer_id);

CREATE TABLE public.sales_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  so_id uuid NOT NULL REFERENCES public.sales_orders(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  item_id uuid REFERENCES public.items(id),
  description text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  uom_id uuid REFERENCES public.units_of_measure(id),
  unit_price numeric(18,4) NOT NULL DEFAULT 0,
  discount_percent numeric(9,4) NOT NULL DEFAULT 0,
  tax_code_id uuid REFERENCES public.tax_codes(id),
  line_total numeric(18,2) NOT NULL DEFAULT 0,
  delivered_qty numeric(18,4) NOT NULL DEFAULT 0,
  UNIQUE (so_id, line_no)
);
CREATE INDEX ON public.sales_order_lines(so_id);
CREATE INDEX ON public.sales_order_lines(item_id);

CREATE TABLE public.deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  so_id uuid REFERENCES public.sales_orders(id),
  dn_number text NOT NULL,
  delivery_date date NOT NULL DEFAULT current_date,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, dn_number)
);
CREATE INDEX ON public.deliveries(customer_id);
CREATE INDEX ON public.deliveries(so_id);

CREATE TABLE public.delivery_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  delivery_id uuid NOT NULL REFERENCES public.deliveries(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  so_line_id uuid REFERENCES public.sales_order_lines(id),
  item_id uuid NOT NULL REFERENCES public.items(id),
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  uom_id uuid REFERENCES public.units_of_measure(id),
  bin_id uuid REFERENCES public.stock_bins(id),
  UNIQUE (delivery_id, line_no)
);
CREATE INDEX ON public.delivery_lines(delivery_id);

CREATE TABLE public.ar_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  so_id uuid REFERENCES public.sales_orders(id),
  invoice_number text NOT NULL,
  invoice_date date NOT NULL DEFAULT current_date,
  due_date date,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','partially_paid','paid','cancelled')),
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  paid_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, invoice_number)
);
CREATE INDEX ON public.ar_invoices(customer_id);
CREATE INDEX ON public.ar_invoices(status);

CREATE TABLE public.ar_invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.ar_invoices(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  item_id uuid REFERENCES public.items(id),
  account_id uuid REFERENCES public.accounts(id),
  description text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL DEFAULT 1,
  unit_price numeric(18,4) NOT NULL DEFAULT 0,
  tax_code_id uuid REFERENCES public.tax_codes(id),
  line_total numeric(18,2) NOT NULL DEFAULT 0,
  UNIQUE (invoice_id, line_no)
);
CREATE INDEX ON public.ar_invoice_lines(invoice_id);

CREATE TABLE public.ar_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  receipt_number text NOT NULL,
  receipt_date date NOT NULL DEFAULT current_date,
  cash_account_id uuid REFERENCES public.cash_accounts(id),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, receipt_number)
);
CREATE INDEX ON public.ar_receipts(customer_id);

CREATE TABLE public.ar_receipt_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  receipt_id uuid NOT NULL REFERENCES public.ar_receipts(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.ar_invoices(id),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  UNIQUE (receipt_id, invoice_id)
);
CREATE INDEX ON public.ar_receipt_allocations(invoice_id);

SELECT public.erp_secure_tables(ARRAY[
  'price_lists','price_list_items','sales_quotations','sales_quotation_lines',
  'sales_orders','sales_order_lines','deliveries','delivery_lines',
  'ar_invoices','ar_invoice_lines','ar_receipts','ar_receipt_allocations'
]);

CREATE TRIGGER trg_guard_quote BEFORE UPDATE OR DELETE ON public.sales_quotations FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_so BEFORE UPDATE OR DELETE ON public.sales_orders FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_dn BEFORE UPDATE OR DELETE ON public.deliveries FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_arinv BEFORE UPDATE OR DELETE ON public.ar_invoices FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_arrcp BEFORE UPDATE OR DELETE ON public.ar_receipts FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
