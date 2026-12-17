-- ===== 0068 — VAT tagging on posting + VAT return over untagged tax-account lines =====
-- Problem: bmk_vat_return (0033) only aggregates journal_lines tagged with tax_code_id, but no
-- posting path ever wrote the tag, so the return always reported zeros for real postings whose
-- tax sat on the tax code's GL account (tax_codes.account_id).
-- Fix, additive and idempotent (preserves live tax-module gate from registry row 67):
--   (1) bmk.post_balanced_journal accepts optional tax_code_id / tax_base per JSON line and
--       persists them on bmk.journal_lines (validated: code must belong to the same
--       tenant/company; a base without a code, or beyond currency precision, is rejected).
--   (2) bmk_vat_return also includes POSTED lines with no tag whose account is a tax code's
--       account_id, deriving the taxable base from the code rate when tax_base is absent.
--       Each line is attributed to at most ONE code (tagged: its own code; untagged: a single
--       code on that account, preferring the kind matching the line side — credit -> OUTPUT,
--       debit -> INPUT then WITHHOLDING — then active, then code), so a shared VAT control
--       account or duplicate codes on one account never double-count. Totals and by_code are
--       computed from the same resolved line set, so they always reconcile.

-- tag columns (same guarded shape as 0033, in case that guard ever skipped)
DO $$ BEGIN
  IF to_regclass('bmk.journal_lines') IS NOT NULL THEN
    ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS tax_code_id uuid;
    ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS tax_base numeric;
  END IF;
END $$;

-- (1) Posting primitive: identical to 0050 plus optional per-line tax tag/base.
--     Line JSON: {account_id, debit, credit, cost_center_id?, profit_center_id?, segment?,
--                 tax_code_id?, tax_base?}. tax_base may be negative (credit-note base) but
--     must be finite, at currency precision, and accompanied by tax_code_id.
CREATE OR REPLACE FUNCTION bmk.post_balanced_journal(
  p_t uuid, p_c uuid, p_b uuid, p_period uuid, p_date date, p_desc text,
  p_actor uuid, p_entity_type text, p_entity_id uuid, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_j uuid := gen_random_uuid(); v_start date; v_end date; v_closed boolean;
  v_dec int; v_sd numeric := 0; v_sc numeric := 0; x jsonb;
  v_line int := 0; v_debit numeric; v_credit numeric; v_account uuid;
  v_tax_code uuid; v_tax_base numeric;
BEGIN
  IF p_actor IS NULL OR p_actor IS DISTINCT FROM bmk.journal_actor(p_t,p_c,p_b,'journal.post')
    THEN RAISE EXCEPTION 'Posting access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(p_t,p_c,'gl');
  SELECT fp.starts_on,fp.ends_on,fy.closed INTO v_start,v_end,v_closed
    FROM bmk.fiscal_periods fp
    JOIN bmk.fiscal_years fy ON fy.id=fp.fiscal_year_id AND fy.tenant_id=fp.tenant_id AND fy.company_id=fp.company_id
    WHERE fp.id=p_period AND fp.tenant_id=p_t AND fp.company_id=p_c AND fp.is_open FOR UPDATE OF fp;
  IF v_end IS NULL OR coalesce(v_closed,true) OR p_date IS NULL OR p_date NOT BETWEEN v_start AND v_end
    THEN RAISE EXCEPTION 'Posting date must be within an open fiscal period' USING errcode='22023'; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co
    LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency
    WHERE co.tenant_id=p_t AND co.id=p_c;
  IF NOT FOUND OR v_dec NOT BETWEEN 0 AND 8 THEN
    RAISE EXCEPTION 'Company or currency precision invalid' USING errcode='22023'; END IF;
  IF p_b IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.branches b WHERE b.tenant_id=p_t AND b.company_id=p_c AND b.id=p_b)
    THEN RAISE EXCEPTION 'Branch outside company' USING errcode='22023'; END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines)<2
    THEN RAISE EXCEPTION 'Journal requires at least two lines' USING errcode='22023'; END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    v_account:=nullif(x->>'account_id','')::uuid;
    v_debit:=coalesce((x->>'debit')::numeric,0);
    v_credit:=coalesce((x->>'credit')::numeric,0);
    v_tax_code:=nullif(x->>'tax_code_id','')::uuid;
    v_tax_base:=nullif(x->>'tax_base','')::numeric;
    IF v_account IS NULL OR v_debit::text IN ('NaN','Infinity','-Infinity')
      OR v_credit::text IN ('NaN','Infinity','-Infinity')
      OR v_debit<0 OR v_credit<0 OR (v_debit>0 AND v_credit>0)
      OR (v_debit=0 AND v_credit=0)
      OR v_debit<>round(v_debit,v_dec) OR v_credit<>round(v_credit,v_dec)
      THEN RAISE EXCEPTION 'Invalid journal line or currency precision' USING errcode='22023'; END IF;
    IF v_tax_base IS NOT NULL AND (v_tax_code IS NULL
      OR v_tax_base::text IN ('NaN','Infinity','-Infinity')
      OR v_tax_base<>round(v_tax_base,v_dec))
      THEN RAISE EXCEPTION 'Tax base requires a tax code and currency precision' USING errcode='22023'; END IF;
    IF v_tax_code IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.tax_codes tc
        WHERE tc.id=v_tax_code AND tc.tenant_id=p_t AND tc.company_id=p_c)
      THEN RAISE EXCEPTION 'Tax code outside company' USING errcode='22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c
        AND a.id=v_account AND a.active AND a.is_postable
        AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts child WHERE child.tenant_id=p_t AND child.company_id=p_c AND child.parent_id=a.id))
      THEN RAISE EXCEPTION 'Account is not an active postable company leaf' USING errcode='22023'; END IF;
    v_sd:=v_sd+v_debit; v_sc:=v_sc+v_credit;
  END LOOP;
  IF v_sd<=0 OR v_sd<>v_sc THEN
    RAISE EXCEPTION 'Journal must balance exactly (debit % <> credit %)',v_sd,v_sc USING errcode='22023'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (p_t,p_c,v_j,p_b,p_period,p_date,coalesce(p_desc,'Journal'),p_actor,now(),'POSTED',gen_random_uuid(),p_actor,p_actor,now());
  FOR x IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    v_line:=v_line+1;
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment,tax_code_id,tax_base)
      VALUES (p_t,p_c,v_j,v_line,(x->>'account_id')::uuid,coalesce((x->>'debit')::numeric,0),coalesce((x->>'credit')::numeric,0),
        (x->>'cost_center_id')::uuid,(x->>'profit_center_id')::uuid,nullif(x->>'segment',''),
        nullif(x->>'tax_code_id','')::uuid,nullif(x->>'tax_base','')::numeric);
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (p_t,p_c,p_b,p_actor,'journal.post',coalesce(p_entity_type,'journal'),coalesce(p_entity_id,v_j),gen_random_uuid(),now());
  RETURN v_j;
