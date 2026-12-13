CREATE OR REPLACE FUNCTION public.bmk_balances_by_dimension(t uuid, c uuid, p_from date, p_to date, p_dim text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_rows jsonb; BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  IF p_dim IS NULL OR p_dim NOT IN ('cost_center','profit_center','department','segment','functional_area') THEN
    RAISE EXCEPTION 'Invalid dimension' USING errcode='22023';
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('key', k, 'debit', dr::text, 'credit', cr::text, 'balance', (dr-cr)::text) ORDER BY k), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT CASE p_dim
             WHEN 'cost_center' THEN jl.cost_center_id::text
             WHEN 'profit_center' THEN jl.profit_center_id::text
             WHEN 'department' THEN jl.department_id::text
             WHEN 'segment' THEN jl.segment::text
             WHEN 'functional_area' THEN jl.functional_area::text
           END AS k,
           coalesce(sum(jl.debit),0) AS dr, coalesce(sum(jl.credit),0) AS cr
    FROM bmk.journal_lines jl
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
    WHERE jl.tenant_id=t AND jl.company_id=c
    GROUP BY 1
  ) g;
  RETURN jsonb_build_object('dimension', p_dim, 'from', p_from, 'to', p_to, 'rows', v_rows);
END $function$;