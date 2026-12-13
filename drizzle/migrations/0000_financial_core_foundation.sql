CREATE TYPE public.app_role AS ENUM ('system_admin','group_admin','company_admin','accountant','viewer');
CREATE TYPE public.account_type AS ENUM ('asset','liability','equity','revenue','expense');
CREATE TYPE public.entry_status AS ENUM ('draft','posted','reversed');

CREATE TABLE public.tenants (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL UNIQUE, name_en text NOT NULL, name_ar text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE, code text NOT NULL, name_en text NOT NULL, name_ar text NOT NULL, UNIQUE (tenant_id, code));
CREATE TABLE public.companies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE, code text NOT NULL, name_en text NOT NULL, name_ar text NOT NULL, base_currency char(3) NOT NULL DEFAULT 'AED', UNIQUE (group_id, code));
CREATE TABLE public.branches (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, code text NOT NULL, name_en text NOT NULL, name_ar text NOT NULL, UNIQUE (company_id, code));
CREATE INDEX ON public.groups(tenant_id); CREATE INDEX ON public.companies(group_id); CREATE INDEX ON public.branches(company_id);

CREATE TABLE public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, role public.app_role NOT NULL, UNIQUE (user_id, role));
CREATE TABLE public.user_company_scopes (user_id uuid NOT NULL, company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, PRIMARY KEY (user_id, company_id));
CREATE INDEX ON public.user_company_scopes(company_id);

CREATE TABLE public.accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, parent_id uuid REFERENCES public.accounts(id), code text NOT NULL, name_en text NOT NULL, name_ar text NOT NULL, type public.account_type NOT NULL, is_postable boolean NOT NULL DEFAULT true, is_active boolean NOT NULL DEFAULT true, UNIQUE (company_id, code));
CREATE INDEX ON public.accounts(parent_id);
CREATE TABLE public.fiscal_periods (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE, name text NOT NULL, start_date date NOT NULL, end_date date NOT NULL, is_closed boolean NOT NULL DEFAULT false, UNIQUE (company_id, start_date), CHECK (end_date >= start_date));
CREATE TABLE public.journal_entries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), company_id uuid NOT NULL REFERENCES public.companies(id), branch_id uuid REFERENCES public.branches(id), entry_no bigint GENERATED ALWAYS AS IDENTITY, entry_date date NOT NULL, memo text NOT NULL DEFAULT '', currency char(3) NOT NULL DEFAULT 'AED', status public.entry_status NOT NULL DEFAULT 'draft', reverses_id uuid REFERENCES public.journal_entries(id), created_by uuid NOT NULL DEFAULT auth.uid(), posted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.journal_entries(company_id, entry_date DESC); CREATE INDEX ON public.journal_entries(branch_id); CREATE INDEX ON public.journal_entries(reverses_id);
CREATE TABLE public.journal_lines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entry_id uuid NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE, account_id uuid NOT NULL REFERENCES public.accounts(id), cost_center text, description text NOT NULL DEFAULT '', debit numeric(18,2) NOT NULL DEFAULT 0, credit numeric(18,2) NOT NULL DEFAULT 0, CHECK (debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0)));
CREATE INDEX ON public.journal_lines(entry_id); CREATE INDEX ON public.journal_lines(account_id);
CREATE TABLE public.audit_log (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, company_id uuid, table_name text NOT NULL, row_id uuid, action text NOT NULL, actor uuid, old_data jsonb, new_data jsonb, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX ON public.audit_log(company_id, at DESC);

GRANT SELECT ON public.tenants, public.groups, public.companies, public.branches, public.user_roles, public.user_company_scopes, public.audit_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts, public.fiscal_periods, public.journal_entries, public.journal_lines TO authenticated;
GRANT ALL ON public.tenants, public.groups, public.companies, public.branches, public.user_roles, public.user_company_scopes, public.accounts, public.fiscal_periods, public.journal_entries, public.journal_lines, public.audit_log TO service_role;

CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;
CREATE FUNCTION public.user_company_ids() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.companies WHERE public.has_role(auth.uid(),'system_admin')
  UNION SELECT company_id FROM public.user_company_scopes WHERE user_id = auth.uid() $$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role), public.user_company_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role), public.user_company_ids() TO authenticated, service_role;

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY; ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY; ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY; ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY; ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY; ALTER TABLE public.user_company_scopes ENABLE ROW LEVEL SECURITY; ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY; ALTER TABLE public.fiscal_periods ENABLE ROW LEVEL SECURITY; ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY; ALTER TABLE public.journal_lines ENABLE ROW LEVEL SECURITY; ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "own roles" ON public.user_roles FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own scopes" ON public.user_company_scopes FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "scoped companies" ON public.companies FOR SELECT TO authenticated USING (id IN (select public.user_company_ids()));
CREATE POLICY "scoped branches" ON public.branches FOR SELECT TO authenticated USING (company_id IN (select public.user_company_ids()));
CREATE POLICY "scoped groups" ON public.groups FOR SELECT TO authenticated USING (id IN (SELECT group_id FROM public.companies WHERE id IN (select public.user_company_ids())));
CREATE POLICY "scoped tenants" ON public.tenants FOR SELECT TO authenticated USING (id IN (SELECT g.tenant_id FROM public.groups g JOIN public.companies c ON c.group_id = g.id WHERE c.id IN (select public.user_company_ids())));
CREATE POLICY "scoped audit" ON public.audit_log FOR SELECT TO authenticated USING (company_id IN (select public.user_company_ids()));
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['accounts','fiscal_periods','journal_entries'] LOOP
  EXECUTE format('CREATE POLICY "scoped read" ON public.%I FOR SELECT TO authenticated USING (company_id IN (select public.user_company_ids()))', t);
  EXECUTE format('CREATE POLICY "scoped insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (company_id IN (select public.user_company_ids()))', t);
  EXECUTE format('CREATE POLICY "scoped update" ON public.%I FOR UPDATE TO authenticated USING (company_id IN (select public.user_company_ids())) WITH CHECK (company_id IN (select public.user_company_ids()))', t);
  EXECUTE format('CREATE POLICY "scoped delete" ON public.%I FOR DELETE TO authenticated USING (company_id IN (select public.user_company_ids()))', t);
