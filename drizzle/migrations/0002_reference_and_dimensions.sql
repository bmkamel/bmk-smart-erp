-- Reference data, GL dimensions, tax, and shared helpers.
-- Builds on 0000 (org + GL) and 0001 (cash). Additive only.

-- ---------------------------------------------------------------------------
-- Shared security helper: company-scoped grants + RLS + audit, matching 0000.
-- Every table passed here MUST have a company_id column.
-- ---------------------------------------------------------------------------
CREATE FUNCTION public.erp_secure_tables(tbls text[]) RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE t text; BEGIN
  FOREACH t IN ARRAY tbls LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "scoped read" ON public.%I FOR SELECT TO authenticated USING (company_id IN (select public.user_company_ids()))', t);
    EXECUTE format('CREATE POLICY "scoped insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (company_id IN (select public.user_company_ids()))', t);
    EXECUTE format('CREATE POLICY "scoped update" ON public.%I FOR UPDATE TO authenticated USING (company_id IN (select public.user_company_ids())) WITH CHECK (company_id IN (select public.user_company_ids()))', t);
    EXECUTE format('CREATE POLICY "scoped delete" ON public.%I FOR DELETE TO authenticated USING (company_id IN (select public.user_company_ids()))', t);
    EXECUTE format('CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_audit()', t);
  END LOOP;
END $fn$;

-- Shared document-status guard: a document row is immutable once its status
-- leaves 'draft' (edits must go through reversal/amendment), except an explicit
-- transition INTO a terminal/cancelled/posted state. Attach per module.
CREATE FUNCTION public.guard_doc_status() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft documents can be deleted (status=%)', OLD.status; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status NOT IN ('draft') AND NEW.status = OLD.status THEN
    RAISE EXCEPTION 'Document is locked at status % and cannot be edited', OLD.status;
  END IF;
  RETURN NEW;
END $fn$;

-- ---------------------------------------------------------------------------
-- Global reference: currencies (no company scope).
-- ---------------------------------------------------------------------------
CREATE TABLE public.currencies (
  code char(3) PRIMARY KEY,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  minor_unit smallint NOT NULL DEFAULT 2 CHECK (minor_unit BETWEEN 0 AND 4),
  is_active boolean NOT NULL DEFAULT true
);
GRANT SELECT ON public.currencies TO authenticated;
GRANT ALL ON public.currencies TO service_role;
ALTER TABLE public.currencies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated read" ON public.currencies FOR SELECT TO authenticated USING (true);
INSERT INTO public.currencies(code,name_en,name_ar,minor_unit) VALUES
  ('AED','UAE Dirham','درهم إماراتي',2),('USD','US Dollar','دولار أمريكي',2),
  ('EUR','Euro','يورو',2),('SAR','Saudi Riyal','ريال سعودي',2),
  ('GBP','Pound Sterling','جنيه إسترليني',2),('EGP','Egyptian Pound','جنيه مصري',2);

-- ---------------------------------------------------------------------------
-- Company-scoped reference & dimensions.
-- ---------------------------------------------------------------------------
CREATE TABLE public.exchange_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  from_currency char(3) NOT NULL REFERENCES public.currencies(code),
  to_currency char(3) NOT NULL REFERENCES public.currencies(code),
  rate_date date NOT NULL,
  rate numeric(20,10) NOT NULL CHECK (rate > 0),
  UNIQUE (company_id, from_currency, to_currency, rate_date),
  CHECK (from_currency <> to_currency)
);
CREATE INDEX ON public.exchange_rates(company_id, rate_date);

CREATE TABLE public.units_of_measure (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.departments(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.departments(parent_id);

CREATE TABLE public.cost_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.cost_centers(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.cost_centers(parent_id);

CREATE TABLE public.profit_centers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES public.profit_centers(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.profit_centers(parent_id);

-- Tax framework.
CREATE TABLE public.tax_authorities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  UNIQUE (company_id, code)
);

CREATE TABLE public.tax_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  authority_id uuid REFERENCES public.tax_authorities(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  tax_type text NOT NULL DEFAULT 'vat' CHECK (tax_type IN ('vat','withholding','excise','customs','other')),
  is_recoverable boolean NOT NULL DEFAULT true,
  gl_account_id uuid REFERENCES public.accounts(id),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.tax_codes(authority_id);

CREATE TABLE public.tax_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  tax_code_id uuid NOT NULL REFERENCES public.tax_codes(id) ON DELETE CASCADE,
  rate_percent numeric(9,4) NOT NULL CHECK (rate_percent >= 0),
  valid_from date NOT NULL,
  valid_to date,
  UNIQUE (tax_code_id, valid_from),
  CHECK (valid_to IS NULL OR valid_to >= valid_from)
);
CREATE INDEX ON public.tax_rates(company_id);

CREATE TABLE public.payment_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  net_days integer NOT NULL DEFAULT 0 CHECK (net_days >= 0),
  discount_percent numeric(9,4) NOT NULL DEFAULT 0 CHECK (discount_percent >= 0),
  discount_days integer NOT NULL DEFAULT 0 CHECK (discount_days >= 0),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

-- Document numbering sequences (per company + document type).
CREATE TABLE public.number_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  doc_type text NOT NULL,
  prefix text NOT NULL DEFAULT '',
  padding smallint NOT NULL DEFAULT 5 CHECK (padding BETWEEN 0 AND 12),
  next_value bigint NOT NULL DEFAULT 1 CHECK (next_value >= 1),
  UNIQUE (company_id, doc_type)
);

SELECT public.erp_secure_tables(ARRAY[
  'exchange_rates','units_of_measure','departments','cost_centers','profit_centers',
  'tax_authorities','tax_codes','tax_rates','payment_terms','number_sequences'
]);

-- GL dimensions on journal lines (additive; keep legacy free-text cost_center).
ALTER TABLE public.journal_lines ADD COLUMN cost_center_id uuid REFERENCES public.cost_centers(id);
ALTER TABLE public.journal_lines ADD COLUMN profit_center_id uuid REFERENCES public.profit_centers(id);
ALTER TABLE public.journal_lines ADD COLUMN department_id uuid REFERENCES public.departments(id);
CREATE INDEX ON public.journal_lines(cost_center_id);
CREATE INDEX ON public.journal_lines(profit_center_id);
CREATE INDEX ON public.journal_lines(department_id);
