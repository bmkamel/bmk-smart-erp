-- Disposable CI database only. The candidate contract and all fixtures roll back.
\set ON_ERROR_STOP on
DO $guard$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $guard$;
SELECT to_regprocedure('public.bmk_session()') IS NULL AS need_session \gset
\if :need_session
\ir ../../supabase/migrations/20261204121000_bmk_session.sql
\endif
BEGIN;
\ir ../../drizzle/migrations/0055_bmk_entitlement_scope.sql
\ir candidates/setup_drafts.sql

DO $test$
DECLARE
  t1 uuid := gen_random_uuid(); t2 uuid := gen_random_uuid();
  g1 uuid := gen_random_uuid(); g2 uuid := gen_random_uuid(); g3 uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid();
  b1 uuid := gen_random_uuid(); b2 uuid := gen_random_uuid(); b3 uuid := gen_random_uuid();
  a1 uuid := gen_random_uuid(); a2 uuid := gen_random_uuid(); a3 uuid := gen_random_uuid();
  u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); u3 uuid := gen_random_uuid();
  draft_id uuid; saved jsonb; payload jsonb; denied boolean;
BEGIN
  INSERT INTO bmk.tenants(id, code, name) VALUES (t1, 'SETUP-'||t1, 'Setup tenant'), (t2, 'SETUP-'||t2, 'Other tenant');
  INSERT INTO bmk.business_groups(tenant_id, id, code, name) VALUES
    (t1,g1,'G1','Group one'), (t1,g2,'G2','Group two'), (t2,g3,'G3','Other group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t1,c1,g1,'C1','Company one','AED'), (t1,c2,g2,'C2','Company two','USD'), (t2,c3,g3,'C3','Other company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES
    (t1,c1,b1,'B1','Branch one'), (t1,c2,b2,'B2','Branch two'), (t2,c3,b3,'B3','Other branch');
  INSERT INTO auth.users(id) VALUES(a1),(a2),(a3);
  INSERT INTO bmk.users(id) VALUES(u1),(u2),(u3);
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(a1,u1),(a2,u2),(a3,u3);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES
    (t1,u1,true),(t1,u2,true),(t2,u3,true);
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,group_id) VALUES
    (t1,u1,'group_admin',g1),(t1,u2,'group_admin',g2);
  INSERT INTO bmk.role_permissions(role_code,permission_code)
    VALUES ('group_admin','workspace.access') ON CONFLICT DO NOTHING;

  payload := jsonb_build_object(
    'profile','enterprise','structure','company','industry','services','size','small',
    'accounting','existing','migration','none','modules',jsonb_build_array('gl'),
    'entities',jsonb_build_array(jsonb_build_object(
      'code','HQ','name','Head office','parentCode','','country','AE','currency','AED',
      'accountingFramework','ifrs','frameworkDetails','')));

  PERFORM set_config('test.uid', a1::text, true);
  saved := public.bmk_setup_draft_save(t1,NULL,NULL,payload);
  draft_id := (saved->>'id')::uuid;
  IF saved->>'version' <> '1' OR saved->'payload' <> payload THEN
    RAISE EXCEPTION 'Draft create did not preserve its payload/version';
  END IF;
  IF public.bmk_setup_draft_get(t1,draft_id)->>'version' <> '1'
    OR jsonb_array_length(public.bmk_setup_draft_list(t1)) <> 1 THEN
    RAISE EXCEPTION 'Owner could not resume/list their own saved draft';
  END IF;

  payload := jsonb_set(payload, '{structure}', '"group"'::jsonb);
  payload := jsonb_set(payload, '{entities}', jsonb_build_array(
    jsonb_build_object('code','ROOT','name','Parent','parentCode','','country','AE','currency','AED','accountingFramework','ifrs','frameworkDetails',''),
    jsonb_build_object('code','SUB','name','Subsidiary','parentCode','ROOT','country','US','currency','USD','accountingFramework','us_gaap','frameworkDetails','')));
  saved := public.bmk_setup_draft_save(t1,NULL,NULL,payload);
  IF saved->'payload'->>'structure' <> 'group'
    OR jsonb_array_length(saved->'payload'->'entities') <> 2 THEN
    RAISE EXCEPTION 'Valid multi-entity setup plan was not preserved';
  END IF;
  payload := jsonb_set(payload, '{structure}', '"company"'::jsonb);
  payload := jsonb_set(payload, '{entities}', jsonb_build_array(
    jsonb_build_object('code','HQ','name','Head office','parentCode','','country','AE','currency','AED','accountingFramework','ifrs','frameworkDetails','')));

  -- A different group admin in the same tenant cannot read another owner's draft.
  PERFORM set_config('test.uid', a2::text, true);
  IF public.bmk_setup_draft_get(t1,draft_id) IS NOT NULL
    OR jsonb_array_length(public.bmk_setup_draft_list(t1)) <> 0 THEN
    RAISE EXCEPTION 'Draft leaked between group administrators';
  END IF;
  denied := false;
  BEGIN PERFORM public.bmk_setup_draft_get(t2,draft_id);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant draft access was not denied'; END IF;

  -- Back to owner: optimistic versioning prevents stale overwrites.
  PERFORM set_config('test.uid', a1::text, true);
  saved := public.bmk_setup_draft_save(t1,draft_id,1,payload);
  IF saved->>'version' <> '2' THEN RAISE EXCEPTION 'Draft version did not advance'; END IF;
  denied := false;
  BEGIN PERFORM public.bmk_setup_draft_save(t1,draft_id,1,payload);
  EXCEPTION WHEN serialization_failure THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Stale draft version overwrote newer work'; END IF;

  denied := false;
  BEGIN PERFORM public.bmk_setup_draft_save(t1,NULL,NULL,payload || '{"unexpected":true}'::jsonb);
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Unknown payload field accepted'; END IF;
  denied := false;
  BEGIN PERFORM public.bmk_setup_draft_save(t1,NULL,NULL,
    jsonb_set(payload,'{modules}','["not-in-catalog"]'::jsonb));
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Unknown/inactive catalog module accepted'; END IF;
  denied := false;
  BEGIN PERFORM public.bmk_setup_draft_save(t1,NULL,NULL,
    jsonb_set(payload,'{accounting}','"deferred"'::jsonb));
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Deferred accounting with GL accepted'; END IF;

  denied := false;
  BEGIN PERFORM public.bmk_setup_draft_save(t1,NULL,NULL,
    jsonb_set(payload,'{entities}',jsonb_build_array(
      jsonb_build_object('code','A','name','A','parentCode','B','country','AE','currency','AED','accountingFramework','ifrs','frameworkDetails',''),
      jsonb_build_object('code','B','name','B','parentCode','A','country','AE','currency','AED','accountingFramework','ifrs','frameworkDetails',''))));
  EXCEPTION WHEN invalid_parameter_value THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Cyclic legal-entity hierarchy accepted'; END IF;

  UPDATE bmk.setup_drafts SET expires_at = now() - interval '1 second'
    WHERE tenant_id=t1 AND id=draft_id;
  IF public.bmk_setup_draft_get(t1,draft_id) IS NOT NULL
    OR jsonb_array_length(public.bmk_setup_draft_list(t1)) <> 1 THEN
    RAISE EXCEPTION 'Expired draft remained resumable';
  END IF;
  denied := false;
  BEGIN PERFORM public.bmk_setup_draft_save(t1,draft_id,2,payload);
  EXCEPTION WHEN serialization_failure THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Expired draft was updated'; END IF;

  IF has_table_privilege('authenticated','bmk.setup_drafts','SELECT')
    OR has_table_privilege('authenticated','bmk.setup_drafts','INSERT')
    OR has_table_privilege('anon','bmk.setup_drafts','SELECT')
    OR has_function_privilege('anon','public.bmk_setup_draft_save(uuid,uuid,integer,jsonb)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.bmk_setup_draft_save(uuid,uuid,integer,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Draft table/RPC grants are too broad or incomplete';
  END IF;
  IF (SELECT count(*) FROM bmk.audit_events WHERE tenant_id=t1 AND action='setup.draft.save' AND entity_id=draft_id) <> 2
    OR (SELECT count(*) FROM bmk.audit_events WHERE tenant_id=t1 AND action='setup.draft.save' AND entity_type='setup_draft') <> 3 THEN
    RAISE EXCEPTION 'Draft saves did not create immutable audit events';
  END IF;

  PERFORM set_config('test.uid','',true);
  denied := false;
  BEGIN PERFORM public.bmk_setup_draft_list(t1);
  EXCEPTION WHEN insufficient_privilege THEN denied := true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Anonymous draft listing was accepted'; END IF;
  RAISE NOTICE 'PASS setup drafts candidate: owner/tenant isolation, audited save/resume, optimistic concurrency, expiry, validation, hierarchy, grants';
END
$test$;
ROLLBACK;
