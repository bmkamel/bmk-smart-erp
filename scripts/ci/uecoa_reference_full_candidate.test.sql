\set ON_ERROR_STOP on
BEGIN;
\ir candidates/uecoa_group_templates.sql
\ir candidates/uecoa_legacy_write_gate.sql
-- Read the preserved JSON using psql's client-side shell substitution.
\set reference_json `python3 -c 'import json; print(json.dumps(json.load(open("data/finance/BMK_NEXUS_UECOA_V1.1.json")),ensure_ascii=False,separators=(",",":")))' `
SELECT bmk.uecoa_validate_template(:'reference_json'::jsonb);
DO $test$
BEGIN
 IF has_function_privilege('authenticated','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE')
 OR has_function_privilege('anon','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Legacy manual save remains exposed'; END IF;
END $test$;
ROLLBACK;
