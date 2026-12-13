-- FIN-001: close date and precision gaps in the shared posting primitive.
-- All existing callers supply a journal.post actor and a period date.
CREATE OR REPLACE FUNCTION bmk.post_balanced_journal(
  p_t uuid, p_c uuid, p_b uuid, p_period uuid, p_date date, p_desc text,
  p_actor uuid, p_entity_type text, p_entity_id uuid, p_lines jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_j uuid := gen_random_uuid(); v_start date; v_end date; v_closed boolean;
  v_dec int; v_sd numeric := 0; v_sc numeric := 0; x jsonb;
  v_line int := 0; v_debit numeric; v_credit numeric; v_account uuid;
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
    IF v_account IS NULL OR v_debit::text IN ('NaN','Infinity','-Infinity')
      OR v_credit::text IN ('NaN','Infinity','-Infinity')
      OR v_debit<0 OR v_credit<0 OR (v_debit>0 AND v_credit>0)
      OR (v_debit=0 AND v_credit=0)
      OR v_debit<>round(v_debit,v_dec) OR v_credit<>round(v_credit,v_dec)
      THEN RAISE EXCEPTION 'Invalid journal line or currency precision' USING errcode='22023'; END IF;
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
    INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,cost_center_id,profit_center_id,segment)
      VALUES (p_t,p_c,v_j,v_line,(x->>'account_id')::uuid,coalesce((x->>'debit')::numeric,0),coalesce((x->>'credit')::numeric,0),
        (x->>'cost_center_id')::uuid,(x->>'profit_center_id')::uuid,nullif(x->>'segment',''));
  END LOOP;
  INSERT INTO bmk.audit_events(tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (p_t,p_c,p_b,p_actor,'journal.post',coalesce(p_entity_type,'journal'),coalesce(p_entity_id,v_j),gen_random_uuid(),now());
  RETURN v_j;
END $fn$;
REVOKE ALL ON FUNCTION bmk.post_balanced_journal(uuid,uuid,uuid,uuid,date,text,uuid,text,uuid,jsonb) FROM PUBLIC, anon, authenticated;