END $fn$;
REVOKE ALL ON FUNCTION bmk.post_balanced_journal(uuid,uuid,uuid,uuid,date,text,uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;

-- (2) VAT return: tagged lines (0033 behaviour) plus untagged lines on a tax code's account.
--     Tax amount sign convention unchanged: OUTPUT on the credit side (credit-debit),
--     INPUT/WITHHOLDING on the debit side (debit-credit); net payable = output - input.
--     Base: stored tax_base when present, else derived as tax * 100 / rate_percent rounded to
--     the company currency decimals (sign follows the tax, so reversals reduce the base);
--     a zero-rate code derives a zero base.
CREATE OR REPLACE FUNCTION public.bmk_vat_return(t uuid, c uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
  v_dec int; v_out numeric; v_in numeric; v_wh numeric;
  v_out_base numeric; v_in_base numeric; v_by_code jsonb;
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'tax');
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co
    LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency
    WHERE co.tenant_id=t AND co.id=c;
  v_dec := coalesce(v_dec,2);
  WITH resolved AS (
    SELECT tc.id AS tax_code_id, tc.code, tc.name, tc.kind, tc.rate_percent AS rate,
      CASE WHEN tc.kind='OUTPUT' THEN jl.credit-jl.debit ELSE jl.debit-jl.credit END AS tax,
      coalesce(jl.tax_base,
        CASE WHEN tc.rate_percent>0 THEN round(
          (CASE WHEN tc.kind='OUTPUT' THEN jl.credit-jl.debit ELSE jl.debit-jl.credit END)
          * 100.0 / tc.rate_percent, v_dec) END,
        0) AS base
    FROM bmk.journal_lines jl
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.tenant_id=t AND je.company_id=c
      AND je.status='POSTED' AND je.entry_date BETWEEN p_from AND p_to
    JOIN LATERAL (
      SELECT tc2.* FROM bmk.tax_codes tc2
      WHERE tc2.tenant_id=t AND tc2.company_id=c AND (
        (jl.tax_code_id IS NOT NULL AND tc2.id=jl.tax_code_id)
        OR (jl.tax_code_id IS NULL AND tc2.account_id=jl.account_id))
      ORDER BY
        CASE WHEN jl.tax_code_id IS NOT NULL THEN 0
             WHEN jl.credit>jl.debit AND tc2.kind='OUTPUT' THEN 0
             WHEN jl.debit>jl.credit AND tc2.kind='INPUT' THEN 0
             WHEN jl.debit>jl.credit AND tc2.kind='WITHHOLDING' THEN 1
             ELSE 2 END,
        tc2.active DESC, tc2.code, tc2.id
      LIMIT 1
    ) tc ON true
    WHERE jl.tenant_id=t AND jl.company_id=c
  )
  SELECT
    coalesce(sum(CASE WHEN kind='OUTPUT' THEN tax ELSE 0 END),0),
    coalesce(sum(CASE WHEN kind='INPUT' THEN tax ELSE 0 END),0),
    coalesce(sum(CASE WHEN kind='WITHHOLDING' THEN tax ELSE 0 END),0),
    coalesce(sum(CASE WHEN kind='OUTPUT' THEN base ELSE 0 END),0),
    coalesce(sum(CASE WHEN kind='INPUT' THEN base ELSE 0 END),0),
    coalesce((SELECT jsonb_agg(jsonb_build_object('code',q.code,'name',q.name,'kind',q.kind,
        'rate',q.rate::text,'base',q.base::text,'tax',q.tax::text) ORDER BY q.kind,q.code)
      FROM (SELECT code, name, kind, rate, sum(base) AS base, sum(tax) AS tax
            FROM resolved GROUP BY tax_code_id, code, name, kind, rate) q),'[]'::jsonb)
    INTO v_out, v_in, v_wh, v_out_base, v_in_base, v_by_code
    FROM resolved;
  RETURN jsonb_build_object('from',p_from,'to',p_to,
    'output_tax', v_out::text, 'input_tax', v_in::text, 'withholding', v_wh::text,
    'net_payable', (v_out - v_in)::text,
    'output_base', v_out_base::text, 'input_base', v_in_base::text,
    'by_code', v_by_code);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_vat_return(uuid,uuid,date,date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_vat_return(uuid,uuid,date,date) TO authenticated;
