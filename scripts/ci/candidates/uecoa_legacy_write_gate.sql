-- Disposable review candidate. Revoke legacy chart mutation API; not a live migration.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean) FROM PUBLIC,anon,authenticated;
-- Other legacy writers and direct table grants require a complete audit before cutover.
