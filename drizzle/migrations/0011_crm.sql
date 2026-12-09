-- CRM: pipelines, stages, leads, opportunities, activities, campaigns.

CREATE TABLE public.crm_pipelines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.crm_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  pipeline_id uuid NOT NULL REFERENCES public.crm_pipelines(id) ON DELETE CASCADE,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  probability_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (probability_percent BETWEEN 0 AND 100),
  is_won boolean NOT NULL DEFAULT false,
  is_lost boolean NOT NULL DEFAULT false,
  UNIQUE (pipeline_id, sort_order)
);
CREATE INDEX ON public.crm_stages(pipeline_id);

CREATE TABLE public.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  start_date date,
  end_date date,
  budget numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','completed','cancelled')),
  UNIQUE (company_id, code)
);

CREATE TABLE public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  company_name text,
  email text,
  phone text,
  source text,
  campaign_id uuid REFERENCES public.campaigns(id),
  owner_id uuid REFERENCES public.employees(id),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','qualified','unqualified','converted')),
  customer_id uuid REFERENCES public.customers(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.leads(owner_id);

CREATE TABLE public.opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  pipeline_id uuid REFERENCES public.crm_pipelines(id),
  stage_id uuid REFERENCES public.crm_stages(id),
  customer_id uuid REFERENCES public.customers(id),
  lead_id uuid REFERENCES public.leads(id),
  name text NOT NULL,
  amount numeric(18,2) NOT NULL DEFAULT 0,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  expected_close_date date,
  probability_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (probability_percent BETWEEN 0 AND 100),
  owner_id uuid REFERENCES public.employees(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','won','lost')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.opportunities(stage_id);
CREATE INDEX ON public.opportunities(customer_id);

CREATE TABLE public.crm_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  activity_type text NOT NULL DEFAULT 'task' CHECK (activity_type IN ('call','email','meeting','task','note')),
  subject text NOT NULL,
  description text,
  due_date date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  lead_id uuid REFERENCES public.leads(id) ON DELETE CASCADE,
  opportunity_id uuid REFERENCES public.opportunities(id) ON DELETE CASCADE,
  owner_id uuid REFERENCES public.employees(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.crm_activities(lead_id);
CREATE INDEX ON public.crm_activities(opportunity_id);

SELECT public.erp_secure_tables(ARRAY[
  'crm_pipelines','crm_stages','campaigns','leads','opportunities','crm_activities'
]);
