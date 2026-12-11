-- FIN: count only posted journal lines inside the requested report dates.
-- The former LEFT JOIN to journal_entries left unmatched draft/out-of-period lines
-- in the aggregate. Keep zero-balance accounts in the source account set.
CREATE OR REPLACE FUNCTION public.bmk_trial_balance_report(t uuid, c uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid:=bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  IF p_from IS NULL OR p_to IS NULL OR p_from>p_to THEN
    RAISE EXCEPTION 'Valid report date range required' USING errcode='22023'; END IF;
  RETURN (
    WITH posted AS (
      SELECT jl.account_id,jl.debit,jl.credit
      FROM bmk.journal_entries je
      JOIN bmk.journal_lines jl ON jl.journal_id=je.id
        AND jl.tenant_id=je.tenant_id AND jl.company_id=je.company_id
      WHERE je.tenant_id=t AND je.company_id=c AND je.status='POSTED'
        AND je.entry_date BETWEEN p_from AND p_to
    ), b AS (
      SELECT a.id,a.code,a.name,a.account_category AS cat,
        coalesce(sum(p.debit),0) AS dr,coalesce(sum(p.credit),0) AS cr
      FROM bmk.chart_of_accounts a
      LEFT JOIN posted p ON p.account_id=a.id
      WHERE a.tenant_id=t AND a.company_id=c
      GROUP BY a.id,a.code,a.name,a.account_category
    )
    SELECT jsonb_build_object('from',p_from,'to',p_to,
      'total_debit',(SELECT coalesce(sum(dr),0) FROM b),
      'total_credit',(SELECT coalesce(sum(cr),0) FROM b),
      'balanced',(SELECT coalesce(sum(dr),0)=coalesce(sum(cr),0) FROM b),
      'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'name',name,
        'category',cat,'debit',dr::text,'credit',cr::text,'balance',(dr-cr)::text) ORDER BY code)
        FROM b WHERE dr<>0 OR cr<>0),'[]'::jsonb))
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_trial_balance_report(uuid,uuid,date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_trial_balance_report(uuid,uuid,date,date) TO authenticated;
