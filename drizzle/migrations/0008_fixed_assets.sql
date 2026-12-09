-- Fixed Assets: categories, assets, depreciation, disposals, transfers, maintenance.

CREATE TABLE public.asset_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  default_useful_life_years numeric(6,2) NOT NULL DEFAULT 5 CHECK (default_useful_life_years > 0),
  default_depreciation_method text NOT NULL DEFAULT 'straight_line' CHECK (default_depreciation_method IN ('straight_line','declining_balance','units_of_production')),
  asset_account_id uuid REFERENCES public.accounts(id),
  depreciation_expense_account_id uuid REFERENCES public.accounts(id),
  accumulated_depreciation_account_id uuid REFERENCES public.accounts(id),
  UNIQUE (company_id, code)
);

CREATE TABLE public.fixed_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  category_id uuid REFERENCES public.asset_categories(id),
  cost_center_id uuid REFERENCES public.cost_centers(id),
  asset_code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  acquisition_date date NOT NULL,
  acquisition_cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (acquisition_cost >= 0),
  salvage_value numeric(18,2) NOT NULL DEFAULT 0 CHECK (salvage_value >= 0),
  useful_life_years numeric(6,2) NOT NULL DEFAULT 5 CHECK (useful_life_years > 0),
  depreciation_method text NOT NULL DEFAULT 'straight_line' CHECK (depreciation_method IN ('straight_line','declining_balance','units_of_production')),
  accumulated_depreciation numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','fully_depreciated','disposed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, asset_code)
);
CREATE INDEX ON public.fixed_assets(category_id);

CREATE TABLE public.depreciation_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.fixed_assets(id) ON DELETE CASCADE,
  period_date date NOT NULL,
  depreciation_amount numeric(18,2) NOT NULL DEFAULT 0,
  accumulated_depreciation numeric(18,2) NOT NULL DEFAULT 0,
  net_book_value numeric(18,2) NOT NULL DEFAULT 0,
  is_posted boolean NOT NULL DEFAULT false,
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  UNIQUE (asset_id, period_date)
);
CREATE INDEX ON public.depreciation_schedules(company_id);

CREATE TABLE public.asset_disposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.fixed_assets(id) ON DELETE CASCADE,
  disposal_date date NOT NULL DEFAULT current_date,
  disposal_type text NOT NULL DEFAULT 'sale' CHECK (disposal_type IN ('sale','scrap','donation','write_off')),
  proceeds numeric(18,2) NOT NULL DEFAULT 0 CHECK (proceeds >= 0),
  gain_loss numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  notes text
);
CREATE INDEX ON public.asset_disposals(asset_id);

CREATE TABLE public.asset_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.fixed_assets(id) ON DELETE CASCADE,
  transfer_date date NOT NULL DEFAULT current_date,
  from_branch_id uuid REFERENCES public.branches(id),
  to_branch_id uuid REFERENCES public.branches(id),
  from_cost_center_id uuid REFERENCES public.cost_centers(id),
  to_cost_center_id uuid REFERENCES public.cost_centers(id),
  notes text
);
CREATE INDEX ON public.asset_transfers(asset_id);

CREATE TABLE public.asset_maintenance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.fixed_assets(id) ON DELETE CASCADE,
  maintenance_date date NOT NULL DEFAULT current_date,
  description text NOT NULL DEFAULT '',
  cost numeric(18,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  performed_by text
);
CREATE INDEX ON public.asset_maintenance(asset_id);

SELECT public.erp_secure_tables(ARRAY[
  'asset_categories','fixed_assets','depreciation_schedules','asset_disposals',
  'asset_transfers','asset_maintenance'
]);

CREATE TRIGGER trg_guard_disposal BEFORE UPDATE OR DELETE ON public.asset_disposals FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
