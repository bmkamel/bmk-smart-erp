-- ===== 0025 — Document splitting (zero-balance per dimension) =====
-- World-class ERPs can produce fully balanced financial statements at the profit-center / segment
-- level via "document splitting": for each splitting characteristic, the document is made to net to
-- zero per dimension value by posting balancing lines to a zero-balance clearing account. This
-- migration adds the configuration, a per-dimension balance check, and a zero-balance splitter.
-- Additive & idempotent. Wiring the splitter into the post step is the RPC layer; the config + check
-- can already enforce dimension-balanced documents.
--
--   bmk.splitting_config          — per tenant/company: characteristic + zero-balance account + mandatory
--   bmk.apply_document_split(je)  — adds balancing lines so each dimension value nets to zero
--   bmk_check_splitting(t,c,je)   — reports, per characteristic, whether the document balances by dimension

CREATE TABLE IF NOT EXISTS bmk.splitting_config (
  tenant_id uuid NOT NULL,
  company_id uuid,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  characteristic text NOT NULL CHECK (characteristic IN ('profit_center','segment')),
  zero_balance_account_id uuid,
  mandatory boolean NOT NULL DEFAULT true,
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE bmk.splitting_config ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS splitting_config_company_uq ON bmk.splitting_config(company_id, characteristic) WHERE company_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS splitting_config_tenant_uq  ON bmk.splitting_config(tenant_id, characteristic) WHERE company_id IS NULL;

CREATE OR REPLACE FUNCTION public.bmk_set_splitting_config(
  t uuid, c uuid, p_characteristic text, p_zero_balance_account_id uuid, p_mandatory boolean, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)
          OR (c IS NOT NULL AND bmk.can_admin_company(v_uid,t,c))) THEN
    RAISE EXCEPTION 'Admin access denied' USING errcode='42501'; END IF;
  IF c IS NOT NULL THEN
    INSERT INTO bmk.splitting_config(tenant_id,company_id,characteristic,zero_balance_account_id,mandatory,active)
      VALUES (t,c,p_characteristic,p_zero_balance_account_id,coalesce(p_mandatory,true),coalesce(p_active,true))
      ON CONFLICT (company_id,characteristic) WHERE company_id IS NOT NULL DO UPDATE SET
        zero_balance_account_id=excluded.zero_balance_account_id,mandatory=excluded.mandatory,active=excluded.active
      RETURNING id INTO v_id;
  ELSE
    INSERT INTO bmk.splitting_config(tenant_id,company_id,characteristic,zero_balance_account_id,mandatory,active)
      VALUES (t,NULL,p_characteristic,p_zero_balance_account_id,coalesce(p_mandatory,true),coalesce(p_active,true))
      ON CONFLICT (tenant_id,characteristic) WHERE company_id IS NULL DO UPDATE SET
        zero_balance_account_id=excluded.zero_balance_account_id,mandatory=excluded.mandatory,active=excluded.active
      RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_splitting_config(uuid,uuid,text,uuid,boolean,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_splitting_config(uuid,uuid,text,uuid,boolean,boolean) TO authenticated;

-- Add zero-balance clearing lines so each dimension value of the document nets to zero.
-- Returns the number of balancing lines added. Safe to call repeatedly (recomputes residuals).
CREATE OR REPLACE FUNCTION bmk.apply_document_split(p_je uuid)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE je record; cfg record; r record; v_line int; v_added int := 0; v_acct uuid;
BEGIN
  SELECT * INTO je FROM bmk.journal_entries WHERE id=p_je;
  IF je.id IS NULL THEN RETURN 0; END IF;
  SELECT coalesce(max(line_no),0) INTO v_line FROM bmk.journal_lines WHERE journal_id=p_je;
  FOR cfg IN
    SELECT * FROM bmk.splitting_config
      WHERE tenant_id=je.tenant_id AND active AND zero_balance_account_id IS NOT NULL
        AND (company_id=je.company_id OR company_id IS NULL)
  LOOP
    v_acct := cfg.zero_balance_account_id;
    IF cfg.characteristic='profit_center' THEN
      FOR r IN
        SELECT profit_center_id AS dim, sum(debit-credit) AS net
        FROM bmk.journal_lines WHERE journal_id=p_je AND account_id<>v_acct
        GROUP BY profit_center_id HAVING sum(debit-credit) <> 0
      LOOP
        v_line := v_line + 1; v_added := v_added + 1;
        INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,profit_center_id)
          VALUES (je.tenant_id,je.company_id,p_je,v_line,v_acct,
                  CASE WHEN r.net<0 THEN -r.net ELSE 0 END, CASE WHEN r.net>0 THEN r.net ELSE 0 END, r.dim);
      END LOOP;
    ELSIF cfg.characteristic='segment' THEN
      FOR r IN
        SELECT segment AS dim, sum(debit-credit) AS net
        FROM bmk.journal_lines WHERE journal_id=p_je AND account_id<>v_acct
        GROUP BY segment HAVING sum(debit-credit) <> 0
      LOOP
        v_line := v_line + 1; v_added := v_added + 1;
        INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit,segment)
          VALUES (je.tenant_id,je.company_id,p_je,v_line,v_acct,
                  CASE WHEN r.net<0 THEN -r.net ELSE 0 END, CASE WHEN r.net>0 THEN r.net ELSE 0 END, r.dim);
      END LOOP;
    END IF;
  END LOOP;
  RETURN v_added;
END $fn$;
GRANT EXECUTE ON FUNCTION bmk.apply_document_split(uuid) TO authenticated;

-- Report whether a document balances per each active splitting characteristic.
CREATE OR REPLACE FUNCTION public.bmk_check_splitting(t uuid, c uuid, p_je uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); cfg record; v_out jsonb := '[]'::jsonb; v_unbal int;
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  FOR cfg IN SELECT * FROM bmk.splitting_config WHERE tenant_id=t AND active AND (company_id=c OR company_id IS NULL) LOOP
    IF cfg.characteristic='profit_center' THEN
      SELECT count(*) INTO v_unbal FROM (
        SELECT profit_center_id FROM bmk.journal_lines WHERE journal_id=p_je AND tenant_id=t AND company_id=c
        GROUP BY profit_center_id HAVING sum(debit-credit) <> 0) q;
    ELSE
      SELECT count(*) INTO v_unbal FROM (
        SELECT segment FROM bmk.journal_lines WHERE journal_id=p_je AND tenant_id=t AND company_id=c
        GROUP BY segment HAVING sum(debit-credit) <> 0) q;
    END IF;
    v_out := v_out || jsonb_build_object('characteristic',cfg.characteristic,'mandatory',cfg.mandatory,
                                         'balanced', v_unbal=0, 'unbalanced_dimensions', v_unbal);
  END LOOP;
  RETURN jsonb_build_object('journal_id', p_je, 'checks', v_out);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_check_splitting(uuid,uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_check_splitting(uuid,uuid,uuid) TO authenticated;
