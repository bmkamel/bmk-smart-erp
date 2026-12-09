-- Logistics & shipping, and quality control.

CREATE TABLE public.carriers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  contact_phone text,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.shipments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  reference text NOT NULL,
  carrier_id uuid REFERENCES public.carriers(id),
  delivery_id uuid REFERENCES public.deliveries(id),
  origin text,
  destination text,
  ship_date date NOT NULL DEFAULT current_date,
  tracking_no text,
  cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_transit','delivered','returned','cancelled')),
  UNIQUE (company_id, reference)
);
CREATE INDEX ON public.shipments(carrier_id);
CREATE INDEX ON public.shipments(delivery_id);

CREATE TABLE public.shipment_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  shipment_id uuid NOT NULL REFERENCES public.shipments(id) ON DELETE CASCADE,
  item_id uuid REFERENCES public.items(id),
  description text NOT NULL DEFAULT '',
  quantity numeric(18,4) NOT NULL DEFAULT 1,
  uom_id uuid REFERENCES public.units_of_measure(id)
);
CREATE INDEX ON public.shipment_lines(shipment_id);

CREATE TABLE public.qc_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  reference text NOT NULL,
  item_id uuid REFERENCES public.items(id),
  grn_id uuid REFERENCES public.goods_receipts(id),
  inspection_date date NOT NULL DEFAULT current_date,
  inspector_id uuid REFERENCES public.employees(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','completed','cancelled')),
  result text NOT NULL DEFAULT 'pending' CHECK (result IN ('pending','pass','fail')),
  UNIQUE (company_id, reference)
);
CREATE INDEX ON public.qc_inspections(item_id);
CREATE INDEX ON public.qc_inspections(grn_id);

CREATE TABLE public.qc_inspection_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  inspection_id uuid NOT NULL REFERENCES public.qc_inspections(id) ON DELETE CASCADE,
  parameter text NOT NULL,
  expected_value text,
  actual_value text,
  result text NOT NULL DEFAULT 'pending' CHECK (result IN ('pending','pass','fail'))
);
CREATE INDEX ON public.qc_inspection_lines(inspection_id);

SELECT public.erp_secure_tables(ARRAY[
  'carriers','shipments','shipment_lines','qc_inspections','qc_inspection_lines'
]);
CREATE TRIGGER trg_guard_shipment BEFORE UPDATE OR DELETE ON public.shipments FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_qc BEFORE UPDATE OR DELETE ON public.qc_inspections FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
