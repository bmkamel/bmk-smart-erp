-- Manufacturing: work centers, BOMs, routings, production orders, material issues.

CREATE TABLE public.work_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  cost_per_hour numeric(18,4) NOT NULL DEFAULT 0 CHECK (cost_per_hour >= 0),
  capacity_per_day numeric(10,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.bills_of_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  output_quantity numeric(18,4) NOT NULL DEFAULT 1 CHECK (output_quantity > 0),
  uom_id uuid REFERENCES public.units_of_measure(id),
  version integer NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.bills_of_materials(item_id);

CREATE TABLE public.bom_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bom_id uuid NOT NULL REFERENCES public.bills_of_materials(id) ON DELETE CASCADE,
  component_item_id uuid NOT NULL REFERENCES public.items(id),
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  uom_id uuid REFERENCES public.units_of_measure(id),
  scrap_percent numeric(9,4) NOT NULL DEFAULT 0 CHECK (scrap_percent >= 0)
);
CREATE INDEX ON public.bom_lines(bom_id);
CREATE INDEX ON public.bom_lines(component_item_id);

CREATE TABLE public.routings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bom_id uuid REFERENCES public.bills_of_materials(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.routing_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  routing_id uuid NOT NULL REFERENCES public.routings(id) ON DELETE CASCADE,
  operation_no integer NOT NULL,
  work_center_id uuid REFERENCES public.work_centers(id),
  name_en text NOT NULL,
  name_ar text NOT NULL,
  setup_time_minutes numeric(10,2) NOT NULL DEFAULT 0,
  run_time_minutes numeric(10,2) NOT NULL DEFAULT 0,
  UNIQUE (routing_id, operation_no)
);
CREATE INDEX ON public.routing_operations(routing_id);

CREATE TABLE public.production_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  order_number text NOT NULL,
  item_id uuid NOT NULL REFERENCES public.items(id),
  bom_id uuid REFERENCES public.bills_of_materials(id),
  routing_id uuid REFERENCES public.routings(id),
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  warehouse_id uuid REFERENCES public.warehouses(id),
  planned_start date,
  planned_end date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','released','in_progress','done','closed','cancelled')),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, order_number)
);
CREATE INDEX ON public.production_orders(item_id);

CREATE TABLE public.production_order_operations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  production_order_id uuid NOT NULL REFERENCES public.production_orders(id) ON DELETE CASCADE,
  operation_no integer NOT NULL,
  work_center_id uuid REFERENCES public.work_centers(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','done')),
  actual_minutes numeric(10,2) NOT NULL DEFAULT 0,
  UNIQUE (production_order_id, operation_no)
);
CREATE INDEX ON public.production_order_operations(production_order_id);

CREATE TABLE public.material_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  production_order_id uuid NOT NULL REFERENCES public.production_orders(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.items(id),
  quantity numeric(18,4) NOT NULL CHECK (quantity > 0),
  warehouse_id uuid REFERENCES public.warehouses(id),
  issue_date date NOT NULL DEFAULT current_date,
  stock_move_id uuid REFERENCES public.stock_moves(id)
);
CREATE INDEX ON public.material_issues(production_order_id);
CREATE INDEX ON public.material_issues(item_id);

SELECT public.erp_secure_tables(ARRAY[
  'work_centers','bills_of_materials','bom_lines','routings','routing_operations',
  'production_orders','production_order_operations','material_issues'
]);

CREATE TRIGGER trg_guard_prodorder BEFORE UPDATE OR DELETE ON public.production_orders FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
