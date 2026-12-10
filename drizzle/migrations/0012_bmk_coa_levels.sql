-- Multi-level chart of accounts + post-only-to-leaf (directive addendum 2, item 2).
-- Best practice (SAP/Oracle/NetSuite): header accounts roll up children and are NOT postable;
-- only leaf (detail) accounts receive journal lines. Arbitrary depth (>= 5 levels: >=4 header + detail).
-- Enforced in the database by a trigger on journal_lines, so it holds no matter which RPC posts.

ALTER TABLE bmk.chart_of_accounts ADD COLUMN IF NOT EXISTS is_postable boolean NOT NULL DEFAULT true;
ALTER TABLE bmk.chart_of_accounts ADD COLUMN IF NOT EXISTS account_category text;   -- ASSET/LIABILITY/EQUITY/REVENUE/EXPENSE
ALTER TABLE bmk.chart_of_accounts ADD COLUMN IF NOT EXISTS normal_side text;        -- 'D' or 'C'

-- Backfill: any account that already has children is a header (not postable).
UPDATE bmk.chart_of_accounts p SET is_postable = false
WHERE EXISTS (SELECT 1 FROM bmk.chart_of_accounts c WHERE c.parent_id = p.id);

-- Derive category/normal side from the leading digit of the code where not set (1 asset,2 liab,3 equity,4 rev,5 exp).
UPDATE bmk.chart_of_accounts SET
  account_category = COALESCE(account_category, CASE left(code,1)
    WHEN '1' THEN 'ASSET' WHEN '2' THEN 'LIABILITY' WHEN '3' THEN 'EQUITY'
    WHEN '4' THEN 'REVENUE' WHEN '5' THEN 'EXPENSE' ELSE NULL END),
  normal_side = COALESCE(normal_side, CASE left(code,1)
    WHEN '1' THEN 'D' WHEN '5' THEN 'D' WHEN '2' THEN 'C' WHEN '3' THEN 'C' WHEN '4' THEN 'C' ELSE NULL END)
WHERE account_category IS NULL OR normal_side IS NULL;

-- Trigger: a journal line may only hit a postable leaf account of the same tenant/company.
CREATE OR REPLACE FUNCTION bmk.enforce_postable_leaf()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE a bmk.chart_of_accounts%rowtype;
BEGIN
  SELECT * INTO a FROM bmk.chart_of_accounts
    WHERE id = NEW.account_id AND tenant_id = NEW.tenant_id AND company_id = NEW.company_id;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Account % not found in this company', NEW.account_id USING errcode='23503'; END IF;
  IF NOT a.active THEN RAISE EXCEPTION 'Account % is inactive', a.code USING errcode='22023'; END IF;
  IF EXISTS (SELECT 1 FROM bmk.chart_of_accounts c WHERE c.parent_id = a.id) THEN
    RAISE EXCEPTION 'Account % is a header (has sub-accounts) and cannot be posted to', a.code USING errcode='22023';
  END IF;
  IF NOT a.is_postable THEN RAISE EXCEPTION 'Account % is not postable', a.code USING errcode='22023'; END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS bmk_journal_lines_postable_leaf ON bmk.journal_lines;
CREATE TRIGGER bmk_journal_lines_postable_leaf
  BEFORE INSERT ON bmk.journal_lines
  FOR EACH ROW EXECUTE FUNCTION bmk.enforce_postable_leaf();

-- Create / edit an account with a parent. Prevents cycles; a parent that already has postings
-- cannot gain children; a header becomes non-postable automatically; a leaf stays postable.
CREATE OR REPLACE FUNCTION public.bmk_save_account(
  t uuid, c uuid, p_id uuid, p_code text, p_name text, p_parent_id uuid, p_category text, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); v_id uuid; v_cat text; v_side text; v_cur uuid;
BEGIN
  -- any company member with ledger access may maintain the chart; posting rights are separate
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_parent_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts WHERE id=p_parent_id AND tenant_id=t AND company_id=c) THEN
      RAISE EXCEPTION 'Parent account not found' USING errcode='22023'; END IF;
    -- cycle guard: parent must not be the account itself or one of its descendants
    IF p_id IS NOT NULL THEN
      v_cur := p_parent_id;
      WHILE v_cur IS NOT NULL LOOP
        IF v_cur = p_id THEN RAISE EXCEPTION 'Cyclic parent' USING errcode='22023'; END IF;
        SELECT parent_id INTO v_cur FROM bmk.chart_of_accounts WHERE id=v_cur;
      END LOOP;
    END IF;
    -- cannot nest under an account that already carries journal lines
    IF EXISTS (SELECT 1 FROM bmk.journal_lines WHERE account_id=p_parent_id AND tenant_id=t AND company_id=c) THEN
      RAISE EXCEPTION 'Parent already has postings; cannot add sub-accounts' USING errcode='22023'; END IF;
    SELECT account_category INTO v_cat FROM bmk.chart_of_accounts WHERE id=p_parent_id;
  END IF;
  v_cat := COALESCE(nullif(p_category,''), v_cat);
  v_side := CASE v_cat WHEN 'ASSET' THEN 'D' WHEN 'EXPENSE' THEN 'D' WHEN 'LIABILITY' THEN 'C'
                       WHEN 'EQUITY' THEN 'C' WHEN 'REVENUE' THEN 'C' ELSE NULL END;
  IF p_id IS NULL THEN
    INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,parent_id,code,name,active,is_postable,account_category,normal_side)
      VALUES (t,c,gen_random_uuid(),p_parent_id,p_code,p_name,coalesce(p_active,true),true,v_cat,v_side) RETURNING id INTO v_id;
  ELSE
    UPDATE bmk.chart_of_accounts SET parent_id=p_parent_id,code=p_code,name=p_name,active=coalesce(p_active,true),
      account_category=v_cat, normal_side=v_side
      WHERE id=p_id AND tenant_id=t AND company_id=c RETURNING id INTO v_id;
    IF v_id IS NULL THEN RAISE EXCEPTION 'Account not found' USING errcode='42501'; END IF;
  END IF;
  -- a parent is never postable; refresh the parent's flag
  IF p_parent_id IS NOT NULL THEN
    UPDATE bmk.chart_of_accounts SET is_postable=false WHERE id=p_parent_id;
  END IF;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'ledger.account.save','account',v_id,gen_random_uuid(),now());
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean) TO authenticated;

-- Chart as a tree with depth + postable + has_children.
CREATE OR REPLACE FUNCTION public.bmk_chart_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'accounts', coalesce((
      WITH RECURSIVE tree AS (
        SELECT a.id, a.parent_id, a.code, a.name, a.active, a.is_postable, a.account_category, a.normal_side, 1 AS depth
        FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.parent_id IS NULL
        UNION ALL
        SELECT a.id, a.parent_id, a.code, a.name, a.active, a.is_postable, a.account_category, a.normal_side, tr.depth+1
        FROM bmk.chart_of_accounts a JOIN tree tr ON a.parent_id = tr.id
        WHERE a.tenant_id=t AND a.company_id=c
      )
      SELECT jsonb_agg(jsonb_build_object('id',id,'parent_id',parent_id,'code',code,'name',name,'active',active,
        'depth',depth,'category',account_category,'normal_side',normal_side,
        'has_children',EXISTS(SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=tree.id),
        'postable', is_postable AND NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=tree.id)
      ) ORDER BY code) FROM tree), '[]'::jsonb)
  );
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_chart_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_chart_workspace(uuid,uuid) TO authenticated;
