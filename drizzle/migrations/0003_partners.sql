-- Business partners: customers and suppliers with shared contacts/addresses/banks.

CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  legal_name text,
  tax_registration_no text,
  payment_term_id uuid REFERENCES public.payment_terms(id),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  credit_limit numeric(18,2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  receivable_account_id uuid REFERENCES public.accounts(id),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.customers(payment_term_id);

CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  legal_name text,
  tax_registration_no text,
  payment_term_id uuid REFERENCES public.payment_terms(id),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  payable_account_id uuid REFERENCES public.accounts(id),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.suppliers(payment_term_id);

CREATE TABLE public.partner_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE CASCADE,
  name text NOT NULL,
  title text,
  email text,
  phone text,
  is_primary boolean NOT NULL DEFAULT false,
  CHECK ((customer_id IS NOT NULL) <> (supplier_id IS NOT NULL))
);
CREATE INDEX ON public.partner_contacts(customer_id);
CREATE INDEX ON public.partner_contacts(supplier_id);

CREATE TABLE public.partner_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE CASCADE,
  address_type text NOT NULL DEFAULT 'billing' CHECK (address_type IN ('billing','shipping','other')),
  line1 text NOT NULL,
  line2 text,
  city text,
  state text,
  country_code char(2),
  postal_code text,
  is_primary boolean NOT NULL DEFAULT false,
  CHECK ((customer_id IS NOT NULL) <> (supplier_id IS NOT NULL))
);
CREATE INDEX ON public.partner_addresses(customer_id);
CREATE INDEX ON public.partner_addresses(supplier_id);

CREATE TABLE public.partner_bank_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  supplier_id uuid REFERENCES public.suppliers(id) ON DELETE CASCADE,
  bank_name text NOT NULL,
  account_name text,
  iban text,
  swift text,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  CHECK ((customer_id IS NOT NULL) <> (supplier_id IS NOT NULL))
);
CREATE INDEX ON public.partner_bank_accounts(customer_id);
CREATE INDEX ON public.partner_bank_accounts(supplier_id);

SELECT public.erp_secure_tables(ARRAY[
  'customers','suppliers','partner_contacts','partner_addresses','partner_bank_accounts'
]);
