-- Rollback-only regression for 0079 governed AR/AP settlement.
-- Proves catalog/ACL shape and fail-closed guards without live data:
-- the two generate RPCs are authenticated-only, the legacy direct posters
-- stay revoked for authenticated (0071), apply_governed_source is not
-- callable by authenticated, and unknown documents are refused before any
-- write (actor check fires first for an unauthenticated session).
BEGIN;
DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'bmk_generate_ar_receipt_request(uuid,uuid,uuid,uuid)',
    'bmk_generate_ap_payment_request(uuid,uuid,uuid,uuid)'
  ] LOOP
    IF has_function_privilege('anon', 'public.' || fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon can execute %', fn;
    END IF;
    IF NOT has_function_privilege('authenticated', 'public.' || fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated cannot execute %', fn;
    END IF;
  END LOOP;

  FOREACH fn IN ARRAY ARRAY[
    'bmk_post_ar_receipt(uuid,uuid,uuid,uuid)',
    'bmk_post_ap_payment(uuid,uuid,uuid,uuid)'
  ] LOOP
    IF has_function_privilege('authenticated', 'public.' || fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'legacy direct poster % is executable again', fn;
    END IF;
  END LOOP;

  IF has_function_privilege('authenticated',
       'bmk.apply_governed_source(uuid,uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated can call apply_governed_source directly';
  END IF;

  -- Source linkage columns from 0075 must exist for the 0079 tagging.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema='bmk' AND table_name='governed_posting_requests'
                    AND column_name='source_payload') THEN
    RAISE EXCEPTION 'governed_posting_requests.source_payload missing';
  END IF;
END $$;

DO $$
DECLARE
  v_t uuid := gen_random_uuid();
  v_c uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_id uuid := gen_random_uuid();
BEGIN
  BEGIN
    PERFORM public.bmk_generate_ar_receipt_request(v_t, v_c, v_b, v_id);
    RAISE EXCEPTION 'unknown receipt was accepted';
  EXCEPTION WHEN sqlstate '42501' THEN NULL;
  END;
  BEGIN
    PERFORM public.bmk_generate_ap_payment_request(v_t, v_c, v_b, v_id);
    RAISE EXCEPTION 'unknown payment was accepted';
  EXCEPTION WHEN sqlstate '42501' THEN NULL;
  END;
END $$;
ROLLBACK;
