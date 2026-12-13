-- Advanced multi-currency: exchange-rate maintenance + FX revaluation of a foreign-currency
-- monetary balance (IAS 21). Posts the unrealized difference between an old and a new rate to an
-- FX gain or loss account, balanced against the monetary account. Rates feed consolidation (0017).

INSERT INTO bmk.permissions(code) VALUES ('fx.manage') ON CONFLICT (code) DO NOTHING;
INSERT INTO bmk.role_permissions(role_code,permission_code) VALUES
  ('company_admin','fx.manage'),('system_admin','fx.manage') ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.bmk_save_exchange_rate(t uuid, c uuid, p_from text, p_to text, p_date date, p_rate numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'fx.manage'); v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_from = p_to THEN RAISE EXCEPTION 'from and to must differ' USING errcode='22023'; END IF;
  IF p_rate <= 0 THEN RAISE EXCEPTION 'rate must be positive' USING errcode='22023'; END IF;
  INSERT INTO bmk.exchange_rates(tenant_id,company_id,id,from_code,to_code,rate_date,rate)
    VALUES (t,c,gen_random_uuid(),upper(p_from),upper(p_to),p_date,p_rate)
    ON CONFLICT (company_id,from_code,to_code,rate_date) DO UPDATE SET rate=excluded.rate RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_exchange_rate(uuid,uuid,text,text,date,numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_exchange_rate(uuid,uuid,text,text,date,numeric) TO authenticated;

-- Revalue a foreign-currency monetary balance. Unrealized diff = foreign_amount * (new_rate - old_rate),
-- expressed in functional currency; a gain is credited to p_gain_account (Dr monetary), a loss debited
-- to p_loss_account (Cr monetary). Posts one balanced journal in an open period.
CREATE OR REPLACE FUNCTION public.bmk_fx_revalue(t uuid, c uuid, b uuid, p_monetary_account uuid, p_foreign_amount numeric,
  p_old_rate numeric, p_new_rate numeric, p_as_of date, p_gain_account uuid, p_loss_account uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,b,'journal.post'); v_period uuid; v_diff numeric; v_j uuid; v_pl uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT id INTO v_period FROM bmk.fiscal_periods WHERE tenant_id=t AND company_id=c AND is_open AND p_as_of BETWEEN starts_on AND ends_on ORDER BY starts_on DESC LIMIT 1;
  IF v_period IS NULL THEN RAISE EXCEPTION 'No open period' USING errcode='22023'; END IF;
  v_diff := round(coalesce(p_foreign_amount,0) * (p_new_rate - p_old_rate), 4);
  IF v_diff = 0 THEN RETURN jsonb_build_object('diff','0','journal',NULL); END IF;
  v_pl := CASE WHEN v_diff > 0 THEN p_gain_account ELSE p_loss_account END;
  IF v_pl IS NULL OR NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=v_pl AND tenant_id=t AND company_id=c) THEN
    RAISE EXCEPTION 'Gain/Loss account required' USING errcode='22023'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,gen_random_uuid(),b,v_period,p_as_of,'FX revaluation',v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now()) RETURNING id INTO v_j;
  IF v_diff > 0 THEN   -- gain: Dr monetary / Cr gain
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,p_monetary_account,v_diff,0),(t,c,v_j,2,v_pl,0,v_diff);
  ELSE                 -- loss: Dr loss / Cr monetary
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES
      (t,c,v_j,1,v_pl,-v_diff,0),(t,c,v_j,2,p_monetary_account,0,-v_diff);
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,b,v_actor,'fx.revalue','journal_entry',v_j,gen_random_uuid(),now());
  RETURN jsonb_build_object('diff',v_diff::text,'journal',v_j);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_fx_revalue(uuid,uuid,uuid,uuid,numeric,numeric,numeric,date,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_fx_revalue(uuid,uuid,uuid,uuid,numeric,numeric,numeric,date,uuid,uuid) TO authenticated;
