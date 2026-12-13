-- 0048 — CGP-FIN-FX-001: controlled period-end cash FX revaluation (first IAS 21 slice).
-- Scope: company-wide, dedicated foreign-currency cash/bank GL, primary ledger only.
-- Deliberately rejects open-item-managed accounts, incomplete/mixed source currencies and
-- non-leading-ledger transactions. AR/AP item valuation, reversals and IAS 7 presentation follow.
-- Existing legacy FX RPC is unchanged until coordinated cutover; this is not a production release.

CREATE TABLE IF NOT EXISTS bmk.fx_revaluation_runs (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, display_code text NOT NULL,
  cash_account_id uuid NOT NULL, account_id uuid NOT NULL,
  currency text NOT NULL, as_of date NOT NULL, period_id uuid NOT NULL,
  gain_account_id uuid NOT NULL, loss_account_id uuid NOT NULL,
  snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED','APPROVED','POSTED','CANCELLED')),
  prepared_by uuid NOT NULL, prepared_at timestamptz NOT NULL DEFAULT now(),
  approved_by uuid, approved_at timestamptz,
  posted_by uuid, posted_at timestamptz, journal_id uuid UNIQUE,
  cancelled_by uuid, cancelled_at timestamptz, cancel_reason text,
  UNIQUE (company_id,code)
);
ALTER TABLE bmk.fx_revaluation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON bmk.fx_revaluation_runs FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS fx_revaluation_active_date_uq
  ON bmk.fx_revaluation_runs(tenant_id,company_id,account_id,as_of) WHERE status <> 'CANCELLED';

