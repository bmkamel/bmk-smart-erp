-- Configurable workflow / approvals engine (foundation gap P0). A company defines an ordered
-- approval route per module+doc_type; documents start an instance that advances step-by-step,
-- each step requiring a given role; full transition audit. Generic — any module can attach.

INSERT INTO bmk.permissions(code) VALUES ('workflow.manage'),('workflow.act') ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code,permission_code) VALUES
  ('company_admin','workflow.manage'),('company_admin','workflow.act'),
  ('system_admin','workflow.manage'),('system_admin','workflow.act'),
  ('group_admin','workflow.manage') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS bmk.workflow_definitions (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module text NOT NULL, doc_type text NOT NULL, name text NOT NULL, active boolean NOT NULL DEFAULT true,
  UNIQUE (company_id, module, doc_type));
CREATE TABLE IF NOT EXISTS bmk.workflow_steps (
  workflow_id uuid NOT NULL, step_no int NOT NULL, name text NOT NULL, approver_role text NOT NULL,
  PRIMARY KEY (workflow_id, step_no));
CREATE TABLE IF NOT EXISTS bmk.workflow_instances (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL, id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id uuid NOT NULL, entity_type text NOT NULL, entity_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'IN_REVIEW' CHECK (status IN ('IN_REVIEW','APPROVED','REJECTED')),
  current_step int NOT NULL DEFAULT 1, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, entity_type, entity_id));
CREATE TABLE IF NOT EXISTS bmk.workflow_actions (
  instance_id uuid NOT NULL, seq int NOT NULL, step_no int, action text NOT NULL, actor uuid, note text,
  acted_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (instance_id, seq));
ALTER TABLE bmk.workflow_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.workflow_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.workflow_instances ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.workflow_actions ENABLE ROW LEVEL SECURITY;

