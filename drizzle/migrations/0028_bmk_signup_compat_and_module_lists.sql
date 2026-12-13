-- ===== 0028 — Signup backward-compat + module pick-list =====
-- (1) Restore an 8-arg bmk_signup_group overload that delegates to the new 12-arg version, so any
--     client still calling the old signature keeps working during the UI transition.
-- (2) Extend bmk_reference_lists with the active module catalog, so the self-service signup form can
--     render a "systems to try" picker before a group exists.
-- Additive & idempotent.

CREATE OR REPLACE FUNCTION public.bmk_signup_group(
  p_tenant_code text, p_tenant_name text, p_group_code text, p_group_name text,
  p_country text, p_email text, p_phone text, p_trial_days int)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT public.bmk_signup_group(p_tenant_code, p_tenant_name, p_group_code, p_group_name,
    NULL::text, p_group_name, p_country, NULL::text, p_email, p_phone, p_trial_days, NULL::text[])
$fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_signup_group(text,text,text,text,text,text,text,int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_signup_group(text,text,text,text,text,text,text,int) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_reference_lists()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT jsonb_build_object(
    'countries', coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'name_en',name_en,'name_ar',name_ar,'default_currency',default_currency) ORDER BY name_en) FROM bmk.countries WHERE active), '[]'::jsonb),
    'currencies', coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'decimals',decimals,'name_en',name_en,'name_ar',name_ar) ORDER BY code) FROM bmk.currencies WHERE active), '[]'::jsonb),
    'modules', coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'name',name,'category',category) ORDER BY sort) FROM bmk.modules WHERE active), '[]'::jsonb));
$fn$;
GRANT EXECUTE ON FUNCTION public.bmk_reference_lists() TO anon, authenticated;
