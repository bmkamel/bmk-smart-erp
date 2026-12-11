-- ===== 0033 — Tax line tagging + VAT return =====
-- Builds on the existing tax module (0003/0015: bmk.tax_codes with kind OUTPUT/INPUT/WITHHOLDING,
-- rate_percent, account_id; bmk_set_tax_code / bmk_calc_tax / bmk_tax_workspace). Adds the ability to
-- tag journal lines with a tax code + taxable base, and a VAT return report over a period. Additive & idempotent.

-- tag journal lines with a tax code + the taxable base (guarded, nullable)
DO $$ BEGIN
  IF to_regclass('bmk.journal_lines') IS NOT NULL THEN
    ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS tax_code_id uuid;
    ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS tax_base numeric;
  END IF;
END $$;

-- VAT return over a period: output tax collected vs input tax paid, plus withholding; net payable = output - input.
-- Tax amount on a tagged line: output tax sits on the credit side (credit-debit), input/withholding on the debit side (debit-credit).
CREATE OR REPLACE FUNCTION public.bmk_vat_return(t uuid, c uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_out numeric; v_in numeric; v_wh numeric; v_out_base numeric; v_in_base numeric; BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  SELECT
    coalesce(sum(CASE WHEN tc.kind='OUTPUT' THEN jl.credit-jl.debit ELSE 0 END),0),
    coalesce(sum(CASE WHEN tc.kind='INPUT' THEN jl.debit-jl.credit ELSE 0 END),0),
    coalesce(sum(CASE WHEN tc.kind='WITHHOLDING' THEN jl.debit-jl.credit ELSE 0 END),0),
    coalesce(sum(CASE WHEN tc.kind='OUTPUT' THEN jl.tax_base ELSE 0 END),0),
    coalesce(sum(CASE WHEN tc.kind='INPUT' THEN jl.tax_base ELSE 0 END),0)
    INTO v_out, v_in, v_wh, v_out_base, v_in_base
    FROM bmk.journal_lines jl JOIN bmk.tax_codes tc ON tc.id=jl.tax_code_id
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
    WHERE jl.tenant_id=t AND jl.company_id=c;
  RETURN jsonb_build_object('from',p_from,'to',p_to,
    'output_tax', v_out::text, 'input_tax', v_in::text, 'withholding', v_wh::text, 'net_payable', (v_out - v_in)::text,
    'output_base', v_out_base::text, 'input_base', v_in_base::text,
    'by_code', coalesce((SELECT jsonb_agg(jsonb_build_object('code',q.code,'name',q.name,'kind',q.kind,'rate',q.rate::text,'base',q.base::text,'tax',q.tax::text) ORDER BY q.kind,q.code) FROM (
        SELECT tc.code, tc.name, tc.kind, tc.rate_percent AS rate,
          coalesce(sum(jl.tax_base),0) AS base,
          CASE WHEN tc.kind='OUTPUT' THEN sum(jl.credit-jl.debit) ELSE sum(jl.debit-jl.credit) END AS tax
        FROM bmk.journal_lines jl JOIN bmk.tax_codes tc ON tc.id=jl.tax_code_id
        JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
        WHERE jl.tenant_id=t AND jl.company_id=c
        GROUP BY tc.id,tc.code,tc.name,tc.kind,tc.rate_percent) q),'[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_vat_return(uuid,uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_vat_return(uuid,uuid,date,date) TO authenticated;
