-- Rollback-only behavioral coverage for the canonical Drizzle journal lifecycle (0063).
-- Runs only against the disposable PostgreSQL CI database after migration replay.
\set ON_ERROR_STOP on
BEGIN;
DO $journal_lifecycle$
DECLARE
  t uuid:=gen_random_uuid(); t_other uuid:=gen_random_uuid();
  g uuid:=gen_random_uuid(); g_other uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); c_peer uuid:=gen_random_uuid(); c_other uuid:=gen_random_uuid();
  b uuid:=gen_random_uuid(); b_peer uuid:=gen_random_uuid(); b_other uuid:=gen_random_uuid();
  fy uuid:=gen_random_uuid(); period_id uuid:=gen_random_uuid();
  cash uuid:=gen_random_uuid(); capital uuid:=gen_random_uuid();
  header uuid:=gen_random_uuid(); child uuid:=gen_random_uuid();
  level3 uuid:=gen_random_uuid(); level4 uuid:=gen_random_uuid(); leaf uuid:=gen_random_uuid();
  other_cash uuid:=gen_random_uuid();
  maker uuid:=gen_random_uuid(); checker uuid:=gen_random_uuid(); poster uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
  maker_auth uuid:=gen_random_uuid(); checker_auth uuid:=gen_random_uuid(); poster_auth uuid:=gen_random_uuid(); outsider_auth uuid:=gen_random_uuid();
  v_request_id uuid:=gen_random_uuid(); v_bad_request_id uuid:=gen_random_uuid();
  v_foreign_account_request uuid:=gen_random_uuid(); v_header_request uuid:=gen_random_uuid();
  v_journal_id uuid; v_bad_journal_id uuid; v_reject_journal_id uuid; v_reversal_id uuid;\n  v_reject_request_id uuid:=gen_random_uuid(); v_reversal_request_id uuid:=gen_random_uuid();\n  v_repeat_reversal_request_id uuid:=gen_random_uuid(); result text; denied boolean; event_count integer;
  balanced_lines jsonb; unbalanced_lines jsonb; foreign_account_lines jsonb; header_lines jsonb;
