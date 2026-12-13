-- Disposable integration boundary only; do not deploy as a migration.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
-- Explicit operations, no arbitrary field updates or caller-supplied account codes.
CREATE FUNCTION public.bmk_uecoa_manage(t uuid,c uuid,operation text,payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
 IF jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Object required' USING ERRCODE='22023'; END IF;
 CASE operation
 WHEN 'create' THEN
 IF NOT (payload ?& ARRAY['parent_id','name_ar','name_en','postable']) OR payload-ARRAY['parent_id','name_ar','name_en','postable']<>'{}'::jsonb
 OR jsonb_typeof(payload->'postable') IS DISTINCT FROM 'boolean'
 OR jsonb_typeof(payload->'name_ar') IS DISTINCT FROM 'string' OR jsonb_typeof(payload->'name_en') IS DISTINCT FROM 'string'
 THEN RAISE EXCEPTION 'Invalid creation payload' USING ERRCODE='22023'; END IF;
 RETURN bmk.uecoa_create_account(t,c,(payload->>'parent_id')::uuid,payload->>'name_ar',payload->>'name_en',(payload->>'postable')::boolean);
 WHEN 'rename' THEN
 IF NOT (payload ?& ARRAY['account_id','name_ar','name_en']) OR payload-ARRAY['account_id','name_ar','name_en']<>'{}'::jsonb
 OR jsonb_typeof(payload->'name_ar') IS DISTINCT FROM 'string' OR jsonb_typeof(payload->'name_en') IS DISTINCT FROM 'string'
 THEN RAISE EXCEPTION 'Invalid rename payload' USING ERRCODE='22023'; END IF;
 PERFORM bmk.uecoa_rename_account(t,c,(payload->>'account_id')::uuid,payload->>'name_ar',payload->>'name_en');
 WHEN 'set_active' THEN
 IF NOT (payload ?& ARRAY['account_id','active']) OR payload-ARRAY['account_id','active']<>'{}'::jsonb OR jsonb_typeof(payload->'active') IS DISTINCT FROM 'boolean'
 THEN RAISE EXCEPTION 'Invalid activity payload' USING ERRCODE='22023'; END IF;
 PERFORM bmk.uecoa_set_account_active(t,c,(payload->>'account_id')::uuid,(payload->>'active')::boolean);
 WHEN 'delete_status' THEN
 IF NOT (payload ? 'account_id') OR payload-'account_id'<>'{}'::jsonb THEN RAISE EXCEPTION 'Invalid account selection' USING ERRCODE='22023'; END IF;
 RETURN bmk.uecoa_delete_status(t,c,(payload->>'account_id')::uuid);
 ELSE RAISE EXCEPTION 'Unsupported operation' USING ERRCODE='22023';
 END CASE;
 RETURN jsonb_build_object('ok',true);
END $fn$;
REVOKE ALL ON FUNCTION public.bmk_uecoa_manage(uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.bmk_uecoa_manage(uuid,uuid,text,jsonb) TO authenticated;
-- No deletion operation. Underlying functions independently enforce scope and permissions.
