-- 0073 — Company posting policy (owner directive 2026-12-18).
-- Some companies do not have enough users for maker/checker/poster separation.
-- Each company chooses in the Setup Wizard (and later in Configuration Center):
--   'maker_checker_poster' (default, safe): entry, independent review, posting.
--   'direct': saving a transaction posts it automatically in the same transaction.
-- Direct never bypasses balance, open-period, active postable leaf account,
-- module entitlement, tenant/company scope or audit checks; it only removes the
-- requirement for different people. Existing in-flight requests keep SoD.
-- Additive/idempotent. Merging does not apply live; Lovable managed path only.
ALTER TABLE bmk.company_settings
  ADD COLUMN IF NOT EXISTS posting_policy text NOT NULL DEFAULT 'maker_checker_poster';
DO $policy$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='company_settings_posting_policy_check'
      AND conrelid='bmk.company_settings'::regclass) THEN
    ALTER TABLE bmk.company_settings ADD CONSTRAINT company_settings_posting_policy_check
      CHECK (posting_policy IN ('direct','maker_checker_poster'));
  END IF;
END $policy$;

CREATE OR REPLACE FUNCTION bmk.company_posting_policy(t uuid,c uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT coalesce((SELECT posting_policy FROM bmk.company_settings
                    WHERE tenant_id=t AND company_id=c),'maker_checker_poster')
$fn$;
REVOKE ALL ON FUNCTION bmk.company_posting_policy(uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_set_company_posting_policy(t uuid,c uuid,p_policy text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid:=auth.uid();
BEGIN
  IF p_policy NOT IN ('direct','maker_checker_poster')
    THEN RAISE EXCEPTION 'Invalid posting policy' USING ERRCODE='22023'; END IF;
  IF NOT bmk.can_admin_company(v_uid,t,c)
    THEN RAISE EXCEPTION 'Company admin access denied' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.companies WHERE id=c AND tenant_id=t)
    THEN RAISE EXCEPTION 'Company not in tenant' USING ERRCODE='22023'; END IF;
  INSERT INTO bmk.company_settings(tenant_id,company_id,posting_policy)
    VALUES(t,c,p_policy)
    ON CONFLICT (company_id) DO UPDATE
      SET posting_policy=excluded.posting_policy,updated_at=now()
      WHERE bmk.company_settings.tenant_id=t;
  IF NOT FOUND THEN RAISE EXCEPTION 'Company settings scope mismatch' USING ERRCODE='42501'; END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,NULL,v_uid,'company.posting_policy.'||p_policy,'company',c,gen_random_uuid(),now());
  RETURN jsonb_build_object('company_id',c,'posting_policy',p_policy);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_company_posting_policy(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_company_posting_policy(uuid,uuid,text) TO authenticated;

-- Validate and post a manual journal under direct policy. Creator-only, atomic:
-- any validation failure rolls back the save, so no half-posted journal remains.
CREATE OR REPLACE FUNCTION bmk.direct_post_journal(t uuid,c uuid,b uuid,p_entry uuid,p_actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE e bmk.journal_entries%ROWTYPE; v_scale smallint;
BEGIN
  IF bmk.company_posting_policy(t,c)<>'direct'
     OR p_actor IS DISTINCT FROM bmk.journal_actor(t,c,b,'journal.make')
    THEN RAISE EXCEPTION 'Direct posting denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  SELECT * INTO e FROM bmk.journal_entries
   WHERE tenant_id=t AND company_id=c AND branch_id=b AND id=p_entry FOR UPDATE;
  IF NOT FOUND OR e.status<>'DRAFT' OR e.created_by IS DISTINCT FROM p_actor
    THEN RAISE EXCEPTION 'Own draft journal required' USING ERRCODE='42501'; END IF;
  PERFORM 1 FROM bmk.fiscal_periods f
    JOIN bmk.fiscal_years y ON (y.tenant_id,y.company_id,y.id)=(f.tenant_id,f.company_id,f.fiscal_year_id)
   WHERE f.tenant_id=t AND f.company_id=c AND f.id=e.period_id AND f.is_open AND NOT y.closed
     AND e.entry_date BETWEEN f.starts_on AND f.ends_on
     AND e.entry_date BETWEEN y.starts_on AND y.ends_on FOR SHARE OF f,y;
  IF NOT FOUND THEN RAISE EXCEPTION 'Posting period is closed or invalid' USING ERRCODE='22023'; END IF;
  SELECT k.decimals INTO STRICT v_scale FROM bmk.companies o
    JOIN bmk.currencies k ON k.code=o.base_currency WHERE o.tenant_id=t AND o.id=c FOR SHARE OF o,k;
  IF NOT EXISTS (
    SELECT 1 FROM bmk.journal_lines l
    JOIN bmk.chart_of_accounts a ON (a.tenant_id,a.company_id,a.id)=(l.tenant_id,l.company_id,l.account_id)
    WHERE l.tenant_id=t AND l.company_id=c AND l.journal_id=p_entry
    HAVING count(*)>=2 AND sum(l.debit)=sum(l.credit) AND sum(l.debit)>0
      AND bool_and(a.active AND a.is_postable
        AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts child
          WHERE child.tenant_id=t AND child.company_id=c AND child.parent_id=a.id)
        AND l.debit>=0 AND l.credit>=0 AND (l.debit=0)<>(l.credit=0)
        AND trunc(l.debit,v_scale)=l.debit AND trunc(l.credit,v_scale)=l.credit)
  ) THEN RAISE EXCEPTION 'Journal balance, account, or currency precision invalid' USING ERRCODE='22023'; END IF;
  UPDATE bmk.journal_entries SET status='POSTED',approved_by=p_actor,posted_by=p_actor,posted_at=now()
   WHERE tenant_id=t AND company_id=c AND id=p_entry;
  INSERT INTO bmk.audit_events(tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id)
    VALUES(t,c,b,p_actor,'journal.direct_post','journal',p_entry,e.request_key);
END $fn$;
REVOKE ALL ON FUNCTION bmk.direct_post_journal(uuid,uuid,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_company_settings_get(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.can_admin_company(v_uid, t, c) THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'company_id', c,
    'base_currency', (SELECT base_currency FROM bmk.companies WHERE id=c AND tenant_id=t),
    'country_code', (SELECT country_code FROM bmk.company_settings WHERE company_id=c),
    'tax_regime', (SELECT tax_regime FROM bmk.company_settings WHERE company_id=c),
    'fiscal_calendar', (SELECT fiscal_calendar FROM bmk.company_settings WHERE company_id=c),
    'posting_policy', bmk.company_posting_policy(t,c),
    'group_default_country', (SELECT country_code FROM bmk.tenant_settings WHERE tenant_id=t),
    'group_presentation_currency', (SELECT presentation_currency FROM bmk.tenant_settings WHERE tenant_id=t)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_company_settings_get(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_company_settings_get(uuid,uuid) TO authenticated;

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
  -- Poster role normally; under a company's explicit direct policy the maker
  -- may post on save. All balance/period/account/module checks below still run.
  IF p_actor IS NULL OR (p_actor IS DISTINCT FROM bmk.journal_actor(p_t,p_c,p_b,'journal.post')
      AND NOT (bmk.company_posting_policy(p_t,p_c)='direct'
               AND p_actor IS NOT DISTINCT FROM bmk.journal_actor(p_t,p_c,p_b,'journal.make')))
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

CREATE OR REPLACE FUNCTION public.bmk_create_journal(
  t uuid, c uuid, b uuid, period uuid, entry_day date, memo text, request_id uuid, lines jsonb
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  actor uuid := bmk.journal_actor(t, c, b, 'journal.make');
  entry_id uuid;
  existing bmk.journal_entries%ROWTYPE;
  existing_lines jsonb;
  normalized_lines jsonb;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION 'Journal access denied' USING errcode = '42501';
  END IF;
  PERFORM bmk.require_module(t,c,'gl');
  IF request_id IS NULL OR jsonb_typeof(lines) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Request ID and line array required' USING errcode = '22023';
  END IF;
  IF jsonb_array_length(lines) NOT BETWEEN 2 AND 500 THEN
    RAISE EXCEPTION 'Journal requires 2 to 500 lines' USING errcode = '22023';
  END IF;
  SELECT jsonb_agg(
           jsonb_build_object('account_id', x.account_id,
                              'debit', coalesce(x.debit, 0),
                              'credit', coalesce(x.credit, 0))
           ORDER BY x.ordinality)
    INTO normalized_lines
    FROM ROWS FROM (jsonb_to_recordset(lines)
                    AS (account_id uuid, debit numeric(20,6), credit numeric(20,6)))
         WITH ORDINALITY x;
  INSERT INTO bmk.journal_entries
    (tenant_id, company_id, branch_id, period_id, entry_date, description, created_by, request_key)
  VALUES (t, c, b, period, entry_day, memo, actor, request_id)
  ON CONFLICT (tenant_id, company_id, request_key) DO NOTHING
  RETURNING id INTO entry_id;
  IF entry_id IS NULL THEN
    SELECT * INTO STRICT existing FROM bmk.journal_entries
     WHERE tenant_id = t AND company_id = c AND request_key = request_id;
    SELECT jsonb_agg(
             jsonb_build_object('account_id', l.account_id, 'debit', l.debit, 'credit', l.credit)
             ORDER BY l.line_no)
      INTO existing_lines FROM bmk.journal_lines l
     WHERE l.tenant_id = t AND l.company_id = c AND l.journal_id = existing.id;
    IF existing.status='DRAFT' AND bmk.company_posting_policy(t,c)='direct'
       AND existing.created_by IS NOT DISTINCT FROM actor
       AND existing.branch_id IS NOT DISTINCT FROM b
       AND existing.period_id IS NOT DISTINCT FROM period
       AND existing.entry_date IS NOT DISTINCT FROM entry_day
       AND existing.description IS NOT DISTINCT FROM memo
       AND existing_lines IS NOT DISTINCT FROM normalized_lines THEN
      PERFORM bmk.direct_post_journal(t,c,b,existing.id,actor);
      RETURN existing.id;
    END IF;
    IF existing.created_by IS DISTINCT FROM actor
       OR existing.branch_id IS DISTINCT FROM b
       OR existing.period_id IS DISTINCT FROM period
       OR existing.entry_date IS DISTINCT FROM entry_day
       OR existing.description IS DISTINCT FROM memo
       OR existing_lines IS DISTINCT FROM normalized_lines THEN
      RAISE EXCEPTION 'Request ID conflicts with an existing journal' USING errcode = '23505';
    END IF;
    RETURN existing.id;
  END IF;
  INSERT INTO bmk.journal_lines (tenant_id, company_id, journal_id, line_no, account_id, debit, credit)
  SELECT t, c, entry_id, x.ordinality, x.account_id, coalesce(x.debit, 0), coalesce(x.credit, 0)
    FROM ROWS FROM (jsonb_to_recordset(lines)
                    AS (account_id uuid, debit numeric(20,6), credit numeric(20,6)))
         WITH ORDINALITY x;
  INSERT INTO bmk.audit_events
    (tenant_id, company_id, branch_id, actor_id, action, entity_type, entity_id, request_id)
  VALUES (t, c, b, actor, 'journal.create', 'journal', entry_id, request_id);
  IF bmk.company_posting_policy(t,c)='direct' THEN
    PERFORM bmk.direct_post_journal(t,c,b,entry_id,actor);
  END IF;
  RETURN entry_id;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.bmk_request_governed_posting(
  t uuid,c uuid,p_kind text,p_period_id uuid,p_date date,p_description text,p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid:=bmk.journal_actor(t,c,NULL,'journal.make'); r bmk.governed_posting_requests%ROWTYPE; v_journal uuid; v_policy text:=bmk.company_posting_policy(t,c);
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Maker access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  IF p_kind NOT IN ('depreciation','disposal','recurring','treasury_receipt','treasury_payment')
    THEN RAISE EXCEPTION 'Invalid governed posting kind' USING ERRCODE='22023'; END IF;
  IF nullif(btrim(p_description),'') IS NULL THEN RAISE EXCEPTION 'Description required' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM bmk.fiscal_periods f JOIN bmk.fiscal_years y ON y.id=f.fiscal_year_id
    AND y.tenant_id=f.tenant_id AND y.company_id=f.company_id
    WHERE f.tenant_id=t AND f.company_id=c AND f.id=p_period_id AND f.is_open AND NOT y.closed
      AND p_date BETWEEN f.starts_on AND f.ends_on;
  IF NOT FOUND THEN RAISE EXCEPTION 'Open fiscal period containing posting date required' USING ERRCODE='22023'; END IF;
  PERFORM bmk.validate_governed_lines(t,c,p_lines);
  INSERT INTO bmk.governed_posting_requests(tenant_id,company_id,kind,period_id,posting_date,description,lines,requested_by)
    VALUES(t,c,p_kind,p_period_id,p_date,btrim(p_description),p_lines,v_actor) RETURNING * INTO r;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES(t,gen_random_uuid(),c,v_actor,'governed_posting.submit','governed_posting_request',r.id,gen_random_uuid(),now());
  IF v_policy='direct' THEN
    -- Small-company direct policy: save posts atomically in this transaction.
    v_journal:=bmk.post_balanced_journal(t,c,NULL,r.period_id,r.posting_date,r.description,
      v_actor,'governed_'||r.kind,r.id,r.lines);
    UPDATE bmk.governed_posting_requests
       SET status='POSTED',approved_by=v_actor,approved_at=now(),
           posted_by=v_actor,posted_at=now(),journal_id=v_journal WHERE id=r.id
       RETURNING * INTO r;
    INSERT INTO bmk.audit_events(tenant_id,id,company_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
      VALUES(t,gen_random_uuid(),c,v_actor,'governed_posting.direct_post','governed_posting_request',r.id,gen_random_uuid(),now());
  END IF;
  RETURN jsonb_build_object('status',r.status,'request_id',r.id,'kind',r.kind,
    'journal_id',r.journal_id,'posting_policy',v_policy);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_request_governed_posting(uuid,uuid,text,uuid,date,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_request_governed_posting(uuid,uuid,text,uuid,date,text,jsonb) TO authenticated;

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
    'requests',coalesce((SELECT jsonb_agg(x ORDER BY x->>'requested_at' DESC) FROM (
      SELECT jsonb_build_object('id',r.id,'kind',r.kind,'period_id',r.period_id,'posting_date',r.posting_date,
        'description',r.description,'lines',r.lines,'status',r.status,'requested_at',r.requested_at,
        'journal_id',r.journal_id,'rejection_reason',r.rejection_reason,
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
