-- Service & maintenance (EAM / field service): equipment, service contracts,
-- tickets, maintenance work orders.

CREATE TABLE public.equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  asset_id uuid REFERENCES public.fixed_assets(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  serial_no text,
  location_text text,
  status text NOT NULL DEFAULT 'operational' CHECK (status IN ('operational','under_maintenance','retired')),
  UNIQUE (company_id, code)
);

CREATE TABLE public.service_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id),
  contract_number text NOT NULL,
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  value numeric(18,2) NOT NULL DEFAULT 0,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','expired','terminated','cancelled')),
  UNIQUE (company_id, contract_number)
);
CREATE INDEX ON public.service_contracts(customer_id);

CREATE TABLE public.service_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id),
  equipment_id uuid REFERENCES public.equipment(id),
  ticket_number text NOT NULL,
  subject text NOT NULL,
  description text,
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed','cancelled')),
  assigned_to uuid REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, ticket_number)
);
CREATE INDEX ON public.service_tickets(customer_id);
CREATE INDEX ON public.service_tickets(equipment_id);

CREATE TABLE public.maintenance_work_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  equipment_id uuid REFERENCES public.equipment(id),
  asset_id uuid REFERENCES public.fixed_assets(id),
  wo_number text NOT NULL,
  wo_type text NOT NULL DEFAULT 'corrective' CHECK (wo_type IN ('preventive','corrective','inspection')),
  scheduled_date date,
  completed_date date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','in_progress','done','cancelled')),
  cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  assigned_to uuid REFERENCES public.employees(id),
  UNIQUE (company_id, wo_number)
);
CREATE INDEX ON public.maintenance_work_orders(equipment_id);

CREATE TABLE public.work_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  work_order_id uuid NOT NULL REFERENCES public.maintenance_work_orders(id) ON DELETE CASCADE,
  line_type text NOT NULL DEFAULT 'labor' CHECK (line_type IN ('labor','part','service')),
  item_id uuid REFERENCES public.items(id),
  description text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL DEFAULT 1,
  unit_cost numeric(18,4) NOT NULL DEFAULT 0,
  line_total numeric(18,2) NOT NULL DEFAULT 0
);
CREATE INDEX ON public.work_order_lines(work_order_id);

SELECT public.erp_secure_tables(ARRAY[
  'equipment','service_contracts','service_tickets','maintenance_work_orders','work_order_lines'
]);
CREATE TRIGGER trg_guard_wo BEFORE UPDATE OR DELETE ON public.maintenance_work_orders FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