-- does the acting auth user hold role r for (t,c)?
CREATE OR REPLACE FUNCTION bmk.has_role(p_uid uuid, t uuid, c uuid, r text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT EXISTS (SELECT 1 FROM bmk.role_assignments ra JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
    WHERE ui.auth_user_id=p_uid AND ra.tenant_id=t AND ra.role_code=r AND (ra.company_id=c OR ra.company_id IS NULL))
$fn$;
GRANT EXECUTE ON FUNCTION bmk.has_role(uuid,uuid,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_save_workflow(t uuid, c uuid, p_id uuid, p_module text, p_doc_type text, p_name text, p_steps jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'workflow.manage'); v_id uuid; s jsonb;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.workflow_definitions(tenant_id,company_id,id,module,doc_type,name)
      VALUES (t,c,gen_random_uuid(),p_module,p_doc_type,p_name) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.workflow_definitions SET module=p_module,doc_type=p_doc_type,name=p_name
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Not found' USING errcode='42501'; END IF;
    DELETE FROM bmk.workflow_steps WHERE workflow_id=v_id;
  END IF;
  FOR s IN SELECT * FROM jsonb_array_elements(coalesce(p_steps,'[]'::jsonb)) LOOP
    INSERT INTO bmk.workflow_steps(workflow_id,step_no,name,approver_role)
      VALUES (v_id,(s->>'step_no')::int,s->>'name',s->>'approver_role');
  END LOOP;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_workflow(uuid,uuid,uuid,text,text,text,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_workflow(uuid,uuid,uuid,text,text,text,jsonb) TO authenticated;

-- start a workflow for a document; if the definition has no steps the instance is auto-approved
CREATE OR REPLACE FUNCTION public.bmk_workflow_start(t uuid, c uuid, p_module text, p_doc_type text, p_entity_type text, p_entity_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'workflow.act'); v_wf uuid; v_steps int; v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT id INTO v_wf FROM bmk.workflow_definitions WHERE tenant_id=t AND company_id=c AND module=p_module AND doc_type=p_doc_type AND active;
  IF v_wf IS NULL THEN RAISE EXCEPTION 'No workflow defined' USING errcode='22023'; END IF;
  SELECT count(*) INTO v_steps FROM bmk.workflow_steps WHERE workflow_id=v_wf;
  INSERT INTO bmk.workflow_instances(tenant_id,company_id,id,workflow_id,entity_type,entity_id,status,current_step,created_by)
    VALUES (t,c,gen_random_uuid(),v_wf,p_entity_type,p_entity_id, CASE WHEN v_steps=0 THEN 'APPROVED' ELSE 'IN_REVIEW' END, 1, v_actor)
    RETURNING id INTO v_id;
  INSERT INTO bmk.workflow_actions(instance_id,seq,step_no,action,actor) VALUES (v_id,1,0,'SUBMIT',v_actor);
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_workflow_start(uuid,uuid,text,text,text,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_workflow_start(uuid,uuid,text,text,text,uuid) TO authenticated;

-- act on the current step: APPROVE advances (last step -> APPROVED); REJECT -> REJECTED
CREATE OR REPLACE FUNCTION public.bmk_workflow_act(t uuid, c uuid, p_instance_id uuid, p_action text, p_note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_actor uuid; inst bmk.workflow_instances%rowtype; v_role text; v_max int; v_seq int;
BEGIN
  v_actor := bmk.journal_actor(t,c,NULL,'workflow.act');
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_action NOT IN ('APPROVE','REJECT') THEN RAISE EXCEPTION 'Invalid action' USING errcode='22023'; END IF;
  SELECT * INTO inst FROM bmk.workflow_instances WHERE id=p_instance_id AND tenant_id=t AND company_id=c FOR UPDATE;
  IF inst.id IS NULL THEN RAISE EXCEPTION 'Instance not found' USING errcode='42501'; END IF;
  IF inst.status <> 'IN_REVIEW' THEN RAISE EXCEPTION 'Instance is not in review' USING errcode='22023'; END IF;
  SELECT approver_role INTO v_role FROM bmk.workflow_steps WHERE workflow_id=inst.workflow_id AND step_no=inst.current_step;
  IF NOT bmk.has_role(v_uid,t,c,v_role) THEN RAISE EXCEPTION 'You do not hold the approver role % for this step', v_role USING errcode='42501'; END IF;
  SELECT max(step_no) INTO v_max FROM bmk.workflow_steps WHERE workflow_id=inst.workflow_id;
  SELECT coalesce(max(seq),0)+1 INTO v_seq FROM bmk.workflow_actions WHERE instance_id=inst.id;
  INSERT INTO bmk.workflow_actions(instance_id,seq,step_no,action,actor,note) VALUES (inst.id,v_seq,inst.current_step,p_action,v_actor,p_note);
  IF p_action='REJECT' THEN
    UPDATE bmk.workflow_instances SET status='REJECTED' WHERE id=inst.id; RETURN 'REJECTED';
  ELSIF inst.current_step >= v_max THEN
    UPDATE bmk.workflow_instances SET status='APPROVED' WHERE id=inst.id; RETURN 'APPROVED';
  ELSE
    UPDATE bmk.workflow_instances SET current_step=inst.current_step+1 WHERE id=inst.id; RETURN 'IN_REVIEW';
  END IF;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_workflow_act(uuid,uuid,uuid,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_workflow_act(uuid,uuid,uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_workflow_status(t uuid, c uuid, p_instance_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF v_read IS NULL AND bmk.journal_actor(t,c,NULL,'workflow.act') IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  RETURN (SELECT jsonb_build_object('id',i.id,'status',i.status,'current_step',i.current_step,
      'actions', coalesce((SELECT jsonb_agg(jsonb_build_object('seq',a.seq,'step',a.step_no,'action',a.action,'note',a.note) ORDER BY a.seq) FROM bmk.workflow_actions a WHERE a.instance_id=i.id),'[]'::jsonb))
    FROM bmk.workflow_instances i WHERE i.id=p_instance_id AND i.tenant_id=t AND i.company_id=c);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_workflow_status(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_workflow_status(uuid,uuid,uuid) TO authenticated;
