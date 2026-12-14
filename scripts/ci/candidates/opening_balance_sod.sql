-- REVIEW CANDIDATE ONLY. Do not apply to the managed Lovable database.
-- The legacy RPC writes a POSTED opening journal with the same actor recorded as
-- creator, approver and poster. Keep it unavailable to API roles until an
-- approved maker/checker opening-balance lifecycle is available.
REVOKE ALL PRIVILEGES ON FUNCTION
  public.bmk_enter_opening_balances(uuid,uuid,uuid,date,jsonb)
FROM PUBLIC, anon, authenticated;
