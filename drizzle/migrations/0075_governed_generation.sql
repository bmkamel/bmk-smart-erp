-- 0075 — Server-generated governed depreciation & recurring requests.
-- Defect fixed: legacy direct posters (bmk_run_depreciation / bmk_run_recurring)
-- were revoked in 0060, leaving only a generic manual-line governed inbox:
-- depreciation amounts and recurring templates had to be retyped by hand, with
-- no link back to the asset register / template, so accumulated depreciation
-- and next_run never advanced. These RPCs compute lines server-side from the
-- register/template, submit them through the governed path (maker/checker/
-- poster, or atomic direct post under the company's explicit 0073 policy),
-- prevent duplicate generation per period, and apply register side effects
-- (depreciation_runs + accumulated depreciation, recurring_runs + next_run)
-- only when the request actually posts. Additive only; merging does not apply
-- live — owner-approved Lovable managed path only.

ALTER TABLE bmk.governed_posting_requests
  ADD COLUMN IF NOT EXISTS source_type text,
  ADD COLUMN IF NOT EXISTS source_id uuid,
  ADD COLUMN IF NOT EXISTS source_payload jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS governed_posting_source_uidx
  ON bmk.governed_posting_requests (tenant_id, company_id, source_type, source_id, period_id)
  WHERE source_type IS NOT NULL AND status IN ('SUBMITTED','APPROVED','POSTED');

-- Apply register side effects exactly once, at posting time.
CREATE OR REPLACE FUNCTION bmk.apply_governed_source(p_t uuid, p_c uuid, p_request uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE r bmk.governed_posting_requests%ROWTYPE; x jsonb; v_inserted uuid; v_freq text;
BEGIN
  SELECT * INTO r FROM bmk.governed_posting_requests
   WHERE tenant_id=p_t AND company_id=p_c AND id=p_request FOR UPDATE;
  IF NOT FOUND OR r.source_type IS NULL OR r.status<>'POSTED' THEN RETURN; END IF;
  IF r.source_type='depreciation_run' THEN
    FOR x IN SELECT * FROM jsonb_array_elements(coalesce(r.source_payload->'assets','[]'::jsonb)) LOOP
      INSERT INTO bmk.depreciation_runs(tenant_id,company_id,asset_id,period_id,run_date,amount,journal_id)
      VALUES(p_t,p_c,(x->>'asset_id')::uuid,r.period_id,r.posting_date,(x->>'amount')::numeric,r.journal_id)
      ON CONFLICT (asset_id, period_id) DO NOTHING RETURNING id INTO v_inserted;
      IF v_inserted IS NOT NULL THEN
        UPDATE bmk.fixed_assets
           SET accumulated_depreciation=accumulated_depreciation+(x->>'amount')::numeric,
               status=CASE WHEN cost-salvage_value-(accumulated_depreciation+(x->>'amount')::numeric)<=0
                           THEN 'FULLY_DEPRECIATED' ELSE status END
         WHERE tenant_id=p_t AND company_id=p_c AND id=(x->>'asset_id')::uuid;
      END IF;
      v_inserted:=NULL;
    END LOOP;
  ELSIF r.source_type='recurring_template' THEN
    INSERT INTO bmk.recurring_runs(tenant_id,company_id,recurring_id,period_id,run_date,journal_id)
    VALUES(p_t,p_c,r.source_id,r.period_id,r.posting_date,r.journal_id)
    ON CONFLICT (recurring_id, period_id) DO NOTHING RETURNING id INTO v_inserted;
    IF v_inserted IS NOT NULL THEN
      SELECT frequency INTO v_freq FROM bmk.recurring_journals
       WHERE tenant_id=p_t AND company_id=p_c AND id=r.source_id;
      UPDATE bmk.recurring_journals
         SET next_run=coalesce(next_run,r.posting_date)
           + (CASE v_freq WHEN 'QUARTERLY' THEN interval '3 months'
                          WHEN 'YEARLY' THEN interval '1 year'
                          ELSE interval '1 month' END)
       WHERE tenant_id=p_t AND company_id=p_c AND id=r.source_id;
    END IF;
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION bmk.apply_governed_source(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_generate_depreciation_request(t uuid, c uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make');
        v_pend date; v_dec int; a record; v_amt numeric; v_remaining numeric;
        v_lines jsonb:='[]'::jsonb; v_assets jsonb:='[]'::jsonb; v_total numeric:=0;
        v_existing uuid; v_result jsonb; v_request uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Maker access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  PERFORM bmk.require_module(t,c,'fixed_assets');
  SELECT f.ends_on INTO v_pend FROM bmk.fiscal_periods f
    JOIN bmk.fiscal_years y ON (y.tenant_id,y.company_id,y.id)=(f.tenant_id,f.company_id,f.fiscal_year_id)
   WHERE f.tenant_id=t AND f.company_id=c AND f.id=p_period_id AND f.is_open AND NOT y.closed;
  IF v_pend IS NULL THEN RAISE EXCEPTION 'Open fiscal period required' USING ERRCODE='22023'; END IF;
  SELECT id INTO v_existing FROM bmk.governed_posting_requests
   WHERE tenant_id=t AND company_id=c AND source_type='depreciation_run'
     AND source_id=p_period_id AND period_id=p_period_id
     AND status IN ('SUBMITTED','APPROVED','POSTED');
  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'Depreciation already generated for this period' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co
    LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency
   WHERE co.tenant_id=t AND co.id=c;
  FOR a IN
    SELECT fa.*, ac.depr_expense_account_id AS exp_acct, ac.accum_depr_account_id AS accum_acct
      FROM bmk.fixed_assets fa
      JOIN bmk.asset_categories ac
        ON ac.tenant_id=fa.tenant_id AND ac.company_id=fa.company_id AND ac.id=fa.category_id
     WHERE fa.tenant_id=t AND fa.company_id=c AND fa.status='ACTIVE'
       AND fa.acquisition_date<=v_pend
       AND ac.depr_expense_account_id IS NOT NULL AND ac.accum_depr_account_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM bmk.depreciation_runs dr
                        WHERE dr.asset_id=fa.id AND dr.period_id=p_period_id)
     ORDER BY fa.code
     FOR UPDATE OF fa
  LOOP
    v_remaining:=a.cost-a.salvage_value-a.accumulated_depreciation;
    IF v_remaining<=0 THEN CONTINUE; END IF;
    IF a.method='DECLINING' THEN
      v_amt:=round((a.cost-a.accumulated_depreciation)*(2.0/greatest(a.useful_life_months,1)),v_dec);
    ELSE
      v_amt:=round((a.cost-a.salvage_value)/greatest(a.useful_life_months,1),v_dec);
    END IF;
    v_amt:=least(v_amt,v_remaining);
    IF v_amt<=0 THEN CONTINUE; END IF;
    v_lines:=v_lines
      || jsonb_build_object('account_id',a.exp_acct,'debit',v_amt,'credit',0,
           'cost_center_id',a.cost_center_id,'profit_center_id',a.profit_center_id,'segment',a.segment)
      || jsonb_build_object('account_id',a.accum_acct,'debit',0,'credit',v_amt,
           'cost_center_id',a.cost_center_id,'profit_center_id',a.profit_center_id,'segment',a.segment);
    v_assets:=v_assets||jsonb_build_object('asset_id',a.id,'code',a.code,'amount',v_amt::text);
    v_total:=v_total+v_amt;
  END LOOP;
  IF jsonb_array_length(v_assets)=0 THEN
    RAISE EXCEPTION 'No depreciable assets for this period' USING ERRCODE='22023';
  END IF;
  v_result:=public.bmk_request_governed_posting(t,c,'depreciation',p_period_id,v_pend,
    'Depreciation '||v_pend::text,v_lines);
  v_request:=(v_result->>'request_id')::uuid;
  UPDATE bmk.governed_posting_requests
     SET source_type='depreciation_run',source_id=p_period_id,
         source_payload=jsonb_build_object('assets',v_assets,'total',v_total::text)
   WHERE id=v_request;
  IF v_result->>'status'='POSTED' THEN
    PERFORM bmk.apply_governed_source(t,c,v_request);
  END IF;
  RETURN v_result||jsonb_build_object('assets',jsonb_array_length(v_assets),'total',v_total::text);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_generate_depreciation_request(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_generate_depreciation_request(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_generate_recurring_request(
  t uuid, c uuid, p_recurring uuid, p_period_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make');
        r bmk.recurring_journals%ROWTYPE; v_pend date; v_existing uuid;
        v_result jsonb; v_request uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Maker access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO r FROM bmk.recurring_journals
   WHERE tenant_id=t AND company_id=c AND id=p_recurring AND active FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active recurring template not found' USING ERRCODE='22023'; END IF;
  IF r.template IS NULL OR jsonb_typeof(r.template)<>'array' OR jsonb_array_length(r.template)<2 THEN
    RAISE EXCEPTION 'Recurring template needs at least two lines' USING ERRCODE='22023';
  END IF;
  SELECT f.ends_on INTO v_pend FROM bmk.fiscal_periods f
    JOIN bmk.fiscal_years y ON (y.tenant_id,y.company_id,y.id)=(f.tenant_id,f.company_id,f.fiscal_year_id)
   WHERE f.tenant_id=t AND f.company_id=c AND f.id=p_period_id AND f.is_open AND NOT y.closed;
  IF v_pend IS NULL THEN RAISE EXCEPTION 'Open fiscal period required' USING ERRCODE='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.recurring_runs
              WHERE recurring_id=p_recurring AND period_id=p_period_id) THEN
    RAISE EXCEPTION 'Recurring journal already generated for this period' USING ERRCODE='22023';
  END IF;
  SELECT id INTO v_existing FROM bmk.governed_posting_requests
   WHERE tenant_id=t AND company_id=c AND source_type='recurring_template'
     AND source_id=p_recurring AND period_id=p_period_id
     AND status IN ('SUBMITTED','APPROVED','POSTED');
  IF v_existing IS NOT NULL THEN
    RAISE EXCEPTION 'Recurring request already generated for this period' USING ERRCODE='22023';
  END IF;
  v_result:=public.bmk_request_governed_posting(t,c,'recurring',p_period_id,v_pend,
    coalesce(nullif(btrim(r.description),''),'Recurring '||r.code),r.template);
  v_request:=(v_result->>'request_id')::uuid;
  UPDATE bmk.governed_posting_requests
     SET source_type='recurring_template',source_id=p_recurring,
         source_payload=jsonb_build_object('code',r.code,'frequency',r.frequency)
   WHERE id=v_request;
  IF v_result->>'status'='POSTED' THEN
    PERFORM bmk.apply_governed_source(t,c,v_request);
  END IF;
  RETURN v_result||jsonb_build_object('recurring_id',p_recurring,'code',r.code);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_generate_recurring_request(uuid,uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_generate_recurring_request(uuid,uuid,uuid,uuid) TO authenticated;

-- Posting a generated request now also applies its register side effects.
CREATE OR REPLACE FUNCTION public.bmk_action_governed_posting(
  t uuid,c uuid,p_request uuid,p_action text,p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_perm text; v_actor uuid; r bmk.governed_posting_requests%ROWTYPE; v_journal uuid;
BEGIN
  v_perm:=CASE p_action WHEN 'approve' THEN 'journal.check' WHEN 'reject' THEN 'journal.check'
    WHEN 'cancel' THEN 'journal.make' WHEN 'post' THEN 'journal.post' ELSE NULL END;
  IF v_perm IS NULL THEN RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023'; END IF;
  v_actor:=bmk.journal_actor(t,c,NULL,v_perm);
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Action denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO r FROM bmk.governed_posting_requests rr
    WHERE rr.tenant_id=t AND rr.company_id=c AND rr.id=p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Request not found' USING ERRCODE='42501'; END IF;
  IF p_action='approve' THEN
    IF r.status<>'SUBMITTED' OR r.requested_by=v_actor
      THEN RAISE EXCEPTION 'Independent checker required' USING ERRCODE='42501'; END IF;
    PERFORM bmk.validate_governed_lines(t,c,r.lines);
    UPDATE bmk.governed_posting_requests SET status='APPROVED',approved_by=v_actor,approved_at=now() WHERE id=r.id;
  ELSIF p_action='reject' THEN
    IF r.status<>'SUBMITTED' OR r.requested_by=v_actor OR nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Independent checker and reason required' USING ERRCODE='42501'; END IF;
    UPDATE bmk.governed_posting_requests SET status='REJECTED',rejected_by=v_actor,rejected_at=now(),rejection_reason=btrim(p_reason) WHERE id=r.id;
  ELSIF p_action='cancel' THEN
    IF r.status NOT IN ('SUBMITTED','APPROVED') OR r.requested_by<>v_actor OR nullif(btrim(p_reason),'') IS NULL
      THEN RAISE EXCEPTION 'Only maker may cancel with reason' USING ERRCODE='42501'; END IF;
    UPDATE bmk.governed_posting_requests SET status='CANCELLED',cancelled_by=v_actor,cancelled_at=now(),cancellation_reason=btrim(p_reason) WHERE id=r.id;
  ELSE
    IF r.status='POSTED' AND r.posted_by=v_actor
      THEN RETURN jsonb_build_object('status','POSTED','request_id',r.id,'journal_id',r.journal_id); END IF;
    IF r.status<>'APPROVED' OR r.requested_by=v_actor OR r.approved_by IS NULL OR r.approved_by=v_actor
      THEN RAISE EXCEPTION 'Independent poster and approved request required' USING ERRCODE='42501'; END IF;
    PERFORM bmk.validate_governed_lines(t,c,r.lines);
    v_journal:=bmk.post_balanced_journal(t,c,NULL,r.period_id,r.posting_date,r.description,
      v_actor,'governed_'||r.kind,r.id,r.lines);
    UPDATE bmk.governed_posting_requests SET status='POSTED',posted_by=v_actor,posted_at=now(),journal_id=v_journal WHERE id=r.id;
    PERFORM bmk.apply_governed_source(t,c,r.id);
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'governed_posting.'||p_action,'governed_posting_request',r.id,gen_random_uuid(),now());
  SELECT * INTO r FROM bmk.governed_posting_requests rr WHERE rr.id=p_request AND rr.tenant_id=t AND rr.company_id=c;
  RETURN jsonb_build_object('status',r.status,'request_id',r.id,'journal_id',r.journal_id);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_action_governed_posting(uuid,uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_action_governed_posting(uuid,uuid,uuid,text,text) TO authenticated;

-- Workspace now also lists recurring templates for generation.
CREATE OR REPLACE FUNCTION public.bmk_governed_posting_workspace(t uuid,c uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_make uuid:=bmk.journal_actor(t,c,NULL,'journal.make');
  v_check uuid:=bmk.journal_actor(t,c,NULL,'journal.check');
  v_post uuid:=bmk.journal_actor(t,c,NULL,'journal.post');
BEGIN
  IF v_make IS NULL AND v_check IS NULL AND v_post IS NULL
    THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  RETURN jsonb_build_object(
    'posting_policy',bmk.company_posting_policy(t,c),
    'permissions',jsonb_build_object('request',v_make IS NOT NULL,'check',v_check IS NOT NULL,'post',v_post IS NOT NULL),
    'periods',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'starts_on',f.starts_on,'ends_on',f.ends_on) ORDER BY f.starts_on)
      FROM bmk.fiscal_periods f JOIN bmk.fiscal_years y ON y.id=f.fiscal_year_id AND y.tenant_id=f.tenant_id AND y.company_id=f.company_id
      WHERE f.tenant_id=t AND f.company_id=c AND f.is_open AND NOT y.closed),'[]'::jsonb),
    'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND a.is_postable),'[]'::jsonb),
    'recurring_templates',coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',rj.id,'code',rj.code,'name',rj.name,'frequency',rj.frequency,'next_run',rj.next_run)
        ORDER BY rj.code)
      FROM bmk.recurring_journals rj
      WHERE rj.tenant_id=t AND rj.company_id=c AND rj.active),'[]'::jsonb),
    'requests',coalesce((SELECT jsonb_agg(x ORDER BY x->>'requested_at' DESC) FROM (
      SELECT jsonb_build_object('id',r.id,'kind',r.kind,'period_id',r.period_id,'posting_date',r.posting_date,
        'description',r.description,'lines',r.lines,'status',r.status,'requested_at',r.requested_at,
        'journal_id',r.journal_id,'rejection_reason',r.rejection_reason,'source_type',r.source_type,
        'total',(SELECT coalesce(sum((e->>'debit')::numeric),0)::text FROM jsonb_array_elements(r.lines) e),
        'can_approve',v_check IS NOT NULL AND r.status='SUBMITTED' AND r.requested_by<>v_check,
        'can_reject',v_check IS NOT NULL AND r.status='SUBMITTED' AND r.requested_by<>v_check,
        'can_cancel',v_make IS NOT NULL AND r.status IN ('SUBMITTED','APPROVED') AND r.requested_by=v_make,
        'can_post',v_post IS NOT NULL AND r.status='APPROVED' AND r.requested_by<>v_post AND r.approved_by IS NOT NULL AND r.approved_by<>v_post) x
      FROM bmk.governed_posting_requests r WHERE r.tenant_id=t AND r.company_id=c
      ORDER BY r.requested_at DESC LIMIT 100) s),'[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_governed_posting_workspace(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_governed_posting_workspace(uuid,uuid) TO authenticated;
