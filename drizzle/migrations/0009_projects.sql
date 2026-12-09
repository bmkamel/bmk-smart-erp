-- Project accounting: projects, tasks, budgets, timesheets, expenses, milestones.

CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  customer_id uuid REFERENCES public.customers(id),
  manager_id uuid REFERENCES public.employees(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  start_date date,
  end_date date,
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  budget_amount numeric(18,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','on_hold','completed','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
CREATE INDEX ON public.projects(customer_id);

CREATE TABLE public.project_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  parent_task_id uuid REFERENCES public.project_tasks(id),
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  start_date date,
  end_date date,
  planned_hours numeric(10,2) NOT NULL DEFAULT 0,
  progress_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','done','cancelled')),
  UNIQUE (project_id, code)
);
CREATE INDEX ON public.project_tasks(project_id);
CREATE INDEX ON public.project_tasks(parent_task_id);

CREATE TABLE public.project_budget_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id),
  cost_center_id uuid REFERENCES public.cost_centers(id),
  description text NOT NULL DEFAULT '',
  budget_amount numeric(18,2) NOT NULL DEFAULT 0
);
CREATE INDEX ON public.project_budget_lines(project_id);

CREATE TABLE public.timesheets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.project_tasks(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  work_date date NOT NULL DEFAULT current_date,
  hours numeric(6,2) NOT NULL CHECK (hours > 0),
  description text NOT NULL DEFAULT '',
  is_billable boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.timesheets(project_id);
CREATE INDEX ON public.timesheets(employee_id);

CREATE TABLE public.project_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  expense_date date NOT NULL DEFAULT current_date,
  description text NOT NULL DEFAULT '',
  amount numeric(18,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  account_id uuid REFERENCES public.accounts(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','posted','cancelled')),
  journal_entry_id uuid REFERENCES public.journal_entries(id)
);
CREATE INDEX ON public.project_expenses(project_id);

CREATE TABLE public.project_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  due_date date,
  amount numeric(18,2) NOT NULL DEFAULT 0,
  is_billed boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reached','billed','cancelled'))
);
CREATE INDEX ON public.project_milestones(project_id);

SELECT public.erp_secure_tables(ARRAY[
  'projects','project_tasks','project_budget_lines','timesheets','project_expenses','project_milestones'
]);

CREATE TRIGGER trg_guard_projexp BEFORE UPDATE OR DELETE ON public.project_expenses FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
