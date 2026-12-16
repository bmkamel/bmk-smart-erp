-- 0064 — Tenant-scoped, resumable Enterprise Setup planning drafts.
-- Additive migration: drafts are proposals only and never approve plans,
-- provision companies, activate modules, or change entitlements. Live application
-- remains subject to the owner-approved Lovable Cloud migration workflow.

CREATE TABLE IF NOT EXISTS bmk.setup_drafts (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  payload jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, owner_id)
    REFERENCES bmk.tenant_memberships (tenant_id, user_id) ON DELETE CASCADE,
  CHECK (jsonb_typeof(payload) = 'object'),
  CHECK (octet_length(payload::text) <= 65536)
);

CREATE INDEX IF NOT EXISTS bmk_setup_drafts_owner_expiry
  ON bmk.setup_drafts (tenant_id, owner_id, updated_at DESC, expires_at);

ALTER TABLE bmk.setup_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE bmk.setup_drafts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION bmk.setup_draft_actor(t uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_user uuid;
BEGIN
  IF v_uid IS NULL OR t IS NULL THEN
    RAISE EXCEPTION 'Setup draft access denied' USING ERRCODE = '42501';
  END IF;

  SELECT identity.user_id INTO v_user
  FROM bmk.user_identities AS identity
  JOIN bmk.tenant_memberships AS membership
    ON membership.user_id = identity.user_id
   AND membership.tenant_id = t
   AND membership.active
  WHERE identity.auth_user_id = v_uid;

  IF v_user IS NULL OR NOT bmk.is_group_admin(v_uid, t) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(
      coalesce(public.bmk_session() -> 'scopes', '[]'::jsonb)
    ) AS permitted(scope)
    WHERE permitted.scope ->> 'tenant_id' = t::text
      AND permitted.scope ->> 'group_id' IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Setup draft access denied' USING ERRCODE = '42501';
  END IF;

  RETURN v_user;
END
$function$;
REVOKE ALL ON FUNCTION bmk.setup_draft_actor(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION bmk.validate_setup_draft(t uuid, p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_structure text;
  v_entity_count integer;
  v_root_count integer;
  v_reachable_count integer;
  v_invalid_parent boolean;
BEGIN
  IF t IS NULL
    OR p_payload IS NULL
    OR pg_catalog.jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
    OR octet_length(p_payload::text) > 65536
    OR (p_payload - ARRAY[
      'profile', 'structure', 'industry', 'size', 'entities',
      'accounting', 'migration', 'modules'
    ]) <> '{}'::jsonb
    OR NOT (p_payload ?& ARRAY[
      'profile', 'structure', 'industry', 'size', 'entities',
      'accounting', 'migration', 'modules'
    ]) THEN
    RAISE EXCEPTION 'Invalid setup draft payload' USING ERRCODE = '22023';
  END IF;

  IF pg_catalog.jsonb_typeof(p_payload -> 'profile') IS DISTINCT FROM 'string'
    OR p_payload ->> 'profile' NOT IN ('express', 'professional', 'enterprise')
    OR pg_catalog.jsonb_typeof(p_payload -> 'structure') IS DISTINCT FROM 'string'
    OR p_payload ->> 'structure' NOT IN ('company', 'branches', 'group')
    OR pg_catalog.jsonb_typeof(p_payload -> 'industry') IS DISTINCT FROM 'string'
    OR p_payload ->> 'industry' NOT IN ('services', 'trade', 'manufacturing', 'other')
    OR pg_catalog.jsonb_typeof(p_payload -> 'size') IS DISTINCT FROM 'string'
    OR p_payload ->> 'size' NOT IN ('small', 'medium', 'large')
    OR pg_catalog.jsonb_typeof(p_payload -> 'accounting') IS DISTINCT FROM 'string'
    OR p_payload ->> 'accounting' NOT IN ('existing', 'new', 'deferred')
    OR pg_catalog.jsonb_typeof(p_payload -> 'migration') IS DISTINCT FROM 'string'
    OR p_payload ->> 'migration' NOT IN ('none', 'opening', 'history')
    OR pg_catalog.jsonb_typeof(p_payload -> 'entities') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_typeof(p_payload -> 'modules') IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(p_payload -> 'entities') NOT BETWEEN 1 AND 100
    OR pg_catalog.jsonb_array_length(p_payload -> 'modules') NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid setup draft fields' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_payload -> 'modules') AS item(value)
    WHERE pg_catalog.jsonb_typeof(item.value) IS DISTINCT FROM 'string'
  ) OR (
    SELECT count(*) <> count(DISTINCT pg_catalog.lower(item.value #>> '{}'))
    FROM pg_catalog.jsonb_array_elements(p_payload -> 'modules') AS item(value)
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements_text(p_payload -> 'modules') AS requested(code)
    WHERE NOT EXISTS (
      SELECT 1 FROM bmk.modules AS module
      WHERE module.code = requested.code AND module.active
    )
  ) THEN
    RAISE EXCEPTION 'Invalid setup module selection' USING ERRCODE = '22023';
  END IF;

  IF p_payload ->> 'accounting' = 'deferred'
    AND ((p_payload -> 'modules') ? 'gl' OR p_payload ->> 'migration' <> 'none') THEN
    RAISE EXCEPTION 'Deferred accounting conflicts with GL or migration' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_payload -> 'entities') AS item(value)
    WHERE pg_catalog.jsonb_typeof(item.value) IS DISTINCT FROM 'object'
      OR (item.value - ARRAY[
        'code', 'name', 'parentCode', 'country', 'currency',
        'accountingFramework', 'frameworkDetails'
      ]) <> '{}'::jsonb
      OR NOT (item.value ?& ARRAY[
        'code', 'name', 'parentCode', 'country', 'currency',
        'accountingFramework', 'frameworkDetails'
      ])
      OR pg_catalog.jsonb_typeof(item.value -> 'code') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(item.value -> 'name') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(item.value -> 'parentCode') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(item.value -> 'country') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(item.value -> 'currency') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(item.value -> 'accountingFramework') IS DISTINCT FROM 'string'
      OR pg_catalog.jsonb_typeof(item.value -> 'frameworkDetails') IS DISTINCT FROM 'string'
      OR pg_catalog.length(pg_catalog.btrim(item.value ->> 'code')) NOT BETWEEN 1 AND 40
      OR pg_catalog.length(pg_catalog.btrim(item.value ->> 'name')) NOT BETWEEN 1 AND 250
      OR pg_catalog.length(item.value ->> 'frameworkDetails') > 1000
      OR item.value ->> 'accountingFramework' NOT IN ('ifrs', 'us_gaap', 'local_gaap', 'other')
      OR (item.value ->> 'accountingFramework' = 'other'
          AND pg_catalog.length(pg_catalog.btrim(item.value ->> 'frameworkDetails')) = 0)
      OR NOT EXISTS (
        SELECT 1 FROM bmk.countries AS country
        WHERE country.code = item.value ->> 'country' AND country.active
      )
      OR NOT EXISTS (
        SELECT 1 FROM bmk.currencies AS currency
        WHERE currency.code = item.value ->> 'currency' AND currency.active
      )
  ) THEN
    RAISE EXCEPTION 'Invalid legal entity setup fields' USING ERRCODE = '22023';
  END IF;

  SELECT
    count(*),
    count(DISTINCT pg_catalog.lower(pg_catalog.btrim(entity.value ->> 'code'))),
    count(DISTINCT pg_catalog.lower(pg_catalog.btrim(entity.value ->> 'name')))
  INTO v_entity_count, v_root_count, v_reachable_count
  FROM pg_catalog.jsonb_array_elements(p_payload -> 'entities') AS entity(value);

  IF v_entity_count <> v_root_count OR v_entity_count <> v_reachable_count THEN
    RAISE EXCEPTION 'Duplicate legal entity code or name' USING ERRCODE = '22023';
  END IF;

  v_structure := p_payload ->> 'structure';
  IF v_structure = 'group' THEN
    WITH RECURSIVE entities AS (
      SELECT
        pg_catalog.lower(pg_catalog.btrim(item.value ->> 'code')) AS code,
        nullif(pg_catalog.lower(pg_catalog.btrim(item.value ->> 'parentCode')), '') AS parent_code
      FROM pg_catalog.jsonb_array_elements(p_payload -> 'entities') AS item(value)
    ), walk(code, path) AS (
      SELECT entity.code, ARRAY[entity.code]
      FROM entities AS entity
      WHERE entity.parent_code IS NULL
      UNION ALL
      SELECT child.code, parent.path || child.code
      FROM walk AS parent
      JOIN entities AS child ON child.parent_code = parent.code
      WHERE NOT child.code = ANY(parent.path)
    )
    SELECT
      (SELECT count(*) FROM entities WHERE parent_code IS NULL),
      (SELECT count(DISTINCT code) FROM walk),
      EXISTS (
        SELECT 1 FROM entities AS entity
        WHERE entity.parent_code IS NOT NULL
          AND (entity.parent_code = entity.code OR NOT EXISTS (
            SELECT 1 FROM entities AS parent WHERE parent.code = entity.parent_code
          ))
      )
    INTO v_root_count, v_reachable_count, v_invalid_parent;

    IF v_root_count <> 1 OR v_reachable_count <> v_entity_count OR v_invalid_parent THEN
      RAISE EXCEPTION 'Invalid legal entity hierarchy' USING ERRCODE = '22023';
    END IF;
  ELSIF v_entity_count <> 1 OR EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_payload -> 'entities') AS entity(value)
        WHERE nullif(pg_catalog.btrim(entity.value ->> 'parentCode'), '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Flat setup must contain one unparented entity' USING ERRCODE = '22023';
  END IF;
END
$function$;
REVOKE ALL ON FUNCTION bmk.validate_setup_draft(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_setup_draft_save(
  t uuid,
  p_id uuid,
  p_expected_version integer,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user uuid;
  v_now timestamptz := clock_timestamp();
  v_row bmk.setup_drafts%ROWTYPE;
BEGIN
  v_user := bmk.setup_draft_actor(t);
  PERFORM bmk.validate_setup_draft(t, p_payload);

  IF p_id IS NULL THEN
    IF p_expected_version IS NOT NULL THEN
      RAISE EXCEPTION 'New setup draft must not have a version' USING ERRCODE = '22023';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('bmk.setup_draft:' || t::text || ':' || v_user::text, 0)
    );
    IF (
      SELECT count(*) FROM bmk.setup_drafts AS draft
      WHERE draft.tenant_id = t AND draft.owner_id = v_user AND draft.expires_at > v_now
    ) >= 10 THEN
      RAISE EXCEPTION 'Setup draft limit reached' USING ERRCODE = '54000';
    END IF;

    INSERT INTO bmk.setup_drafts (tenant_id, owner_id, payload, version, created_at, updated_at, expires_at)
    VALUES (t, v_user, p_payload, 1, v_now, v_now, v_now + interval '30 days')
    RETURNING * INTO v_row;
  ELSE
    IF p_expected_version IS NULL OR p_expected_version < 1 THEN
      RAISE EXCEPTION 'Expected setup draft version is required' USING ERRCODE = '22023';
    END IF;

    UPDATE bmk.setup_drafts AS draft
    SET payload = p_payload,
        version = draft.version + 1,
        updated_at = v_now,
        expires_at = v_now + interval '30 days'
    WHERE draft.tenant_id = t
      AND draft.id = p_id
      AND draft.owner_id = v_user
      AND draft.version = p_expected_version
      AND draft.expires_at > v_now
    RETURNING draft.* INTO v_row;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Setup draft changed or unavailable' USING ERRCODE = '40001';
    END IF;
  END IF;

  INSERT INTO bmk.audit_events (
    tenant_id, id, actor_id, action, entity_type, entity_id, request_id, occurred_at
  ) VALUES (
    t, gen_random_uuid(), v_user, 'setup.draft.save', 'setup_draft', v_row.id, gen_random_uuid(), v_now
  );

  RETURN jsonb_build_object(
    'id', v_row.id,
    'version', v_row.version,
    'payload', v_row.payload,
    'updated_at', v_row.updated_at,
    'expires_at', v_row.expires_at
  );
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_setup_draft_save(uuid, uuid, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_setup_draft_save(uuid, uuid, integer, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_setup_draft_get(t uuid, p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user uuid;
  v_result jsonb;
BEGIN
  v_user := bmk.setup_draft_actor(t);
  SELECT jsonb_build_object(
    'id', draft.id,
    'version', draft.version,
    'payload', draft.payload,
    'updated_at', draft.updated_at,
    'expires_at', draft.expires_at
  ) INTO v_result
  FROM bmk.setup_drafts AS draft
  WHERE draft.tenant_id = t
    AND draft.id = p_id
    AND draft.owner_id = v_user
    AND draft.expires_at > now();
  RETURN v_result;
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_setup_draft_get(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_setup_draft_get(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_setup_draft_list(t uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user uuid;
  v_result jsonb;
BEGIN
  v_user := bmk.setup_draft_actor(t);
  SELECT coalesce(jsonb_agg(row_data ORDER BY row_data ->> 'updated_at' DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT jsonb_build_object(
      'id', draft.id,
      'version', draft.version,
      'payload', draft.payload,
      'updated_at', draft.updated_at,
      'expires_at', draft.expires_at
    ) AS row_data
    FROM bmk.setup_drafts AS draft
    WHERE draft.tenant_id = t
      AND draft.owner_id = v_user
      AND draft.expires_at > now()
    ORDER BY draft.updated_at DESC
    LIMIT 10
  ) AS visible_drafts;
  RETURN v_result;
END
$function$;
REVOKE ALL ON FUNCTION public.bmk_setup_draft_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_setup_draft_list(uuid) TO authenticated;
