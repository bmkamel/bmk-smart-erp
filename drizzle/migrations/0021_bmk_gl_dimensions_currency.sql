-- ===== 0021 — GL line-item best practices (SAP Universal Journal / ACDOCA model) =====
-- World-class ERPs persist reporting dimensions AND multiple currencies on every GL LINE ITEM, so
-- balances can be reported by any dimension and foreign-currency transactions are captured at source.
-- This migration brings bmk.journal_lines up to that standard — additively and idempotently.
--
--   Dimensions (integrated into the journal entry, not separate ledgers):
--     cost_center_id, profit_center_id, department_id  -> existing bmk masters
--     segment, functional_area                         -> free text dimensions for segment / CoS reporting
--   Multi-currency on the line (SAP 3-currency idea):
--     debit / credit        = FUNCTIONAL amounts (company base currency)   — unchanged, always present
--     txn_currency/txn_rate = the document (transaction) currency + its rate to functional
--     txn_debit / txn_credit= amounts in the document (transaction) currency
--   Group-currency translation for consolidation already happens at report time via bmk.fx_rate /
--   bmk_group_consolidated_tb (0017), so group amounts are not persisted per line.
--
-- Existing balanced-posting, open-period, postable-leaf and SoD rules are unchanged: the functional
-- debit/credit still drive the double-entry balance; the new columns are additive reporting detail.

ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS cost_center_id   uuid;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS profit_center_id uuid;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS department_id    uuid;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS segment          text;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS functional_area  text;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS txn_currency     text;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS txn_rate         numeric;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS txn_debit        numeric;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS txn_credit       numeric;

-- Backfill historical lines as single-currency (document currency = company functional currency).
UPDATE bmk.journal_lines jl SET
  txn_currency = COALESCE(jl.txn_currency, (SELECT co.base_currency FROM bmk.companies co WHERE co.id = jl.company_id)),
  txn_rate     = COALESCE(jl.txn_rate, 1),
  txn_debit    = COALESCE(jl.txn_debit, jl.debit),
  txn_credit   = COALESCE(jl.txn_credit, jl.credit)
WHERE jl.txn_currency IS NULL OR jl.txn_rate IS NULL OR jl.txn_debit IS NULL OR jl.txn_credit IS NULL;

-- Indexes for dimension-based reporting (partial: only rows that carry the dimension).
CREATE INDEX IF NOT EXISTS journal_lines_cost_center_idx
  ON bmk.journal_lines(tenant_id, company_id, cost_center_id) WHERE cost_center_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS journal_lines_profit_center_idx
  ON bmk.journal_lines(tenant_id, company_id, profit_center_id) WHERE profit_center_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS journal_lines_department_idx
  ON bmk.journal_lines(tenant_id, company_id, department_id) WHERE department_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS journal_lines_segment_idx
  ON bmk.journal_lines(tenant_id, company_id, segment) WHERE segment IS NOT NULL;

-- Balances grouped by a chosen dimension, for management / segment reporting (read-only).
-- p_dim in ('cost_center','profit_center','department','segment','functional_area').
CREATE OR REPLACE FUNCTION public.bmk_balances_by_dimension(t uuid, c uuid, p_from date, p_to date, p_dim text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_key text; v_sql text; v_rows jsonb;
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  v_key := CASE p_dim
             WHEN 'cost_center'     THEN 'jl.cost_center_id::text'
             WHEN 'profit_center'   THEN 'jl.profit_center_id::text'
             WHEN 'department'      THEN 'jl.department_id::text'
             WHEN 'segment'         THEN 'jl.segment'
             WHEN 'functional_area' THEN 'jl.functional_area'
             ELSE NULL END;
  IF v_key IS NULL THEN RAISE EXCEPTION 'Invalid dimension %', p_dim USING errcode='22023'; END IF;
  v_sql := format($q$
    SELECT coalesce(jsonb_agg(jsonb_build_object('key', k, 'debit', dr::text, 'credit', cr::text, 'balance', (dr-cr)::text) ORDER BY k), '[]'::jsonb)
    FROM (
      SELECT %s AS k, coalesce(sum(jl.debit),0) AS dr, coalesce(sum(jl.credit),0) AS cr
      FROM bmk.journal_lines jl
      JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.status='POSTED' AND je.entry_date BETWEEN $1 AND $2
      WHERE jl.tenant_id=$3 AND jl.company_id=$4
      GROUP BY %s
    ) g $q$, v_key, v_key);
  EXECUTE v_sql INTO v_rows USING p_from, p_to, t, c;
  RETURN jsonb_build_object('dimension', p_dim, 'from', p_from, 'to', p_to, 'rows', v_rows);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_balances_by_dimension(uuid,uuid,date,date,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_balances_by_dimension(uuid,uuid,date,date,text) TO authenticated;
