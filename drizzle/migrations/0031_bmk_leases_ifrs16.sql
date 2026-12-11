-- ===== 0031 — Leases (IFRS 16, lessee) =====
-- Right-of-use asset + lease liability at PV of lease payments; amortization schedule (interest/principal);
-- straight-line ROU amortization; period posting of interest + amortization to the GL. Additive & idempotent.

CREATE TABLE IF NOT EXISTS bmk.leases (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL, name text NOT NULL, display_code text, lessor text,
  commencement_date date NOT NULL,
  term_months int NOT NULL,
  payment_amount numeric NOT NULL,
  payment_freq_months int NOT NULL DEFAULT 1,
  annual_rate numeric NOT NULL DEFAULT 0,
  rou_asset numeric NOT NULL DEFAULT 0,
  lease_liability numeric NOT NULL DEFAULT 0,
  rou_asset_account_id uuid, lease_liability_account_id uuid,
  interest_expense_account_id uuid, amortization_expense_account_id uuid,
  cost_center_id uuid, profit_center_id uuid, segment text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','TERMINATED')),
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code));
ALTER TABLE bmk.leases ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.lease_schedule (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lease_id uuid NOT NULL, period_no int NOT NULL,
  due_date date NOT NULL,
  opening_liability numeric NOT NULL, payment numeric NOT NULL,
  interest numeric NOT NULL, principal numeric NOT NULL,
  closing_liability numeric NOT NULL, rou_amortization numeric NOT NULL,
  UNIQUE (lease_id, period_no));
ALTER TABLE bmk.lease_schedule ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.lease_postings (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lease_id uuid NOT NULL, period_id uuid NOT NULL, schedule_period_no int,
  journal_id uuid, interest numeric, amortization numeric,
  UNIQUE (lease_id, period_id));
ALTER TABLE bmk.lease_postings ENABLE ROW LEVEL SECURITY;

