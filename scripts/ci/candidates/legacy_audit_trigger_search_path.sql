-- Review-only candidate. Never apply this file to the live Lovable database.
-- SECURITY DEFINER triggers must write to canonical audit relations even when
-- the caller has created same-named temporary relations.
CREATE OR REPLACE FUNCTION public.write_audit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  row_data jsonb := pg_catalog.to_jsonb(coalesce(NEW, OLD));
BEGIN
  INSERT INTO public.audit_log (
    company_id, table_name, row_id, action, actor, old_data, new_data
  )
  VALUES (
    coalesce(
      (row_data->>'company_id')::uuid,
      (SELECT entry.company_id
       FROM public.journal_entries AS entry
       WHERE entry.id = (row_data->>'entry_id')::uuid)
    ),
    TG_TABLE_NAME,
    (row_data->>'id')::uuid,
    TG_OP,
    auth.uid(),
    CASE WHEN TG_OP <> 'INSERT' THEN pg_catalog.to_jsonb(OLD) END,
    CASE WHEN TG_OP <> 'DELETE' THEN pg_catalog.to_jsonb(NEW) END
  );
  RETURN coalesce(NEW, OLD);
END
$function$;
