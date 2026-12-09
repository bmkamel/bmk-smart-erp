-- Inventory: items, warehouses, bins, stock ledger, valuation, counts.

CREATE TABLE public.item_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.item_categories(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.item_categories(parent_id);

CREATE TABLE public.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  category_id uuid REFERENCES public.item_categories(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  item_type text NOT NULL DEFAULT 'stock' CHECK (item_type IN ('stock','service','non_stock')),
  base_uom_id uuid REFERENCES public.units_of_measure(id),
  purchase_uom_id uuid REFERENCES public.units_of_measure(id),
  sales_uom_id uuid REFERENCES public.units_of_measure(id),
  cost_method text NOT NULL DEFAULT 'average' CHECK (cost_method IN ('standard','average','fifo')),
  standard_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (standard_cost >= 0),
  sales_price numeric(18,4) NOT NULL DEFAULT 0 CHECK (sales_price >= 0),
  inventory_account_id uuid REFERENCES public.accounts(id),
  purchase_account_id uuid REFERENCES public.accounts(id),
  sales_account_id uuid REFERENCES public.accounts(id),
  tax_code_id uuid REFERENCES public.tax_codes(id),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.items(category_id);

CREATE TABLE public.item_barcodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  barcode text NOT NULL,
  uom_id uuid REFERENCES public.units_of_measure(id),
  UNIQUE (company_id, barcode)
);
CREATE INDEX ON public.item_barcodes(item_id);

CREATE TABLE public.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.warehouses(branch_id);

CREATE TABLE public.stock_bins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  UNIQUE (warehouse_id, code)
);

CREATE TABLE public.item_warehouse_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE CASCADE,
  reorder_point numeric(18,4) NOT NULL DEFAULT 0,
  reorder_qty numeric(18,4) NOT NULL DEFAULT 0,
  min_qty numeric(18,4) NOT NULL DEFAULT 0,
  max_qty numeric(18,4),
  UNIQUE (item_id, warehouse_id)
);

-- Stock ledger: signed quantity (positive = in, negative = out).
CREATE TABLE public.stock_moves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  bin_id uuid REFERENCES public.stock_bins(id),
  move_date date NOT NULL DEFAULT current_date,
  move_type text NOT NULL CHECK (move_type IN ('receipt','issue','transfer_in','transfer_out','adjustment','production_in','production_out')),
  quantity numeric(18,4) NOT NULL CHECK (quantity <> 0),
  unit_cost numeric(18,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  reference_type text,
  reference_id uuid,
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.stock_moves(item_id, warehouse_id, move_date);
CREATE INDEX ON public.stock_moves(company_id, move_date);
CREATE INDEX ON public.stock_moves(journal_entry_id);

CREATE TABLE public.stock_valuation_layers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  move_id uuid NOT NULL REFERENCES public.stock_moves(id) ON DELETE CASCADE,
  quantity numeric(18,4) NOT NULL,
  unit_cost numeric(18,4) NOT NULL DEFAULT 0,
  value numeric(18,2) NOT NULL DEFAULT 0,
  remaining_qty numeric(18,4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.stock_valuation_layers(item_id, warehouse_id);
CREATE INDEX ON public.stock_valuation_layers(move_id);

CREATE TABLE public.inventory_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id),
  count_number text NOT NULL,
  count_date date NOT NULL DEFAULT current_date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','counted','posted','cancelled')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, count_number)
);
CREATE INDEX ON public.inventory_counts(warehouse_id);

CREATE TABLE public.inventory_count_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  count_id uuid NOT NULL REFERENCES public.inventory_counts(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id),
  bin_id uuid REFERENCES public.stock_bins(id),
  system_qty numeric(18,4) NOT NULL DEFAULT 0,
  counted_qty numeric(18,4) NOT NULL DEFAULT 0,
  variance_qty numeric(18,4) GENERATED ALWAYS AS (counted_qty - system_qty) STORED
);
CREATE INDEX ON public.inventory_count_lines(count_id);
CREATE INDEX ON public.inventory_count_lines(item_id);

SELECT public.erp_secure_tables(ARRAY[
  'item_categories','items','item_barcodes','warehouses','stock_bins',
  'item_warehouse_settings','stock_moves','stock_valuation_layers',
  'inventory_counts','inventory_count_lines'
]);
CREATE TRIGGER trg_guard_count BEFORE UPDATE OR DELETE ON public.inventory_counts FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
