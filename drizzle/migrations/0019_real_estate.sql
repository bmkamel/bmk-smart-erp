-- Real estate / property leasing: properties, units, leases, lease charges.

CREATE TABLE public.properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  property_type text NOT NULL DEFAULT 'residential' CHECK (property_type IN ('residential','commercial','industrial','land','mixed')),
  address_line text,
  city text,
  country_code char(2) REFERENCES public.countries(code),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.property_units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  area_sqm numeric(14,2),
  status text NOT NULL DEFAULT 'vacant' CHECK (status IN ('vacant','occupied','reserved','maintenance')),
  UNIQUE (property_id, code)
);
CREATE INDEX ON public.property_units(property_id);

CREATE TABLE public.leases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  property_unit_id uuid NOT NULL REFERENCES public.property_units(id),
  customer_id uuid REFERENCES public.customers(id),
  lease_number text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  rent_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (rent_amount >= 0),
  deposit_amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  billing_frequency text NOT NULL DEFAULT 'monthly' CHECK (billing_frequency IN ('monthly','quarterly','yearly')),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','expired','terminated','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, lease_number),
  CHECK (end_date >= start_date)
);
CREATE INDEX ON public.leases(property_unit_id);
CREATE INDEX ON public.leases(customer_id);

CREATE TABLE public.lease_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  lease_id uuid NOT NULL REFERENCES public.leases(id) ON DELETE CASCADE,
  charge_date date NOT NULL DEFAULT current_date,
  charge_type text NOT NULL DEFAULT 'rent' CHECK (charge_type IN ('rent','deposit','service','penalty','utility','other')),
  amount numeric(18,2) NOT NULL DEFAULT 0,
  ar_invoice_id uuid REFERENCES public.ar_invoices(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','invoiced','paid','cancelled'))
);
CREATE INDEX ON public.lease_charges(lease_id);

SELECT public.erp_secure_tables(ARRAY[
  'properties','property_units','leases','lease_charges'
]);
CREATE TRIGGER trg_guard_lease BEFORE UPDATE OR DELETE ON public.leases FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