-- Build PV + amortization schedule for a lease
CREATE OR REPLACE FUNCTION bmk.build_lease_schedule(p_lease uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE l bmk.leases%rowtype; v_n int; v_rate numeric; v_pv numeric := 0; i int; v_open numeric; v_int numeric; v_prin numeric; v_amort numeric; v_due date; v_dec int := 2; BEGIN
  SELECT * INTO l FROM bmk.leases WHERE id=p_lease;
  IF l.id IS NULL THEN RETURN; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency WHERE co.id=l.company_id;
  v_dec := coalesce(v_dec, 2);
  v_n := greatest(ceil(l.term_months::numeric / greatest(l.payment_freq_months,1))::int, 1);
  v_rate := (l.annual_rate/100.0) * (l.payment_freq_months::numeric/12.0);
  -- PV of ordinary annuity (fallback to n*payment when rate=0)
  IF v_rate = 0 THEN v_pv := l.payment_amount * v_n;
  ELSE v_pv := l.payment_amount * (1 - power(1+v_rate, -v_n)) / v_rate; END IF;
  v_pv := round(v_pv, v_dec);
  UPDATE bmk.leases SET rou_asset = v_pv, lease_liability = v_pv WHERE id=p_lease;
  DELETE FROM bmk.lease_schedule WHERE lease_id=p_lease;
  v_amort := round(v_pv / v_n, v_dec);
  v_open := v_pv;
  FOR i IN 1..v_n LOOP
    v_due := l.commencement_date + ((i) * l.payment_freq_months || ' months')::interval;
    v_int := round(v_open * v_rate, v_dec);
    v_prin := l.payment_amount - v_int;
    IF i = v_n THEN v_prin := v_open; v_int := l.payment_amount - v_prin; END IF; -- true-up last period
    INSERT INTO bmk.lease_schedule(tenant_id,company_id,lease_id,period_no,due_date,opening_liability,payment,interest,principal,closing_liability,rou_amortization)
      VALUES (l.tenant_id,l.company_id,p_lease,i,v_due::date,v_open,l.payment_amount,v_int,v_prin, greatest(v_open - v_prin,0), CASE WHEN i=v_n THEN v_pv-(v_amort*(v_n-1)) ELSE v_amort END);
    v_open := greatest(v_open - v_prin, 0);
  END LOOP;
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_save_lease(t uuid, c uuid, p_id uuid, p_code text, p_name text, p_name_ar text, p_name_en text, p_lessor text, p_commence date, p_term_months int, p_payment numeric, p_freq_months int, p_annual_rate numeric, p_rou_acct uuid, p_liab_acct uuid, p_int_acct uuid, p_amort_acct uuid, p_cost_center uuid, p_profit_center uuid, p_segment text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_id uuid; v_disp text; BEGIN
  IF v_actor IS NULL AND NOT bmk.can_admin_company(auth.uid(),t,c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_id IS NULL THEN
    INSERT INTO bmk.leases(tenant_id,company_id,code,name,lessor,commencement_date,term_months,payment_amount,payment_freq_months,annual_rate,rou_asset_account_id,lease_liability_account_id,interest_expense_account_id,amortization_expense_account_id,cost_center_id,profit_center_id,segment,created_by)
      VALUES (t,c,p_code,coalesce(nullif(p_name,''),coalesce(nullif(p_name_en,''),p_code)),nullif(p_lessor,''),p_commence,p_term_months,p_payment,coalesce(nullif(p_freq_months,0),1),coalesce(p_annual_rate,0),p_rou_acct,p_liab_acct,p_int_acct,p_amort_acct,p_cost_center,p_profit_center,nullif(p_segment,''),v_actor) RETURNING id INTO v_id;
    v_disp := bmk.next_display_code(t,c,'lease'); IF v_disp IS NOT NULL THEN UPDATE bmk.leases SET display_code=v_disp WHERE id=v_id; END IF;
  ELSE
    UPDATE bmk.leases SET code=p_code,name=coalesce(nullif(p_name,''),name),lessor=nullif(p_lessor,''),commencement_date=p_commence,term_months=p_term_months,payment_amount=p_payment,payment_freq_months=coalesce(nullif(p_freq_months,0),1),annual_rate=coalesce(p_annual_rate,0),rou_asset_account_id=p_rou_acct,lease_liability_account_id=p_liab_acct,interest_expense_account_id=p_int_acct,amortization_expense_account_id=p_amort_acct,cost_center_id=p_cost_center,profit_center_id=p_profit_center,segment=nullif(p_segment,'') WHERE id=p_id AND tenant_id=t AND company_id=c AND status='ACTIVE' RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Lease not found or not editable' USING errcode='42501'; END IF;
  END IF;
  PERFORM bmk.set_translations(t,'lease',v_id,'name', jsonb_strip_nulls(jsonb_build_object('ar',nullif(p_name_ar,''),'en',nullif(p_name_en,''))));
  PERFORM bmk.build_lease_schedule(v_id);
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_lease(uuid,uuid,uuid,text,text,text,text,text,date,int,numeric,int,numeric,uuid,uuid,uuid,uuid,uuid,uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_lease(uuid,uuid,uuid,text,text,text,text,text,date,int,numeric,int,numeric,uuid,uuid,uuid,uuid,uuid,uuid,text) TO authenticated;

-- Post the next unposted schedule period. IFRS 16 lessee entry:
--   Dr Interest expense (interest) ; Dr Lease liability (principal) ; Cr Cash/Bank (payment=interest+principal)
--   Dr Amortization expense (rou_amortization) ; Cr ROU asset (rou_amortization)
CREATE OR REPLACE FUNCTION public.bmk_post_lease_period(t uuid, c uuid, p_lease uuid, p_period_id uuid, p_cash_account uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post'); l bmk.leases%rowtype; v_end date; s bmk.lease_schedule%rowtype; v_j uuid := gen_random_uuid(); v_line int := 0; BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  SELECT * INTO l FROM bmk.leases WHERE id=p_lease AND tenant_id=t AND company_id=c AND status='ACTIVE';
  IF l.id IS NULL THEN RAISE EXCEPTION 'Lease not found' USING errcode='22023'; END IF;
  SELECT ends_on INTO v_end FROM bmk.fiscal_periods WHERE id=p_period_id AND tenant_id=t AND company_id=c AND is_open;
  IF v_end IS NULL THEN RAISE EXCEPTION 'Open period not found' USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.lease_postings WHERE lease_id=p_lease AND period_id=p_period_id) THEN RAISE EXCEPTION 'Period already posted for this lease' USING errcode='22023'; END IF;
  SELECT * INTO s FROM bmk.lease_schedule ls WHERE ls.lease_id=p_lease AND NOT EXISTS (SELECT 1 FROM bmk.lease_postings lp WHERE lp.lease_id=p_lease AND lp.schedule_period_no=ls.period_no) ORDER BY ls.period_no LIMIT 1;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Lease fully posted' USING errcode='22023'; END IF;
  INSERT INTO bmk.journal_entries(tenant_id,company_id,id,branch_id,period_id,entry_date,description,created_by,created_at,status,request_key,approved_by,posted_by,posted_at)
    VALUES (t,c,v_j,NULL,p_period_id,v_end,'Lease '||l.code||' period '||s.period_no,v_actor,now(),'POSTED',gen_random_uuid(),v_actor,v_actor,now());
  -- Dr interest expense
  IF s.interest > 0 AND l.interest_expense_account_id IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,l.interest_expense_account_id,s.interest,0,l.cost_center_id,l.profit_center_id,l.segment); END IF;
  -- Dr lease liability (principal reduction)
  IF s.principal <> 0 AND l.lease_liability_account_id IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,l.lease_liability_account_id, CASE WHEN s.principal>0 THEN s.principal ELSE 0 END, CASE WHEN s.principal<0 THEN -s.principal ELSE 0 END, l.cost_center_id,l.profit_center_id,l.segment); END IF;
  -- Cr cash/bank (payment)
  IF s.payment > 0 AND p_cash_account IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,p_cash_account,0,s.payment,l.cost_center_id,l.profit_center_id,l.segment); END IF;
  -- Dr amortization expense / Cr ROU asset
  IF s.rou_amortization > 0 AND l.amortization_expense_account_id IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,l.amortization_expense_account_id,s.rou_amortization,0,l.cost_center_id,l.profit_center_id,l.segment); END IF;
  IF s.rou_amortization > 0 AND l.rou_asset_account_id IS NOT NULL THEN v_line:=v_line+1; INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment) VALUES (t,c,v_j,v_line,l.rou_asset_account_id,0,s.rou_amortization,l.cost_center_id,l.profit_center_id,l.segment); END IF;
  INSERT INTO bmk.lease_postings(tenant_id,company_id,lease_id,period_id,schedule_period_no,journal_id,interest,amortization) VALUES (t,c,p_lease,p_period_id,s.period_no,v_j,s.interest,s.rou_amortization);
  RETURN jsonb_build_object('period_no', s.period_no, 'interest', s.interest::text, 'principal', s.principal::text, 'amortization', s.rou_amortization::text, 'journal_id', v_j);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_post_lease_period(uuid,uuid,uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_post_lease_period(uuid,uuid,uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_leases_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'leases', coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'code',l.code,'display_code',l.display_code,'name',l.name,'lessor',l.lessor,'commencement_date',l.commencement_date,'term_months',l.term_months,'payment_amount',l.payment_amount::text,'annual_rate',l.annual_rate::text,'rou_asset',l.rou_asset::text,'lease_liability',l.lease_liability::text,'status',l.status,'posted_periods',(SELECT count(*) FROM bmk.lease_postings p WHERE p.lease_id=l.id),'total_periods',(SELECT count(*) FROM bmk.lease_schedule sc WHERE sc.lease_id=l.id)) ORDER BY l.code) FROM bmk.leases l WHERE l.tenant_id=t AND l.company_id=c), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_leases_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_leases_workspace(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_lease_schedule(t uuid, c uuid, p_lease uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('period_no',s.period_no,'due_date',s.due_date,'opening_liability',s.opening_liability::text,'payment',s.payment::text,'interest',s.interest::text,'principal',s.principal::text,'closing_liability',s.closing_liability::text,'rou_amortization',s.rou_amortization::text) ORDER BY s.period_no) FROM bmk.lease_schedule s WHERE s.lease_id=p_lease AND s.tenant_id=t AND s.company_id=c), '[]'::jsonb);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_lease_schedule(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_lease_schedule(uuid,uuid,uuid) TO authenticated;