BEGIN
  INSERT INTO bmk.tenants(id,code,name) VALUES
    (t,'JL-'||t::text,'Journal lifecycle test'),(t_other,'JLX-'||t_other::text,'Other tenant');
  INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES
    (t,g,'JL-G','Journal test group'),(t_other,g_other,'JLX-G','Other group');
  INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES
    (t,c,g,'JL-C','Journal test company','AED'),
    (t,c_peer,g,'JL-P','Peer company','AED'),
    (t_other,c_other,g_other,'JLX-C','Other company','AED');
  INSERT INTO bmk.branches(tenant_id,company_id,id,code,name) VALUES
    (t,c,b,'JL-B','Journal test branch'),
    (t,c_peer,b_peer,'JL-PB','Peer branch'),
    (t_other,c_other,b_other,'JLX-B','Other branch');
  INSERT INTO bmk.currencies(code,decimals) VALUES('AED',2) ON CONFLICT(code) DO NOTHING;
  INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
    VALUES(t,c,fy,'JL-2026',DATE '2026-01-01',DATE '2026-12-31',false);
  INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
    VALUES(t,c,period_id,fy,'JL-2026-06',DATE '2026-06-01',DATE '2026-06-30',true);
  INSERT INTO bmk.chart_of_accounts
    (tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
    VALUES
      (t,c,cash,NULL,'JL-1000','Cash',true,true,'ASSET','D'),
      (t,c,capital,NULL,'JL-3000','Capital',true,true,'EQUITY','C'),
      (t,c,header,NULL,'JL-1100','Cash header',true,false,'ASSET','D'),
      (t,c,child,header,'JL-1110','Cash group',true,false,'ASSET','D'),
      (t,c_peer,other_cash,NULL,'JLP-1000','Peer company cash',true,true,'ASSET','D');
  -- The successful journal below uses a fifth-level leaf; every ancestor is non-postable.
  INSERT INTO bmk.chart_of_accounts
    (tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,level3,child,'JL-1111','Cash subgroup',true,false,'ASSET','D');
  INSERT INTO bmk.chart_of_accounts
    (tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,level4,level3,'JL-1112','Cash detail',true,false,'ASSET','D');
  INSERT INTO bmk.chart_of_accounts
    (tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
    VALUES(t,c,leaf,level4,'JL-1113','Petty cash leaf',true,true,'ASSET','D');

  INSERT INTO auth.users(id,email) VALUES
    (maker_auth,'maker-'||maker_auth::text||'@example.invalid'),
    (checker_auth,'checker-'||checker_auth::text||'@example.invalid'),
    (poster_auth,'poster-'||poster_auth::text||'@example.invalid'),
    (outsider_auth,'outsider-'||outsider_auth::text||'@example.invalid');
  INSERT INTO bmk.users(id,display_name) VALUES
    (maker,'Maker'),(checker,'Checker'),(poster,'Poster'),(outsider,'Other tenant user');
  INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES
    (maker_auth,maker),(checker_auth,checker),(poster_auth,poster),(outsider_auth,outsider);
  INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES
    (t,maker,true),(t,checker,true),(t,poster,true),(t_other,outsider,true);
  -- Deliberately overlap permissions: server-side SoD must still prevent the
  -- maker from approving and the checker from posting their own approval.
  INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id,branch_id) VALUES
    (t,maker,'journal_maker',c,b),(t,maker,'journal_checker',c,b),(t,maker,'journal_poster',c,b),
    (t,checker,'journal_checker',c,b),(t,checker,'journal_poster',c,b),
    (t,poster,'journal_poster',c,b),
    (t_other,outsider,'journal_maker',c_other,b_other);

  balanced_lines:=jsonb_build_array(
    jsonb_build_object('account_id',leaf,'debit',10,'credit',0),
    jsonb_build_object('account_id',capital,'debit',0,'credit',10));
  unbalanced_lines:=jsonb_build_array(
    jsonb_build_object('account_id',cash,'debit',10,'credit',0),
    jsonb_build_object('account_id',capital,'debit',0,'credit',9));
  foreign_account_lines:=jsonb_build_array(
    jsonb_build_object('account_id',other_cash,'debit',10,'credit',0),
    jsonb_build_object('account_id',capital,'debit',0,'credit',10));
  header_lines:=jsonb_build_array(
    jsonb_build_object('account_id',header,'debit',10,'credit',0),
    jsonb_build_object('account_id',capital,'debit',0,'credit',10));

  PERFORM set_config('test.uid',maker_auth::text,true);
  v_journal_id:=public.bmk_create_journal(t,c,b,period_id,DATE '2026-06-10','Balanced entry',v_request_id,balanced_lines);
  IF public.bmk_create_journal(t,c,b,period_id,DATE '2026-06-10','Balanced entry',v_request_id,balanced_lines)
       IS DISTINCT FROM v_journal_id THEN
    RAISE EXCEPTION 'Identical request retry did not return the original journal';
  END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_create_journal(t,c,b,period_id,DATE '2026-06-10','Changed payload',v_request_id,balanced_lines);
  EXCEPTION WHEN SQLSTATE '23505' THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Idempotency key accepted a changed payload'; END IF;
  IF (SELECT count(*) FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c AND request_key=v_request_id)<>1
     OR (SELECT count(*) FROM bmk.audit_events WHERE tenant_id=t AND company_id=c AND entity_id=v_journal_id AND action='journal.create')<>1 THEN
    RAISE EXCEPTION 'Create retry duplicated journal or create audit event';
  END IF;

  -- Caller identity cannot be promoted into another company or tenant by
  -- changing the RPC scope arguments.
  denied:=false;
  BEGIN
    PERFORM public.bmk_create_journal(t_other,c_other,b_other,period_id,DATE '2026-06-10','Tampered tenant',
      gen_random_uuid(),balanced_lines);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant create scope tampering was accepted'; END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_create_journal(t,c_peer,b_peer,period_id,DATE '2026-06-10','Tampered company',
      gen_random_uuid(),balanced_lines);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-company create scope tampering was accepted'; END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_transition_journal(t,c_peer,b_peer,v_journal_id,'approve');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-company transition scope tampering was accepted'; END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_transition_journal(t_other,c_other,b_other,v_journal_id,'approve');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-tenant transition scope tampering was accepted'; END IF;

  result:=public.bmk_transition_journal(t,c,b,v_journal_id,'submit');
  IF result IS DISTINCT FROM 'SUBMITTED' THEN RAISE EXCEPTION 'Submit returned unexpected status: %',result; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_transition_journal(t,c,b,v_journal_id,'approve');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Maker approved their own journal despite overlapping checker permission'; END IF;

  PERFORM set_config('test.uid',checker_auth::text,true);
  result:=public.bmk_transition_journal(t,c,b,v_journal_id,'approve');
  IF result IS DISTINCT FROM 'APPROVED' THEN RAISE EXCEPTION 'Approve returned unexpected status: %',result; END IF;
  denied:=false;
  BEGIN PERFORM public.bmk_transition_journal(t,c,b,v_journal_id,'post');
    EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Checker posted their own approval despite overlapping poster permission'; END IF;

  PERFORM set_config('test.uid',poster_auth::text,true);
  result:=public.bmk_transition_journal(t,c,b,v_journal_id,'post');
  IF result IS DISTINCT FROM 'POSTED' THEN RAISE EXCEPTION 'Post returned unexpected status: %',result; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM bmk.journal_entries
    WHERE tenant_id=t AND company_id=c AND id=v_journal_id AND status='POSTED'
      AND created_by=maker AND approved_by=checker AND posted_by=poster AND posted_at IS NOT NULL
  ) THEN RAISE EXCEPTION 'Posted journal actors/status are incorrect'; END IF;
  IF (SELECT count(*) FROM bmk.journal_lines WHERE tenant_id=t AND company_id=c AND journal_id=v_journal_id)<>2
     OR (SELECT sum(debit) FROM bmk.journal_lines WHERE tenant_id=t AND company_id=c AND journal_id=v_journal_id)
       IS DISTINCT FROM (SELECT sum(credit) FROM bmk.journal_lines WHERE tenant_id=t AND company_id=c AND journal_id=v_journal_id) THEN
    RAISE EXCEPTION 'Posted journal lines are missing or unbalanced'; END IF;
  SELECT count(*) INTO event_count FROM bmk.audit_events
    WHERE tenant_id=t AND company_id=c AND entity_id=v_journal_id;
  IF event_count<>4 THEN RAISE EXCEPTION 'Expected one create/submit/approve/post audit chain, found %',event_count; END IF;
  IF public.bmk_transition_journal(t,c,b,v_journal_id,'post') IS DISTINCT FROM 'POSTED' THEN
    RAISE EXCEPTION 'Idempotent post retry returned an unexpected status'; END IF;
  IF (SELECT count(*) FROM bmk.audit_events WHERE tenant_id=t AND company_id=c AND entity_id=v_journal_id)<>event_count THEN
    RAISE EXCEPTION 'Post retry duplicated the audit event'; END IF;

  -- A posted journal is immutable through direct table access. The guarded
  -- canonical path permits only the explicit reversal workflow.
  denied:=false;
  BEGIN
    UPDATE bmk.journal_entries SET description='Tampered after posting'
     WHERE tenant_id=t AND company_id=c AND id=v_journal_id;
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied OR NOT EXISTS (SELECT 1 FROM bmk.journal_entries
      WHERE tenant_id=t AND company_id=c AND id=v_journal_id
        AND status='POSTED' AND description='Balanced entry'
        AND created_by=maker AND approved_by=checker AND posted_by=poster) THEN
    RAISE EXCEPTION 'Direct update changed or failed to protect a posted journal header'; END IF;

  denied:=false;
  BEGIN
    UPDATE bmk.journal_lines SET debit=99
     WHERE tenant_id=t AND company_id=c AND journal_id=v_journal_id AND debit>0;
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied OR (SELECT sum(debit) FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=v_journal_id) IS DISTINCT FROM 10::numeric THEN
    RAISE EXCEPTION 'Direct update changed or failed to protect posted journal lines'; END IF;

  denied:=false;
  BEGIN
    DELETE FROM bmk.journal_lines
     WHERE tenant_id=t AND company_id=c AND journal_id=v_journal_id AND debit>0;
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied OR (SELECT count(*) FROM bmk.journal_lines
      WHERE tenant_id=t AND company_id=c AND journal_id=v_journal_id)<>2 THEN
    RAISE EXCEPTION 'Direct delete changed or failed to protect posted journal lines'; END IF;

  denied:=false;
  BEGIN
    DELETE FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c AND id=v_journal_id;
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied OR NOT EXISTS (SELECT 1 FROM bmk.journal_entries
      WHERE tenant_id=t AND company_id=c AND id=v_journal_id AND status='POSTED') THEN
    RAISE EXCEPTION 'Direct delete changed or failed to protect posted journal header'; END IF;

  -- Flush the deferred posted-journal validator before testing the
  -- statement-level truncate trigger in the same disposable transaction.
  SET CONSTRAINTS ALL IMMEDIATE;
  denied:=false;
  BEGIN
    TRUNCATE TABLE bmk.journal_entries, bmk.journal_lines;
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied OR NOT EXISTS (SELECT 1 FROM bmk.journal_entries
      WHERE tenant_id=t AND company_id=c AND id=v_journal_id AND status='POSTED')
     OR (SELECT count(*) FROM bmk.journal_lines
         WHERE tenant_id=t AND company_id=c AND journal_id=v_journal_id)<>2 THEN
    RAISE EXCEPTION 'TRUNCATE changed or failed to protect posted journal data'; END IF;

  -- Unbalanced drafts may be reviewed, but never reach POSTED; failed posting
  -- must leave the approved record and its audit trail unchanged.
  PERFORM set_config('test.uid',maker_auth::text,true);
  v_bad_journal_id:=public.bmk_create_journal(t,c,b,period_id,DATE '2026-06-11','Unbalanced entry',v_bad_request_id,unbalanced_lines);
  PERFORM public.bmk_transition_journal(t,c,b,v_bad_journal_id,'submit');
  PERFORM set_config('test.uid',checker_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,v_bad_journal_id,'approve');
  PERFORM set_config('test.uid',poster_auth::text,true);
  denied:=false;
  BEGIN PERFORM public.bmk_transition_journal(t,c,b,v_bad_journal_id,'post');
    EXCEPTION WHEN SQLSTATE '22023' THEN denied:=true; END;
  IF NOT denied OR NOT EXISTS (SELECT 1 FROM bmk.journal_entries
      WHERE tenant_id=t AND company_id=c AND id=v_bad_journal_id AND status='APPROVED'
        AND posted_by IS NULL AND posted_at IS NULL) THEN
    RAISE EXCEPTION 'Unbalanced journal posting was not rejected atomically'; END IF;

  -- Account scope and postable-leaf trigger failures roll back the header,
  -- lines and audit event inserted by the RPC.
  PERFORM set_config('test.uid',maker_auth::text,true);
  denied:=false;
  BEGIN
    PERFORM public.bmk_create_journal(t,c,b,period_id,DATE '2026-06-12','Foreign account',v_foreign_account_request,foreign_account_lines);
  EXCEPTION WHEN foreign_key_violation THEN denied:=true;
  END;
  IF NOT denied OR EXISTS (SELECT 1 FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c AND request_key=v_foreign_account_request)
     OR EXISTS (SELECT 1 FROM bmk.audit_events WHERE tenant_id=t AND company_id=c AND request_id=v_foreign_account_request) THEN
    RAISE EXCEPTION 'Foreign-company account was accepted or left partial state'; END IF;

  denied:=false;
  BEGIN
    PERFORM public.bmk_create_journal(t,c,b,period_id,DATE '2026-06-12','Header account',v_header_request,header_lines);
  EXCEPTION WHEN SQLSTATE '22023' THEN denied:=true;
  END;
  IF NOT denied OR EXISTS (SELECT 1 FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c AND request_key=v_header_request)
     OR EXISTS (SELECT 1 FROM bmk.audit_events WHERE tenant_id=t AND company_id=c AND request_id=v_header_request) THEN
    RAISE EXCEPTION 'Non-postable header account was accepted or left partial state'; END IF;

  -- Rejection is a checker-only, reasoned terminal outcome; it cannot be used
  -- to post a rejected entry, and only an identical checker retry is idempotent.
  PERFORM set_config('test.uid',maker_auth::text,true);
  v_reject_journal_id:=public.bmk_create_journal(t,c,b,period_id,DATE '2026-06-13','Rejected entry',v_reject_request_id,balanced_lines);
  PERFORM public.bmk_transition_journal(t,c,b,v_reject_journal_id,'submit');
  denied:=false;
  BEGIN
    PERFORM public.bmk_reject_journal(t,c,b,v_reject_journal_id,'   ');
  EXCEPTION WHEN SQLSTATE '22023' THEN denied:=true;
  END;
  IF NOT denied OR NOT EXISTS (SELECT 1 FROM bmk.journal_entries
      WHERE tenant_id=t AND company_id=c AND id=v_reject_journal_id AND status='SUBMITTED') THEN
    RAISE EXCEPTION 'Empty rejection reason changed the submitted journal'; END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_reject_journal(t,c,b,v_reject_journal_id,'Insufficient support');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Maker rejected their own submitted journal'; END IF;
  PERFORM set_config('test.uid',checker_auth::text,true);
  result:=public.bmk_reject_journal(t,c,b,v_reject_journal_id,'Insufficient support');
  IF result IS DISTINCT FROM 'REJECTED' OR NOT EXISTS (
      SELECT 1 FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c AND id=v_reject_journal_id
        AND status='REJECTED' AND rejected_by=checker AND rejected_at IS NOT NULL
        AND rejection_reason='Insufficient support' AND posted_by IS NULL AND posted_at IS NULL) THEN
    RAISE EXCEPTION 'Checker rejection did not persist its actor, reason, and unposted status'; END IF;
  IF public.bmk_reject_journal(t,c,b,v_reject_journal_id,'Insufficient support') IS DISTINCT FROM 'REJECTED'
     OR (SELECT count(*) FROM bmk.audit_events WHERE tenant_id=t AND company_id=c
         AND entity_id=v_reject_journal_id AND action='journal.reject')<>1 THEN
    RAISE EXCEPTION 'Identical rejection retry changed state or duplicated the audit event'; END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_reject_journal(t,c,b,v_reject_journal_id,'Different reason');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Rejected journal accepted a changed rejection reason'; END IF;

  -- Reversal remains a draft, links to the same-tenant/company posted source,
  -- and must use the canonical submit/approve/post lifecycle.
  PERFORM set_config('test.uid',maker_auth::text,true);
  denied:=false;
  BEGIN
    PERFORM public.bmk_create_reversal(t,c_peer,b_peer,v_journal_id,period_id,
      DATE '2026-06-14','Cross-company reversal',gen_random_uuid());
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-company reversal scope tampering was accepted'; END IF;
  v_reversal_id:=public.bmk_create_reversal(t,c,b,v_journal_id,period_id,
    DATE '2026-06-14','Reverse balanced entry',v_reversal_request_id);
  IF public.bmk_create_reversal(t,c,b,v_journal_id,period_id,
      DATE '2026-06-14','Reverse balanced entry',v_reversal_request_id) IS DISTINCT FROM v_reversal_id THEN
    RAISE EXCEPTION 'Identical reversal request retry did not return its existing draft'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c AND id=v_reversal_id
      AND reverses_id=v_journal_id AND status='DRAFT' AND created_by=maker)
     OR (SELECT count(*) FROM bmk.journal_lines WHERE tenant_id=t AND company_id=c AND journal_id=v_reversal_id)<>2
     OR EXISTS (
       SELECT 1 FROM bmk.journal_lines original_line
       JOIN bmk.journal_lines reversal_line
         ON reversal_line.tenant_id=original_line.tenant_id
        AND reversal_line.company_id=original_line.company_id
        AND reversal_line.line_no=original_line.line_no
        AND reversal_line.journal_id=v_reversal_id
        AND reversal_line.account_id=original_line.account_id
       WHERE original_line.tenant_id=t AND original_line.company_id=c
         AND original_line.journal_id=v_journal_id
         AND (reversal_line.debit<>original_line.credit OR reversal_line.credit<>original_line.debit)) THEN
    RAISE EXCEPTION 'Reversal draft is not a scoped, exact debit/credit inverse'; END IF;
  denied:=false;
  BEGIN
    PERFORM public.bmk_create_reversal(t,c,b,v_journal_id,period_id,
      DATE '2026-06-14','Second reversal request',v_repeat_reversal_request_id);
  EXCEPTION WHEN unique_violation THEN denied:=true;
  END;
  IF NOT denied OR (SELECT count(*) FROM bmk.journal_entries WHERE tenant_id=t
      AND company_id=c AND reverses_id=v_journal_id)<>1 THEN
    RAISE EXCEPTION 'A posted journal accepted more than one reversal'; END IF;

  PERFORM public.bmk_transition_journal(t,c,b,v_reversal_id,'submit');
  denied:=false;
  BEGIN
    PERFORM public.bmk_transition_journal(t,c,b,v_reversal_id,'approve');
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Reversal maker approved their own journal'; END IF;
  PERFORM set_config('test.uid',checker_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,v_reversal_id,'approve');
  IF public.bmk_transition_journal(t,c,b,v_reversal_id,'approve') IS DISTINCT FROM 'APPROVED'
     OR (SELECT count(*) FROM bmk.audit_events WHERE tenant_id=t AND company_id=c
         AND entity_id=v_reversal_id)<>3 THEN
    RAISE EXCEPTION 'Repeated reversal approval changed outcome or duplicated audit'; END IF;
  PERFORM set_config('test.uid',poster_auth::text,true);
  PERFORM public.bmk_transition_journal(t,c,b,v_reversal_id,'post');
  IF public.bmk_transition_journal(t,c,b,v_reversal_id,'post') IS DISTINCT FROM 'POSTED'
     OR (SELECT count(*) FROM bmk.audit_events WHERE tenant_id=t AND company_id=c
         AND entity_id=v_reversal_id)<>4 THEN
    RAISE EXCEPTION 'Reversal post retry changed outcome or duplicated audit'; END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c
      AND id=v_journal_id AND status='POSTED')
     OR NOT EXISTS (SELECT 1 FROM bmk.journal_entries WHERE tenant_id=t AND company_id=c
      AND id=v_reversal_id AND status='POSTED' AND reverses_id=v_journal_id) THEN
    RAISE EXCEPTION 'Reversal posting altered its source or did not post the linked reversal'; END IF;
  IF EXISTS (
    SELECT account_id FROM bmk.journal_lines
    WHERE tenant_id=t AND company_id=c AND journal_id IN (v_journal_id,v_reversal_id)
    GROUP BY account_id HAVING sum(debit)<>sum(credit)
  ) THEN RAISE EXCEPTION 'Posted reversal did not offset the original per account'; END IF;

  RAISE NOTICE 'PASS: post/reject/reversal lifecycle, scope, SoD, idempotency, audit, and rollback';
END
$journal_lifecycle$;
ROLLBACK;
