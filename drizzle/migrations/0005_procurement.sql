-- Procure-to-Pay: requisitions, purchase orders, goods receipts, AP invoices, payments.

CREATE TABLE public.purchase_requisitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  pr_number text NOT NULL,
  requisition_date date NOT NULL DEFAULT current_date,
  department_id uuid REFERENCES public.departments(id),
  requested_by uuid,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','closed','cancelled')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, pr_number)
);

CREATE TABLE public.purchase_requisition_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  requisition_id uuid NOT NULL REFERENCES public.purchase_requisitions(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  item_id uuid REFERENCES public.items(id),
  description text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  uom_id uuid REFERENCES public.units_of_measure(id),
  needed_by date,
  UNIQUE (requisition_id, line_no)
);
CREATE INDEX ON public.purchase_requisition_lines(requisition_id);
CREATE INDEX ON public.purchase_requisition_lines(item_id);

CREATE TABLE public.purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  po_number text NOT NULL,
  order_date date NOT NULL DEFAULT current_date,
  expected_date date,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  payment_term_id uuid REFERENCES public.payment_terms(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','sent','partially_received','received','closed','cancelled')),
  subtotal numeric(18,2) NOT NULL DEFAULT 0,
  tax_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, po_number)
);
CREATE INDEX ON public.purchase_orders(supplier_id);

CREATE TABLE public.purchase_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  po_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  item_id uuid REFERENCES public.items(id),
  description text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  uom_id uuid REFERENCES public.units_of_measure(id),
  unit_price numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  discount_percent numeric(9,4) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0),
  tax_code_id uuid REFERENCES public.tax_codes(id),
  line_total numeric(18,2) NOT NULL DEFAULT 0,
  received_qty numeric(18,4) NOT NULL DEFAULT 0,
  UNIQUE (po_id, line_no)
);
CREATE INDEX ON public.purchase_order_lines(po_id);
CREATE INDEX ON public.purchase_order_lines(item_id);

CREATE TABLE public.goods_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  po_id uuid REFERENCES public.purchase_orders(id),
  grn_number text NOT NULL,
  receipt_date date NOT NULL DEFAULT current_date,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, grn_number)
);
CREATE INDEX ON public.goods_receipts(supplier_id);
CREATE INDEX ON public.goods_receipts(po_id);

CREATE TABLE public.goods_receipt_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  grn_id uuid NOT NULL REFERENCES public.goods_receipts(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  po_line_id uuid REFERENCES public.purchase_order_lines(id),
  item_id uuid NOT NULL REFERENCES public.items(id),
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  uom_id uuid REFERENCES public.units_of_measure(id),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  bin_id uuid REFERENCES public.stock_bins(id),
  UNIQUE (grn_id, line_no)
);
CREATE INDEX ON public.goods_receipt_lines(grn_id);
CREATE INDEX ON public.goods_receipt_lines(item_id);

CREATE TABLE public.ap_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  po_id uuid REFERENCES public.purchase_orders(id),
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
  UNIQUE (company_id, supplier_id, invoice_number)
);
CREATE INDEX ON public.ap_invoices(supplier_id);
CREATE INDEX ON public.ap_invoices(status);

CREATE TABLE public.ap_invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.ap_invoices(id) ON DELETE CASCADE,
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
CREATE INDEX ON public.ap_invoice_lines(invoice_id);

CREATE TABLE public.ap_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id),
  payment_number text NOT NULL,
  payment_date date NOT NULL DEFAULT current_date,
  cash_account_id uuid REFERENCES public.cash_accounts(id),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, payment_number)
);
CREATE INDEX ON public.ap_payments(supplier_id);

CREATE TABLE public.ap_payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payment_id uuid NOT NULL REFERENCES public.ap_payments(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES public.ap_invoices(id),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  UNIQUE (payment_id, invoice_id)
);
CREATE INDEX ON public.ap_payment_allocations(invoice_id);

SELECT public.erp_secure_tables(ARRAY[
  'purchase_requisitions','purchase_requisition_lines','purchase_orders','purchase_order_lines',
  'goods_receipts','goods_receipt_lines','ap_invoices','ap_invoice_lines',
  'ap_payments','ap_payment_allocations'
]);

CREATE TRIGGER trg_guard_pr BEFORE UPDATE OR DELETE ON public.purchase_requisitions FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_po BEFORE UPDATE OR DELETE ON public.purchase_orders FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_grn BEFORE UPDATE OR DELETE ON public.goods_receipts FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_apinv BEFORE UPDATE OR DELETE ON public.ap_invoices FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_appay BEFORE UPDATE OR DELETE ON public.ap_payments FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
