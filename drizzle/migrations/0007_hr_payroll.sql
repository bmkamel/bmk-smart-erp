-- Human Resources & Payroll.

CREATE TABLE public.job_grades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  min_salary numeric(18,2) NOT NULL DEFAULT 0,
  max_salary numeric(18,2),
  UNIQUE (company_id, code)
);

CREATE TABLE public.job_positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  department_id uuid REFERENCES public.departments(id),
  grade_id uuid REFERENCES public.job_grades(id),
  code text NOT NULL,
  title_en text NOT NULL,
  title_ar text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  department_id uuid REFERENCES public.departments(id),
  position_id uuid REFERENCES public.job_positions(id),
  user_id uuid REFERENCES auth.users(id),
  employee_code text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  full_name_ar text,
  email text,
  phone text,
  gender text CHECK (gender IN ('male','female','other')),
  date_of_birth date,
  national_id text,
  hire_date date NOT NULL DEFAULT current_date,
  termination_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','on_leave','suspended','terminated')),
  bank_name text,
  iban text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, employee_code)
);
CREATE INDEX ON public.employees(department_id);
CREATE INDEX ON public.employees(position_id);

CREATE TABLE public.employment_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  contract_number text NOT NULL,
  contract_type text NOT NULL DEFAULT 'permanent' CHECK (contract_type IN ('permanent','fixed_term','part_time','probation')),
  start_date date NOT NULL,
  end_date date,
  basic_salary numeric(18,2) NOT NULL DEFAULT 0 CHECK (basic_salary >= 0),
  currency char(3) NOT NULL DEFAULT 'AED' REFERENCES public.currencies(code),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft','active','expired','terminated')),
  UNIQUE (company_id, contract_number),
  CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX ON public.employment_contracts(employee_id);

CREATE TABLE public.payroll_components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  component_type text NOT NULL CHECK (component_type IN ('earning','deduction')),
  is_taxable boolean NOT NULL DEFAULT true,
  calc_method text NOT NULL DEFAULT 'fixed' CHECK (calc_method IN ('fixed','percent_of_basic')),
  default_amount numeric(18,4) NOT NULL DEFAULT 0,
  gl_account_id uuid REFERENCES public.accounts(id),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.payroll_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id),
  run_number text NOT NULL,
  period_start date NOT NULL,
  period_end date NOT NULL,
  pay_date date,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','calculated','approved','posted','paid','cancelled')),
  journal_entry_id uuid REFERENCES public.journal_entries(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, run_number),
  CHECK (period_end >= period_start)
);

CREATE TABLE public.payslips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payroll_run_id uuid NOT NULL REFERENCES public.payroll_runs(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  gross_amount numeric(18,2) NOT NULL DEFAULT 0,
  deduction_amount numeric(18,2) NOT NULL DEFAULT 0,
  net_amount numeric(18,2) NOT NULL DEFAULT 0,
  UNIQUE (payroll_run_id, employee_id)
);
CREATE INDEX ON public.payslips(employee_id);

CREATE TABLE public.payslip_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  payslip_id uuid NOT NULL REFERENCES public.payslips(id) ON DELETE CASCADE,
  component_id uuid REFERENCES public.payroll_components(id),
  line_type text NOT NULL CHECK (line_type IN ('earning','deduction')),
  description text NOT NULL DEFAULT '',
  amount numeric(18,2) NOT NULL DEFAULT 0
);
CREATE INDEX ON public.payslip_lines(payslip_id);

CREATE TABLE public.leave_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  days_per_year numeric(5,1) NOT NULL DEFAULT 0,
  is_paid boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id),
  start_date date NOT NULL,
  end_date date NOT NULL,
  days numeric(5,1) NOT NULL CHECK (days > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','rejected','cancelled')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);
CREATE INDEX ON public.leave_requests(employee_id);

CREATE TABLE public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  work_date date NOT NULL,
  check_in time,
  check_out time,
  hours_worked numeric(5,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'present' CHECK (status IN ('present','absent','leave','holiday','weekend')),
  UNIQUE (employee_id, work_date)
);

SELECT public.erp_secure_tables(ARRAY[
  'job_grades','job_positions','employees','employment_contracts','payroll_components',
  'payroll_runs','payslips','payslip_lines','leave_types','leave_requests','attendance_records'
]);

CREATE TRIGGER trg_guard_payrun BEFORE UPDATE OR DELETE ON public.payroll_runs FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
CREATE TRIGGER trg_guard_leave BEFORE UPDATE OR DELETE ON public.leave_requests FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();
