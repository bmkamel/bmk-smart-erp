-- Disposable CI candidate only. The entire policy replacement is rolled back.
\set ON_ERROR_STOP on
BEGIN;
\ir candidates/trial_signup_policy.sql
DO $test$
DECLARE
  actor uuid := gen_random_uuid();
  second_actor uuid := gen_random_uuid();
  invalid_actor uuid := gen_random_uuid();
  selected_module text;
  selected_country text;
  selected_currency text;
  v_tenant_id uuid;
  starts_on date;
  ends_on date;
  enabled_count integer;
  tenants_before bigint;
  rejected boolean;
BEGIN
  UPDATE bmk.platform_settings
    SET public_signup_enabled = true, default_trial_days = 90
    WHERE id;
  SELECT code INTO selected_module FROM bmk.modules WHERE active ORDER BY code LIMIT 1;
  SELECT country.code, country.default_currency INTO selected_country,selected_currency
    FROM bmk.countries country
    JOIN bmk.currencies currency ON currency.code=country.default_currency AND currency.active
    WHERE country.active ORDER BY country.code LIMIT 1;
  IF selected_module IS NULL THEN RAISE EXCEPTION 'Fixture has no active module'; END IF;
  IF selected_country IS NULL OR selected_currency IS NULL THEN
    RAISE EXCEPTION 'Fixture needs an active country and default currency';
  END IF;

  INSERT INTO auth.users(id,email) VALUES (actor,'ci-'||actor::text||'@example.invalid');
  PERFORM set_config('test.uid',actor::text,true);
  v_tenant_id := public.bmk_signup_group(
    'CI-TRIAL-'||substr(actor::text,1,8),'CI trial tenant',
    'CI-GROUP-'||substr(actor::text,1,8),'CI trial group',
    NULL,'CI trial group',selected_country,selected_currency,NULL,NULL,365,ARRAY[selected_module]
  );
  SELECT s.starts_on,s.ends_on INTO starts_on,ends_on
    FROM bmk.tenant_subscriptions s WHERE s.tenant_id=v_tenant_id;
  IF starts_on <> current_date OR ends_on <> starts_on + 89 THEN
    RAISE EXCEPTION 'Configured 90-day trial must cover exactly 90 inclusive calendar dates: %..%',starts_on,ends_on;
  END IF;
  IF NOT bmk.subscription_active(v_tenant_id) THEN
    RAISE EXCEPTION 'New trial is not active on its first date';
  END IF;
  SELECT count(*) INTO enabled_count FROM bmk.tenant_module_subscriptions mts
    WHERE mts.tenant_id=v_tenant_id AND mts.enabled;
  IF enabled_count <> 1 OR NOT EXISTS (
    SELECT 1 FROM bmk.tenant_module_subscriptions mts
    WHERE mts.tenant_id=v_tenant_id AND mts.module_code=selected_module AND mts.enabled
  ) THEN
    RAISE EXCEPTION 'Trial activated modules beyond the explicit selection';
  END IF;

  -- The caller cannot extend the trial beyond the configured platform policy.
  UPDATE bmk.platform_settings SET default_trial_days=30 WHERE id;
  INSERT INTO auth.users(id,email) VALUES (second_actor,'ci-'||second_actor::text||'@example.invalid');
  PERFORM set_config('test.uid',second_actor::text,true);
  v_tenant_id := public.bmk_signup_group(
    'CI-TRIAL-'||substr(second_actor::text,1,8),'CI trial tenant two',
    'CI-GROUP-'||substr(second_actor::text,1,8),'CI trial group two',
    NULL,'CI trial group two',selected_country,selected_currency,NULL,NULL,90,ARRAY[selected_module]
  );
  SELECT s.starts_on,s.ends_on INTO starts_on,ends_on
    FROM bmk.tenant_subscriptions s WHERE s.tenant_id=v_tenant_id;
  IF ends_on <> starts_on + 29 THEN
    RAISE EXCEPTION 'Caller duration overrode the platform policy: %..%',starts_on,ends_on;
  END IF;

  SELECT count(*) INTO tenants_before FROM bmk.tenants;
  INSERT INTO auth.users(id,email) VALUES (invalid_actor,'ci-invalid-'||invalid_actor::text||'@example.invalid');
  PERFORM set_config('test.uid',invalid_actor::text,true);
  rejected := false;
  BEGIN
    PERFORM public.bmk_signup_group('CI-LEGACY','Legacy caller','CI-LEGACY-G','Legacy group',NULL,NULL,NULL,90);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Legacy overload accepted an implicit all-module trial'; END IF;

  rejected := false;
  BEGIN
    PERFORM public.bmk_signup_group('CI-NULL','Null modules','CI-NULL-G','Null group',
      NULL,'Null group',NULL,'AED',NULL,NULL,90,NULL::text[]);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Null module list was accepted'; END IF;

  rejected := false;
  BEGIN
    PERFORM public.bmk_signup_group('CI-EMPTY','Empty modules','CI-EMPTY-G','Empty group',
      NULL,'Empty group',NULL,'AED',NULL,NULL,90,ARRAY[]::text[]);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Empty module list was accepted'; END IF;

  rejected := false;
  BEGIN
    PERFORM public.bmk_signup_group('CI-UNKNOWN','Unknown module','CI-UNKNOWN-G','Unknown group',
      NULL,'Unknown group',NULL,'AED',NULL,NULL,90,ARRAY['not-an-active-module']);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Unknown module code was accepted'; END IF;

  rejected := false;
  BEGIN
    PERFORM public.bmk_signup_group('CI-NO-COUNTRY','Missing country','CI-NO-COUNTRY-G','Missing country',
      NULL,'Missing country',NULL,selected_currency,NULL,NULL,90,ARRAY[selected_module]);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Missing country was accepted'; END IF;

  rejected := false;
  BEGIN
    PERFORM public.bmk_signup_group('CI-NO-CURRENCY','Missing currency','CI-NO-CURRENCY-G','Missing currency',
      NULL,'Missing currency',selected_country,NULL,NULL,NULL,90,ARRAY[selected_module]);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Missing base currency was accepted'; END IF;

  rejected := false;
  BEGIN
    PERFORM public.bmk_signup_group('CI-UNKNOWN-COUNTRY','Unknown country','CI-UNKNOWN-COUNTRY-G','Unknown country',
      NULL,'Unknown country','ZZ',selected_currency,NULL,NULL,90,ARRAY[selected_module]);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Unknown country was accepted'; END IF;

  rejected := false;
  BEGIN
    PERFORM public.bmk_signup_group('CI-UNKNOWN-CURRENCY','Unknown currency','CI-UNKNOWN-CURRENCY-G','Unknown currency',
      NULL,'Unknown currency',selected_country,'ZZZ',NULL,NULL,90,ARRAY[selected_module]);
  EXCEPTION WHEN invalid_parameter_value THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Unknown base currency was accepted'; END IF;
  IF (SELECT count(*) FROM bmk.tenants) <> tenants_before THEN
    RAISE EXCEPTION 'Rejected trial request created tenant data';
  END IF;

  UPDATE bmk.tenant_subscriptions AS s SET ends_on=current_date-1 WHERE s.tenant_id=v_tenant_id;
  IF bmk.subscription_active(v_tenant_id) THEN
    RAISE EXCEPTION 'Expired trial remained active after its inclusive end date';
  END IF;
  RAISE NOTICE 'PASS: signup uses platform trial length, exact inclusive duration and explicit active modules';
END $test$;
ROLLBACK;
