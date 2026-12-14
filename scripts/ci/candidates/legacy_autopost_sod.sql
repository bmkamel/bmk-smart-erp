-- REVIEW CANDIDATE ONLY. Do not apply to the managed Lovable database.
-- These legacy APIs write POSTED journals with the initiating actor as creator,
-- approver and poster. Keep direct API invocation closed until each has a
-- distinct maker/checker/poster lifecycle.
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_run_recurring(uuid,uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_run_allocation(uuid,uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_run_depreciation(uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.bmk_dispose_asset(uuid,uuid,uuid,date,numeric,uuid,uuid,uuid)
  FROM PUBLIC, anon, authenticated;
