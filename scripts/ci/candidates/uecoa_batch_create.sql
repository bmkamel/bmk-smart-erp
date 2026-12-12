-- Disposable candidate for atomic creation of sibling accounts, not full template import.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;

CREATE FUNCTION bmk.uecoa_batch_create(t uuid,c uuid,p uuid,rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE item jsonb; output jsonb:='[]'::jsonb;
BEGIN
 PERFORM bmk.uecoa_create_actor(t,c);
 IF jsonb_typeof(rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Array required' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(rows) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'Batch size invalid' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(rows) LOOP
 IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid row' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(item->'name_ar') IS DISTINCT FROM 'string' OR jsonb_typeof(item->'name_en') IS DISTINCT FROM 'string'
 OR jsonb_typeof(item->'postable') IS DISTINCT FROM 'boolean'
 OR (item - ARRAY['name_ar','name_en','postable']) <> '{}'::jsonb THEN
 RAISE EXCEPTION 'Unexpected or missing row fields; manual codes prohibited' USING ERRCODE='22023'; END IF;
 output:=output||jsonb_build_array(bmk.uecoa_create_account(t,c,p,item->>'name_ar',item->>'name_en',(item->>'postable')::boolean));
 END LOOP;
 RETURN output;
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_batch_create(uuid,uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
