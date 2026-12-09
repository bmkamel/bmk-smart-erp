-- Workflow & approvals, notifications, attachments, and record-linkage traceability.

CREATE TABLE public.workflow_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  document_type text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, code)
);

CREATE TABLE public.workflow_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  workflow_id uuid NOT NULL REFERENCES public.workflow_definitions(id) ON DELETE CASCADE,
  step_no integer NOT NULL,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  approver_role public.app_role,
  approver_user_id uuid REFERENCES auth.users(id),
  UNIQUE (workflow_id, step_no)
);
CREATE INDEX ON public.workflow_steps(workflow_id);

CREATE TABLE public.approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  workflow_id uuid REFERENCES public.workflow_definitions(id),
  document_type text NOT NULL,
  document_id uuid NOT NULL,
  current_step_no integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  requested_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.approval_requests(document_type, document_id);

CREATE TABLE public.approval_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES public.approval_requests(id) ON DELETE CASCADE,
  step_no integer NOT NULL,
  action text NOT NULL CHECK (action IN ('approve','reject','delegate')),
  actor uuid,
  comment text,
  acted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.approval_actions(request_id);

CREATE TABLE public.document_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  document_id uuid NOT NULL,
  file_name text NOT NULL,
  file_url text NOT NULL,
  mime_type text,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.document_attachments(document_type, document_id);

-- Record linkage / traceability: typed links between source and target documents.
CREATE TABLE public.document_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  source_type text NOT NULL,
  source_id uuid NOT NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  link_type text NOT NULL DEFAULT 'derived_from',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.document_links(source_type, source_id);
CREATE INDEX ON public.document_links(target_type, target_id);

SELECT public.erp_secure_tables(ARRAY[
  'workflow_definitions','workflow_steps','approval_requests','approval_actions',
  'document_attachments','document_links'
]);
CREATE TRIGGER trg_guard_approval BEFORE UPDATE OR DELETE ON public.approval_requests FOR EACH ROW EXECUTE FUNCTION public.guard_doc_status();

-- Notifications are user-scoped (not company-scoped): each user sees only their own.
CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.notifications(user_id, is_read);
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own notifications read" ON public.notifications FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own notifications update" ON public.notifications FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
