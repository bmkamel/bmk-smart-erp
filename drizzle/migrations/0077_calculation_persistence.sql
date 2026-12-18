-- 0077 — Durable calculation persistence (code only until credits return and the
-- owner-approved Lovable managed path applies 0070-0077, then live verification).
-- One governed store for every calculation/proposal suite: income tax, billing,
-- payroll, consolidation, parallel ledgers, financial engines, end-of-service
-- and inventory costing. Saving a run never posts a journal; posting remains
-- governed by the per-company posting policy. Direct table access is closed:
-- authenticated users reach rows only through the SECURITY DEFINER RPCs below,
-- which enforce tenant/company/branch scope, the suite module gate, optimistic
-- versioning, idempotency and maker/checker separation.

CREATE TABLE IF NOT EXISTS bmk.calculation_runs (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  suite text NOT NULL CHECK (suite IN (
    'income-tax','billing','payroll','consolidation','parallel-ledgers',
    'financial-engines','end-of-service','inventory-costing')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  period_label text NOT NULL DEFAULT '' CHECK (char_length(period_label) <= 80),
  currency text NOT NULL DEFAULT '' CHECK (currency = '' OR currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','reviewed','approved','archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  idempotency_key text NOT NULL
    CHECK (char_length(idempotency_key) BETWEEN 8 AND 160),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object'),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid NOT NULL,
  reviewed_by uuid,
  approved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  approved_at timestamptz,
  archived_at timestamptz,
  PRIMARY KEY (tenant_id, company_id, id),
  UNIQUE (tenant_id, company_id, idempotency_key),
  CHECK (reviewed_by IS NULL OR reviewed_by <> created_by),
  CHECK (approved_by IS NULL OR (approved_by <> created_by AND approved_by <> reviewed_by)),
  CHECK (octet_length(payload::text) <= 262144),
  CHECK (octet_length(result::text) <= 262144)
);

CREATE INDEX IF NOT EXISTS calculation_runs_scope_idx
  ON bmk.calculation_runs (tenant_id, company_id, branch_id, suite, updated_at DESC);
CREATE INDEX IF NOT EXISTS calculation_runs_status_idx
  ON bmk.calculation_runs (tenant_id, company_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS bmk.calculation_run_events (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created','updated','reviewed','approved','archived')),
  actor_id uuid NOT NULL,
  from_status text,
  to_status text NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, company_id, id),
  FOREIGN KEY (tenant_id, company_id, run_id)
    REFERENCES bmk.calculation_runs (tenant_id, company_id, id)
);

CREATE INDEX IF NOT EXISTS calculation_run_events_run_idx
  ON bmk.calculation_run_events (tenant_id, company_id, run_id, occurred_at);

ALTER TABLE bmk.calculation_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE bmk.calculation_run_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bmk.calculation_runs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE bmk.calculation_run_events FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION bmk.calculation_suite_module(p_suite text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $fn$
  SELECT CASE p_suite
    WHEN 'income-tax' THEN 'tax'
    WHEN 'billing' THEN 'gl'
    WHEN 'payroll' THEN 'hr_payroll'
    WHEN 'consolidation' THEN 'gl'
    WHEN 'parallel-ledgers' THEN 'gl'
    WHEN 'financial-engines' THEN 'gl'
    WHEN 'end-of-service' THEN 'gl'
    WHEN 'inventory-costing' THEN 'inventory'
  END
$fn$;
REVOKE ALL ON FUNCTION bmk.calculation_suite_module(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_calculation_runs_workspace(
  t uuid, c uuid, b uuid, p_suite text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_module text := bmk.calculation_suite_module(p_suite);
  v_read uuid;
  v_make uuid;
  v_check uuid;
BEGIN
  IF v_module IS NULL THEN
    RAISE EXCEPTION 'Unknown calculation suite' USING errcode = '22023';
  END IF;
  PERFORM bmk.require_module(t, c, v_module);
  v_read := bmk.journal_actor(t, c, b, 'ledger.read');
  v_make := bmk.journal_actor(t, c, b, 'journal.make');
  v_check := bmk.journal_actor(t, c, b, 'journal.check');
  IF coalesce(v_read, v_make, v_check) IS NULL THEN
    RAISE EXCEPTION 'Access denied' USING errcode = '42501';
  END IF;
  RETURN jsonb_build_object(
    'suite', p_suite,
    'can_save', v_make IS NOT NULL,
    'can_review', v_check IS NOT NULL,
    'runs', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id, 'branch_id', r.branch_id, 'suite', r.suite,
        'title', r.title, 'period_label', r.period_label,
        'currency', r.currency, 'status', r.status, 'version', r.version,
        'payload_hash', r.payload_hash, 'created_by', r.created_by,
        'reviewed_by', r.reviewed_by, 'approved_by', r.approved_by,
        'created_at', r.created_at, 'updated_at', r.updated_at)
        ORDER BY r.updated_at DESC)
      FROM (
        SELECT * FROM bmk.calculation_runs
        WHERE tenant_id = t AND company_id = c AND suite = p_suite
          AND (branch_id IS NULL OR branch_id = b)
        ORDER BY updated_at DESC LIMIT 100
      ) r), '[]'::jsonb));
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_get_calculation_run(
  t uuid, c uuid, b uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE r bmk.calculation_runs%ROWTYPE;
BEGIN
  SELECT * INTO r FROM bmk.calculation_runs
  WHERE tenant_id = t AND company_id = c AND id = p_id
    AND (branch_id IS NULL OR branch_id = b);
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'Calculation run not found in this scope' USING errcode = '42501';
  END IF;
  PERFORM bmk.require_module(t, c, bmk.calculation_suite_module(r.suite));
  IF coalesce(
       bmk.journal_actor(t, c, b, 'ledger.read'),
       bmk.journal_actor(t, c, b, 'journal.make'),
       bmk.journal_actor(t, c, b, 'journal.check')) IS NULL THEN
    RAISE EXCEPTION 'Access denied' USING errcode = '42501';
  END IF;
  RETURN to_jsonb(r) || jsonb_build_object('events', coalesce((
    SELECT jsonb_agg(to_jsonb(e) ORDER BY e.occurred_at)
    FROM bmk.calculation_run_events e
    WHERE e.tenant_id = t AND e.company_id = c AND e.run_id = r.id), '[]'::jsonb));
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_save_calculation_run(
  t uuid, c uuid, b uuid, p_id uuid, p_suite text, p_title text,
  p_period_label text, p_currency text, p_payload jsonb, p_result jsonb,
  p_payload_hash text, p_idempotency_key text, p_expected_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_module text := bmk.calculation_suite_module(p_suite);
  v_actor uuid;
  r bmk.calculation_runs%ROWTYPE;
  v_action text;
BEGIN
  IF v_module IS NULL THEN
    RAISE EXCEPTION 'Unknown calculation suite' USING errcode = '22023';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object'
     OR p_result IS NULL OR jsonb_typeof(p_result) <> 'object'
     OR octet_length(p_payload::text) > 262144
     OR octet_length(p_result::text) > 262144 THEN
    RAISE EXCEPTION 'Calculation payload and result must be bounded objects'
      USING errcode = '22023';
  END IF;
  IF p_payload_hash !~ '^[0-9a-f]{64}$'
     OR char_length(coalesce(p_idempotency_key, '')) NOT BETWEEN 8 AND 160
     OR char_length(btrim(coalesce(p_title, ''))) NOT BETWEEN 1 AND 160 THEN
    RAISE EXCEPTION 'Invalid calculation run identity' USING errcode = '22023';
  END IF;
  PERFORM bmk.require_module(t, c, v_module);
  v_actor := bmk.journal_actor(t, c, b, 'journal.make');
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Access denied' USING errcode = '42501';
  END IF;

  -- Idempotent replay: the same key with the same hash returns the same run;
  -- the same key with different content is a conflict, never an overwrite.
  SELECT * INTO r FROM bmk.calculation_runs
  WHERE tenant_id = t AND company_id = c AND idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF r.id IS NOT NULL THEN
    IF r.payload_hash <> p_payload_hash OR r.suite <> p_suite
       OR (r.branch_id IS NOT NULL AND r.branch_id <> b) THEN
      RAISE EXCEPTION 'Idempotency key already used for different content'
        USING errcode = '23505';
    END IF;
    RETURN to_jsonb(r) || jsonb_build_object('idempotent_replay', true);
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO bmk.calculation_runs (
      tenant_id, company_id, branch_id, suite, title, period_label, currency,
      idempotency_key, payload, result, payload_hash, created_by)
    VALUES (
      t, c, b, p_suite, btrim(p_title), coalesce(p_period_label, ''),
      upper(coalesce(p_currency, '')), p_idempotency_key, p_payload, p_result,
      p_payload_hash, v_actor)
    RETURNING * INTO r;
    v_action := 'created';
  ELSE
    SELECT * INTO r FROM bmk.calculation_runs
    WHERE tenant_id = t AND company_id = c AND id = p_id AND suite = p_suite
      AND (branch_id IS NULL OR branch_id = b)
    FOR UPDATE;
    IF r.id IS NULL THEN
      RAISE EXCEPTION 'Calculation run not found in this scope' USING errcode = '42501';
    END IF;
    IF r.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft calculation runs can be edited' USING errcode = '22023';
    END IF;
    IF p_expected_version IS NULL OR p_expected_version <> r.version THEN
      RAISE EXCEPTION 'Calculation run changed; reload before saving'
        USING errcode = '40001';
    END IF;
    UPDATE bmk.calculation_runs SET
      title = btrim(p_title), period_label = coalesce(p_period_label, ''),
      currency = upper(coalesce(p_currency, '')), payload = p_payload,
      result = p_result, payload_hash = p_payload_hash,
      idempotency_key = p_idempotency_key, version = version + 1,
      updated_at = now()
    WHERE tenant_id = t AND company_id = c AND id = r.id
    RETURNING * INTO r;
    v_action := 'updated';
  END IF;

  INSERT INTO bmk.calculation_run_events (
    tenant_id, company_id, branch_id, run_id, action, actor_id,
    from_status, to_status, version, payload_hash)
  VALUES (t, c, r.branch_id, r.id, v_action, v_actor,
          CASE WHEN v_action = 'created' THEN NULL ELSE 'draft' END,
          r.status, r.version, r.payload_hash);
  INSERT INTO bmk.audit_events (
    tenant_id, id, company_id, branch_id, actor_id, action, entity_type,
    entity_id, request_id, occurred_at)
  VALUES (t, gen_random_uuid(), c, r.branch_id, v_actor,
          'calculation_run.' || v_action, 'calculation_run', r.id,
          gen_random_uuid(), now());
  RETURN to_jsonb(r) || jsonb_build_object('idempotent_replay', false);
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_transition_calculation_run(
  t uuid, c uuid, b uuid, p_id uuid, p_action text, p_expected_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  r bmk.calculation_runs%ROWTYPE;
  v_actor uuid;
  v_from text;
  v_to text;
BEGIN
  IF p_action NOT IN ('review','approve','archive') THEN
    RAISE EXCEPTION 'Unknown calculation run action' USING errcode = '22023';
  END IF;
  SELECT * INTO r FROM bmk.calculation_runs
  WHERE tenant_id = t AND company_id = c AND id = p_id
    AND (branch_id IS NULL OR branch_id = b)
  FOR UPDATE;
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'Calculation run not found in this scope' USING errcode = '42501';
  END IF;
  PERFORM bmk.require_module(t, c, bmk.calculation_suite_module(r.suite));
  v_actor := bmk.journal_actor(t, c, b, 'journal.check');
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Access denied' USING errcode = '42501';
  END IF;
  IF p_expected_version IS NULL OR p_expected_version <> r.version THEN
    RAISE EXCEPTION 'Calculation run changed; reload before acting'
      USING errcode = '40001';
  END IF;
  v_from := r.status;
  IF p_action = 'review' THEN
    IF r.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft runs can be reviewed' USING errcode = '22023';
    END IF;
    IF v_actor = r.created_by THEN
      RAISE EXCEPTION 'Maker cannot review the same calculation run'
        USING errcode = '42501';
    END IF;
    v_to := 'reviewed';
    UPDATE bmk.calculation_runs SET status = v_to, reviewed_by = v_actor,
      reviewed_at = now(), version = version + 1, updated_at = now()
    WHERE tenant_id = t AND company_id = c AND id = r.id RETURNING * INTO r;
  ELSIF p_action = 'approve' THEN
    IF r.status <> 'reviewed' THEN
      RAISE EXCEPTION 'Only reviewed runs can be approved' USING errcode = '22023';
    END IF;
    IF v_actor = r.created_by OR v_actor = r.reviewed_by THEN
      RAISE EXCEPTION 'Approver must differ from maker and reviewer'
        USING errcode = '42501';
    END IF;
    v_to := 'approved';
    UPDATE bmk.calculation_runs SET status = v_to, approved_by = v_actor,
      approved_at = now(), version = version + 1, updated_at = now()
    WHERE tenant_id = t AND company_id = c AND id = r.id RETURNING * INTO r;
  ELSE
    IF r.status = 'archived' THEN
      RAISE EXCEPTION 'Calculation run is already archived' USING errcode = '22023';
    END IF;
    v_to := 'archived';
    UPDATE bmk.calculation_runs SET status = v_to, archived_at = now(),
      version = version + 1, updated_at = now()
    WHERE tenant_id = t AND company_id = c AND id = r.id RETURNING * INTO r;
  END IF;
  INSERT INTO bmk.calculation_run_events (
    tenant_id, company_id, branch_id, run_id, action, actor_id,
    from_status, to_status, version, payload_hash)
  VALUES (t, c, r.branch_id, r.id,
          CASE p_action WHEN 'review' THEN 'reviewed'
                        WHEN 'approve' THEN 'approved' ELSE 'archived' END,
          v_actor, v_from, v_to, r.version, r.payload_hash);
  INSERT INTO bmk.audit_events (
    tenant_id, id, company_id, branch_id, actor_id, action, entity_type,
    entity_id, request_id, occurred_at)
  VALUES (t, gen_random_uuid(), c, r.branch_id, v_actor,
          'calculation_run.' || v_to, 'calculation_run', r.id,
          gen_random_uuid(), now());
  RETURN to_jsonb(r);
END $fn$;

REVOKE ALL ON FUNCTION public.bmk_calculation_runs_workspace(uuid,uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_calculation_runs_workspace(uuid,uuid,uuid,text) TO authenticated;
REVOKE ALL ON FUNCTION public.bmk_get_calculation_run(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_get_calculation_run(uuid,uuid,uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.bmk_save_calculation_run(uuid,uuid,uuid,uuid,text,text,text,text,jsonb,jsonb,text,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_calculation_run(uuid,uuid,uuid,uuid,text,text,text,text,jsonb,jsonb,text,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.bmk_transition_calculation_run(uuid,uuid,uuid,uuid,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_transition_calculation_run(uuid,uuid,uuid,uuid,text,integer) TO authenticated;