-- Private, not executable by API roles. Source balances come from posted GL, never client amounts.
CREATE OR REPLACE FUNCTION bmk.fx_cash_snapshot(
  p_t uuid,p_c uuid,p_cash uuid,p_date date,p_gain uuid,p_loss uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_cash bmk.cash_accounts%ROWTYPE; v_account uuid; v_currency text; v_base text; v_dec int;
  v_period uuid; v_rate numeric; v_foreign numeric; v_carry numeric; v_target numeric;
  v_invalid bigint; v_count bigint; v_leading uuid;
BEGIN
  SELECT co.base_currency, coalesce(cur.decimals,2) INTO v_base,v_dec
    FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency
    WHERE co.tenant_id=p_t AND co.id=p_c;
  IF v_base IS NULL OR p_date IS NULL THEN RAISE EXCEPTION 'Company, base currency and reporting date required' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_cash FROM bmk.cash_accounts ca WHERE ca.tenant_id=p_t AND ca.company_id=p_c AND ca.id=p_cash AND ca.active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cash account not found or inactive' USING ERRCODE='22023'; END IF;
  v_currency:=upper(v_cash.currency); v_account:=v_cash.gl_account_id;
  IF v_currency IS NULL OR v_currency=v_base OR NOT EXISTS (SELECT 1 FROM bmk.currencies cur WHERE cur.code=v_currency AND cur.active)
  THEN RAISE EXCEPTION 'A valid foreign currency is required' USING ERRCODE='22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c AND a.id=v_account
      AND a.active AND a.is_postable AND a.account_category IN ('ASSET','LIABILITY') AND NOT a.open_item_managed)
  THEN RAISE EXCEPTION 'Dedicated active, postable, non-open-item monetary GL required' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.cash_accounts ca WHERE ca.tenant_id=p_t AND ca.company_id=p_c AND ca.gl_account_id=v_account AND ca.id<>p_cash)
  THEN RAISE EXCEPTION 'Cash GL is not dedicated to this cash account' USING ERRCODE='22023'; END IF;
  IF p_gain IS NULL OR p_loss IS NULL OR p_gain=p_loss OR p_gain=v_account OR p_loss=v_account
    OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c AND a.id=p_gain
          AND a.active AND a.is_postable AND a.account_category='REVENUE' AND NOT a.open_item_managed)
    OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts a WHERE a.tenant_id=p_t AND a.company_id=p_c AND a.id=p_loss
          AND a.active AND a.is_postable AND a.account_category='EXPENSE' AND NOT a.open_item_managed)
  THEN RAISE EXCEPTION 'Distinct active gain/revenue and loss/expense accounts required' USING ERRCODE='22023'; END IF;
  SELECT fp.id INTO v_period FROM bmk.fiscal_periods fp
    JOIN bmk.fiscal_years fy ON fy.id=fp.fiscal_year_id AND fy.tenant_id=fp.tenant_id AND fy.company_id=fp.company_id
    WHERE fp.tenant_id=p_t AND fp.company_id=p_c AND fp.is_open AND NOT fy.closed
      AND fp.ends_on=p_date AND p_date>=fp.starts_on
    ORDER BY fp.starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'Reporting date must be the end of an open fiscal period' USING ERRCODE='22023'; END IF;
  SELECT er.rate INTO v_rate FROM bmk.exchange_rates er
    WHERE er.tenant_id=p_t AND er.company_id=p_c AND er.from_code=v_currency AND er.to_code=v_base AND er.rate_date=p_date;
  IF v_rate IS NULL OR v_rate<=0 OR v_rate::text IN ('NaN','Infinity','-Infinity')
  THEN RAISE EXCEPTION 'Valid direct closing rate for reporting date required' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.fx_revaluation_runs rr WHERE rr.tenant_id=p_t AND rr.company_id=p_c
      AND rr.account_id=v_account AND rr.status='POSTED' AND rr.as_of>p_date)
  THEN RAISE EXCEPTION 'Later revaluation exists; backdated revaluation is blocked' USING ERRCODE='22023'; END IF;
  v_leading:=bmk.leading_ledger(p_t,p_c);
  SELECT count(*),
    count(*) FILTER (WHERE
      (je.ledger_id IS NOT NULL AND je.ledger_id IS DISTINCT FROM v_leading)
      OR jl.debit IS NULL OR jl.credit IS NULL
      OR jl.debit::text IN ('NaN','Infinity','-Infinity') OR jl.credit::text IN ('NaN','Infinity','-Infinity')
      OR jl.debit<0 OR jl.credit<0 OR (jl.debit>0 AND jl.credit>0)
      OR (rr.id IS NULL AND (jl.txn_currency IS DISTINCT FROM v_currency OR jl.txn_debit IS NULL OR jl.txn_credit IS NULL
          OR jl.txn_rate IS NULL OR jl.txn_rate<=0 OR jl.txn_rate::text IN ('NaN','Infinity','-Infinity')
          OR jl.txn_debit::text IN ('NaN','Infinity','-Infinity') OR jl.txn_credit::text IN ('NaN','Infinity','-Infinity')
          OR jl.txn_debit<0 OR jl.txn_credit<0 OR (jl.txn_debit>0 AND jl.txn_credit>0)))),
    coalesce(sum(jl.txn_debit-jl.txn_credit) FILTER (WHERE rr.id IS NULL),0),
    coalesce(sum(jl.debit-jl.credit),0)
    INTO v_count,v_invalid,v_foreign,v_carry
    FROM bmk.journal_lines jl
    JOIN bmk.journal_entries je ON je.id=jl.journal_id AND je.tenant_id=jl.tenant_id AND je.company_id=jl.company_id
    LEFT JOIN bmk.fx_revaluation_runs rr ON rr.journal_id=je.id AND rr.tenant_id=p_t AND rr.company_id=p_c AND rr.account_id=v_account AND rr.status='POSTED'
    WHERE jl.tenant_id=p_t AND jl.company_id=p_c AND jl.account_id=v_account AND je.status='POSTED' AND je.entry_date<=p_date;
  IF v_count=0 OR v_invalid>0 THEN RAISE EXCEPTION 'No valid exposure or incomplete, mixed-currency or non-leading source lines' USING ERRCODE='22023'; END IF;
  IF v_carry<>round(v_carry,v_dec) THEN RAISE EXCEPTION 'Carrying amount exceeds functional currency precision' USING ERRCODE='22023'; END IF;
  v_target:=round(v_foreign*v_rate,v_dec);
  RETURN jsonb_build_object('account_id',v_account,'currency',v_currency,'base_currency',v_base,'period_id',v_period,
    'rate',v_rate,'foreign_balance',v_foreign,'carrying_amount',v_carry,'target_amount',v_target,
    'difference',v_target-v_carry,'source_line_count',v_count,'currency_decimals',v_dec);