END LOOP; END $$;
CREATE POLICY "scoped lines" ON public.journal_lines FOR ALL TO authenticated USING (entry_id IN (SELECT id FROM public.journal_entries WHERE company_id IN (select public.user_company_ids()))) WITH CHECK (entry_id IN (SELECT id FROM public.journal_entries WHERE company_id IN (select public.user_company_ids())));

-- Posting rules: balanced, open period, immutable once posted
CREATE FUNCTION public.guard_journal_entry() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE d numeric; c numeric; n int; BEGIN
  IF TG_OP IN ('UPDATE','DELETE') AND OLD.status <> 'draft' THEN
    IF TG_OP = 'UPDATE' AND OLD.status = 'posted' AND NEW.status = 'reversed' AND NEW.entry_date = OLD.entry_date AND NEW.company_id = OLD.company_id THEN RETURN NEW; END IF;
    RAISE EXCEPTION 'Posted journal entries are immutable; post a reversal instead';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF EXISTS (SELECT 1 FROM fiscal_periods WHERE company_id = NEW.company_id AND is_closed AND NEW.entry_date BETWEEN start_date AND end_date) THEN RAISE EXCEPTION 'Fiscal period is closed'; END IF;
  IF NEW.status = 'posted' THEN
    SELECT coalesce(sum(debit),0), coalesce(sum(credit),0), count(*) INTO d, c, n FROM journal_lines WHERE entry_id = NEW.id;
    IF n < 2 OR d <> c OR d = 0 THEN RAISE EXCEPTION 'Entry must have at least two lines and balanced debits and credits (% vs %)', d, c; END IF;
    IF EXISTS (SELECT 1 FROM journal_lines l JOIN accounts a ON a.id = l.account_id WHERE l.entry_id = NEW.id AND (a.company_id <> NEW.company_id OR NOT a.is_postable OR NOT a.is_active)) THEN RAISE EXCEPTION 'Lines must use active postable accounts of the same company'; END IF;
    NEW.posted_at := now();
  END IF;
  RETURN NEW; END $$;
CREATE TRIGGER trg_guard_entry BEFORE INSERT OR UPDATE OR DELETE ON public.journal_entries FOR EACH ROW EXECUTE FUNCTION public.guard_journal_entry();

CREATE FUNCTION public.guard_journal_line() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE eid uuid := coalesce(NEW.entry_id, OLD.entry_id); BEGIN
  IF EXISTS (SELECT 1 FROM journal_entries WHERE id = eid AND status <> 'draft') THEN RAISE EXCEPTION 'Lines of a posted entry cannot change'; END IF;
  RETURN coalesce(NEW, OLD); END $$;
CREATE TRIGGER trg_guard_line BEFORE INSERT OR UPDATE OR DELETE ON public.journal_lines FOR EACH ROW EXECUTE FUNCTION public.guard_journal_line();

CREATE FUNCTION public.write_audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb := to_jsonb(coalesce(NEW, OLD)); BEGIN
  INSERT INTO audit_log(company_id, table_name, row_id, action, actor, old_data, new_data)
  VALUES (coalesce((r->>'company_id')::uuid, (SELECT company_id FROM journal_entries WHERE id = (r->>'entry_id')::uuid)), TG_TABLE_NAME, (r->>'id')::uuid, TG_OP, auth.uid(),
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);
  RETURN coalesce(NEW, OLD); END $$;
REVOKE EXECUTE ON FUNCTION public.write_audit() FROM public, anon;
CREATE TRIGGER trg_audit_entries AFTER INSERT OR UPDATE OR DELETE ON public.journal_entries FOR EACH ROW EXECUTE FUNCTION public.write_audit();
CREATE TRIGGER trg_audit_lines AFTER INSERT OR UPDATE OR DELETE ON public.journal_lines FOR EACH ROW EXECUTE FUNCTION public.write_audit();
CREATE TRIGGER trg_audit_accounts AFTER INSERT OR UPDATE OR DELETE ON public.accounts FOR EACH ROW EXECUTE FUNCTION public.write_audit();
CREATE TRIGGER trg_audit_periods AFTER INSERT OR UPDATE OR DELETE ON public.fiscal_periods FOR EACH ROW EXECUTE FUNCTION public.write_audit();