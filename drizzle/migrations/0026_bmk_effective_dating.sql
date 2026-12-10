-- ===== 0026 — Effective-dating of master data (time-dependent master data) =====
-- World-class ERPs make master records time-dependent: each carries a validity window so records can
-- be activated/retired on a date and reports respect "valid as of" a date. This migration adds a
-- validity window (valid_from / valid_to) to the key master tables plus a helper predicate. Additive
-- & idempotent. Existing rows are backfilled as valid from 2000-01-01 (open-ended) so nothing is
-- retroactively invalidated; new rows default valid_from to the creation date.

DO $mig$
DECLARE
  masters text[] := ARRAY[
    'business_groups','companies','branches','chart_of_accounts','cost_centers','profit_centers',
    'departments','customers','suppliers','items','tax_codes','ledgers','warehouses',
    'payment_terms','units_of_measure'];
  tb text;
BEGIN
  FOREACH tb IN ARRAY masters LOOP
    IF to_regclass('bmk.'||tb) IS NOT NULL THEN
      -- add nullable first so existing rows get NULL (not today's date)
      EXECUTE format('ALTER TABLE bmk.%I ADD COLUMN IF NOT EXISTS valid_from date', tb);
      EXECUTE format('ALTER TABLE bmk.%I ADD COLUMN IF NOT EXISTS valid_to date', tb);
      -- backfill only the just-added NULLs to an open-ended far-past validity (idempotent)
      EXECUTE format('UPDATE bmk.%I SET valid_from = DATE ''2000-01-01'' WHERE valid_from IS NULL', tb);
      -- new rows default to their creation date, and the column becomes mandatory
      EXECUTE format('ALTER TABLE bmk.%I ALTER COLUMN valid_from SET DEFAULT current_date', tb);
      EXECUTE format('ALTER TABLE bmk.%I ALTER COLUMN valid_from SET NOT NULL', tb);
    END IF;
  END LOOP;
END $mig$;

-- Is a record with this window valid on a given date? NULLs mean open-ended on that side.
CREATE OR REPLACE FUNCTION bmk.is_valid_on(p_from date, p_to date, p_as_of date)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $fn$
  SELECT (p_from IS NULL OR p_as_of >= p_from) AND (p_to IS NULL OR p_as_of <= p_to)
$fn$;
GRANT EXECUTE ON FUNCTION bmk.is_valid_on(date,date,date) TO authenticated;