END $fn$;
REVOKE ALL ON FUNCTION bmk.fx_cash_snapshot(uuid,uuid,uuid,date,uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_prepare_fx_revaluation(
  t uuid,c uuid,p_cash_account uuid,p_as_of date,p_gain_account uuid,p_loss_account uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make'); v_id uuid:=gen_random_uuid(); v_snapshot jsonb; v_code text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'FX preparation denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  PERFORM 1 FROM bmk.companies co WHERE co.tenant_id=t AND co.id=c FOR UPDATE;
  v_snapshot:=bmk.fx_cash_snapshot(t,c,p_cash_account,p_as_of,p_gain_account,p_loss_account);
  v_code:='FX-'||v_id::text;
  INSERT INTO bmk.fx_revaluation_runs(tenant_id,company_id,id,code,display_code,cash_account_id,account_id,currency,as_of,period_id,
    gain_account_id,loss_account_id,snapshot,prepared_by)
  VALUES(t,c,v_id,v_code,coalesce(bmk.next_display_code(t,c,'fx_revaluation'),v_code),p_cash_account,
    (v_snapshot->>'account_id')::uuid,v_snapshot->>'currency',p_as_of,(v_snapshot->>'period_id')::uuid,p_gain_account,p_loss_account,v_snapshot,v_actor);
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'fx.prepare','fx_revaluation',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_prepare_fx_revaluation(uuid,uuid,uuid,date,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_prepare_fx_revaluation(uuid,uuid,uuid,date,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_fx_revaluation_action(t uuid,c uuid,p_run uuid,p_action text,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE r bmk.fx_revaluation_runs%ROWTYPE; v_actor uuid; v_snapshot jsonb; v_permission text; v_diff numeric; v_j uuid; v_lines jsonb;
BEGIN
  v_permission:=CASE p_action WHEN 'approve' THEN 'journal.check' WHEN 'post' THEN 'journal.post' WHEN 'cancel' THEN 'journal.make' END;
  IF v_permission IS NULL THEN RAISE EXCEPTION 'Invalid FX action' USING ERRCODE='22023'; END IF;
  v_actor:=bmk.journal_actor(t,c,NULL,v_permission);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'FX action denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  PERFORM 1 FROM bmk.companies co WHERE co.tenant_id=t AND co.id=c FOR UPDATE;
  SELECT * INTO r FROM bmk.fx_revaluation_runs rr WHERE rr.tenant_id=t AND rr.company_id=c AND rr.id=p_run FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FX run not found' USING ERRCODE='42501'; END IF;
  IF p_action='cancel' THEN
    IF r.status NOT IN ('SUBMITTED','APPROVED') OR r.prepared_by<>v_actor OR nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Only the preparer may cancel an unposted run with a reason' USING ERRCODE='42501'; END IF;
    UPDATE bmk.fx_revaluation_runs SET status='CANCELLED',cancelled_by=v_actor,cancelled_at=now(),cancel_reason=p_reason WHERE id=r.id;
  ELSIF p_action='approve' THEN
    IF r.status<>'SUBMITTED' OR r.prepared_by=v_actor THEN RAISE EXCEPTION 'Independent approval of a submitted run required' USING ERRCODE='42501'; END IF;
    v_snapshot:=bmk.fx_cash_snapshot(t,c,r.cash_account_id,r.as_of,r.gain_account_id,r.loss_account_id);
    IF v_snapshot IS DISTINCT FROM r.snapshot THEN RAISE EXCEPTION 'Exposure or rate changed; cancel and prepare again' USING ERRCODE='22023'; END IF;
    UPDATE bmk.fx_revaluation_runs SET status='APPROVED',approved_by=v_actor,approved_at=now() WHERE id=r.id;
  ELSE
    IF r.status='POSTED' AND r.posted_by=v_actor THEN RETURN jsonb_build_object('status','POSTED','journal_id',r.journal_id,'difference',r.snapshot->>'difference'); END IF;
    IF r.status<>'APPROVED' OR r.prepared_by=v_actor OR r.approved_by=v_actor OR r.approved_by IS NULL
      THEN RAISE EXCEPTION 'Independent poster and approved run required' USING ERRCODE='42501'; END IF;
    PERFORM 1 FROM bmk.fiscal_periods fp WHERE fp.tenant_id=t AND fp.company_id=c AND fp.id=r.period_id AND fp.is_open FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Period no longer open' USING ERRCODE='22023'; END IF;
    v_snapshot:=bmk.fx_cash_snapshot(t,c,r.cash_account_id,r.as_of,r.gain_account_id,r.loss_account_id);
    IF v_snapshot IS DISTINCT FROM r.snapshot THEN RAISE EXCEPTION 'Exposure or rate changed; cancel and prepare again' USING ERRCODE='22023'; END IF;
    v_diff:=(r.snapshot->>'difference')::numeric;
    IF v_diff<>0 THEN
      v_lines:=jsonb_build_array(
        jsonb_build_object('account_id',r.account_id,'debit',greatest(v_diff,0),'credit',greatest(-v_diff,0)),
        jsonb_build_object('account_id',CASE WHEN v_diff>0 THEN r.gain_account_id ELSE r.loss_account_id END,
          'debit',greatest(-v_diff,0),'credit',greatest(v_diff,0)));
      v_j:=bmk.post_balanced_journal(t,c,NULL,r.period_id,r.as_of,'FX revaluation '||r.code,v_actor,'fx_revaluation',r.id,v_lines);
    END IF;
    UPDATE bmk.fx_revaluation_runs SET status='POSTED',posted_by=v_actor,posted_at=now(),journal_id=v_j WHERE id=r.id;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'fx.'||p_action,'fx_revaluation',r.id,gen_random_uuid(),now());
  SELECT * INTO r FROM bmk.fx_revaluation_runs rr WHERE rr.id=p_run AND rr.tenant_id=t AND rr.company_id=c;
  RETURN jsonb_build_object('status',r.status,'journal_id',r.journal_id,'difference',r.snapshot->>'difference');
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_fx_revaluation_action(uuid,uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_fx_revaluation_action(uuid,uuid,uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_fx_revaluation_workspace(t uuid,c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF coalesce(bmk.journal_actor(t,c,NULL,'ledger.read'),bmk.journal_actor(t,c,NULL,'journal.make'),
    bmk.journal_actor(t,c,NULL,'journal.check'),bmk.journal_actor(t,c,NULL,'journal.post')) IS NULL
  THEN RAISE EXCEPTION 'FX access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  RETURN jsonb_build_object('runs',coalesce((SELECT jsonb_agg(jsonb_build_object(
    'id',r.id,'code',r.code,'display_code',r.display_code,'cash_account_id',r.cash_account_id,
    'account_id',r.account_id,'currency',r.currency,'as_of',r.as_of,'period_id',r.period_id,'status',r.status,
    'rate',r.snapshot->>'rate','foreign_balance',r.snapshot->>'foreign_balance','carrying_amount',r.snapshot->>'carrying_amount',
    'target_amount',r.snapshot->>'target_amount','difference',r.snapshot->>'difference','journal_id',r.journal_id,
    'prepared_by',r.prepared_by,'approved_by',r.approved_by,'posted_by',r.posted_by) ORDER BY r.as_of DESC,r.prepared_at DESC)
    FROM bmk.fx_revaluation_runs r WHERE r.tenant_id=t AND r.company_id=c),'[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_fx_revaluation_workspace(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_fx_revaluation_workspace(uuid,uuid) TO authenticated;
