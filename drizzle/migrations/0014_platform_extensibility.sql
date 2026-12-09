-- Platform extensibility: geography, company settings, feature flags, custom
-- fields (EAV), tags, and document templates. This layer lets any industry be
-- modeled without new tables.

-- Global geography reference (no company scope).
CREATE TABLE public.countries (
  code char(2) PRIMARY KEY,
  iso3 char(3) NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  phone_code text,
  default_currency char(3) REFERENCES public.currencies(code),
  is_active boolean NOT NULL DEFAULT true
);
CREATE TABLE public.country_regions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code char(2) NOT NULL REFERENCES public.countries(code) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  UNIQUE (country_code, code)
);
GRANT SELECT ON public.countries, public.country_regions TO authenticated;
GRANT ALL ON public.countries, public.country_regions TO service_role;
ALTER TABLE public.countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.country_regions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated read" ON public.countries FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated read" ON public.country_regions FOR SELECT TO authenticated USING (true);
INSERT INTO public.countries(code,iso3,name_en,name_ar,phone_code,default_currency) VALUES
  ('AE','ARE','United Arab Emirates','الإمارات العربية المتحدة','971','AED'),
  ('SA','SAU','Saudi Arabia','السعودية','966','SAR'),
  ('EG','EGY','Egypt','مصر','20','EGP'),
  ('US','USA','United States','الولايات المتحدة','1','USD'),
  ('GB','GBR','United Kingdom','المملكة المتحدة','44','GBP');

-- Company configuration (generic key/value) and feature flags.
CREATE TABLE public.company_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  setting_key text NOT NULL,
  setting_value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, setting_key)
);

CREATE TABLE public.feature_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  feature_key text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT false,
  UNIQUE (company_id, feature_key)
);

-- Custom fields (EAV) — attach typed attributes to any entity per company.
CREATE TABLE public.custom_field_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  field_key text NOT NULL,
  label_en text NOT NULL,
  label_ar text NOT NULL,
  data_type text NOT NULL DEFAULT 'text' CHECK (data_type IN ('text','number','date','boolean','select')),
  is_required boolean NOT NULL DEFAULT false,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, entity_type, field_key)
);

CREATE TABLE public.custom_field_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  field_key text NOT NULL,
  value_text text,
  value_number numeric(20,6),
  value_date date,
  value_bool boolean,
  UNIQUE (company_id, entity_type, entity_id, field_key)
);
CREATE INDEX ON public.custom_field_values(entity_type, entity_id);

-- Tags, usable on any entity.
CREATE TABLE public.tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  color text,
  UNIQUE (company_id, code)
);
CREATE TABLE public.entity_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  UNIQUE (tag_id, entity_type, entity_id)
);
CREATE INDEX ON public.entity_tags(entity_type, entity_id);

-- Printable document templates (invoices, POs, payslips, ...).
CREATE TABLE public.document_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  doc_type text NOT NULL,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  content text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  UNIQUE (company_id, code)
);

SELECT public.erp_secure_tables(ARRAY[
  'company_settings','feature_flags','custom_field_definitions','custom_field_values',
  'tags','entity_tags','document_templates'
]);
