-- ===== 0024 — Parallel ledgers (multi-GAAP) =====
-- World-class ERPs keep parallel ledgers so the same company can report under several accounting
-- principles at once — a LEADING ledger (e.g. IFRS) plus non-leading local-GAAP ledgers. Every
-- journal entry carries its ledger; common transactions post to the leading ledger, and
-- principle-specific adjustments are entries tagged to a non-leading ledger (the delta approach).
-- Reporting is then run per ledger. Additive & idempotent.
--
--   bmk.ledgers                 — ledger master (code, principle, is_leading) per tenant/company
--   journal_entries.ledger_id   — the ledger each entry posts to (defaults to the leading ledger)
--   bmk.leading_ledger(t,c)     — resolve the leading ledger (company-specific, else tenant-wide)
--   bmk_set_ledger(...)         — admin: create/update a ledger (one leading per scope)

CREATE TABLE IF NOT EXISTS bmk.ledgers (
  tenant_id uuid NOT NULL,
  company_id uuid,                        -- NULL = applies tenant-wide
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,                     -- '0L' leading, 'L1' local, ...
  name_en text NOT NULL,
  name_ar text NOT NULL,
  accounting_principle text,             -- 'IFRS','LOCAL_GAAP','TAX',...
  is_leading boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE bmk.ledgers ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS ledgers_company_uq ON bmk.ledgers(company_id, code) WHERE company_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ledgers_tenant_uq  ON bmk.ledgers(tenant_id, code) WHERE company_id IS NULL;

ALTER TABLE bmk.journal_entries ADD COLUMN IF NOT EXISTS ledger_id uuid;

-- seed a leading IFRS ledger per tenant (tenant-wide), idempotent
INSERT INTO bmk.ledgers(tenant_id,company_id,code,name_en,name_ar,accounting_principle,is_leading)
SELECT tn.id, NULL, '0L', 'Leading Ledger (IFRS)', 'الدفتر الرئيسي (المعايير الدولية)', 'IFRS', true
FROM bmk.tenants tn
ON CONFLICT (tenant_id, code) WHERE company_id IS NULL DO NOTHING;

-- backfill existing entries onto their tenant's leading ledger
UPDATE bmk.journal_entries je SET ledger_id = l.id
FROM bmk.ledgers l
WHERE je.ledger_id IS NULL AND l.tenant_id = je.tenant_id AND l.company_id IS NULL AND l.is_leading;

CREATE OR REPLACE FUNCTION bmk.leading_ledger(t uuid, c uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT id FROM bmk.ledgers
   WHERE tenant_id=t AND is_leading AND active AND (company_id=c OR company_id IS NULL)
   ORDER BY (company_id IS NOT NULL) DESC LIMIT 1
$fn$;
GRANT EXECUTE ON FUNCTION bmk.leading_ledger(uuid,uuid) TO authenticated;

-- admin: create / update a ledger. Enforces a single leading ledger per scope.
CREATE OR REPLACE FUNCTION public.bmk_set_ledger(
  t uuid, c uuid, p_code text, p_name_en text, p_name_ar text, p_principle text, p_is_leading boolean, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)
          OR (c IS NOT NULL AND bmk.can_admin_company(v_uid,t,c))) THEN
    RAISE EXCEPTION 'Admin access denied' USING errcode='42501'; END IF;
  IF coalesce(p_is_leading,false) THEN
    UPDATE bmk.ledgers SET is_leading=false
      WHERE tenant_id=t AND is_leading AND coalesce(company_id,'00000000-0000-0000-0000-000000000000')
            = coalesce(c,'00000000-0000-0000-0000-000000000000') AND code<>p_code;
  END IF;
  IF c IS NOT NULL THEN
    INSERT INTO bmk.ledgers(tenant_id,company_id,code,name_en,name_ar,accounting_principle,is_leading,active)
      VALUES (t,c,p_code,p_name_en,p_name_ar,nullif(p_principle,''),coalesce(p_is_leading,false),coalesce(p_active,true))
      ON CONFLICT (company_id,code) WHERE company_id IS NOT NULL DO UPDATE SET name_en=excluded.name_en,
        name_ar=excluded.name_ar,accounting_principle=excluded.accounting_principle,
        is_leading=excluded.is_leading,active=excluded.active
      RETURNING id INTO v_id;
  ELSE
    INSERT INTO bmk.ledgers(tenant_id,company_id,code,name_en,name_ar,accounting_principle,is_leading,active)
      VALUES (t,NULL,p_code,p_name_en,p_name_ar,nullif(p_principle,''),coalesce(p_is_leading,false),coalesce(p_active,true))
      ON CONFLICT (tenant_id,code) WHERE company_id IS NULL DO UPDATE SET name_en=excluded.name_en,
        name_ar=excluded.name_ar,accounting_principle=excluded.accounting_principle,
        is_leading=excluded.is_leading,active=excluded.active
      RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_ledger(uuid,uuid,text,text,text,text,boolean,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_ledger(uuid,uuid,text,text,text,text,boolean,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_ledgers_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)
          OR (c IS NOT NULL AND bmk.can_admin_company(v_uid,t,c))) THEN
    RAISE EXCEPTION 'Admin access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'ledgers', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',l.id,'company_id',l.company_id,'code',l.code,'name_en',l.name_en,'name_ar',l.name_ar,
        'principle',l.accounting_principle,'is_leading',l.is_leading,'active',l.active)
      ORDER BY l.is_leading DESC, l.code)
      FROM bmk.ledgers l WHERE l.tenant_id=t AND (c IS NULL OR l.company_id=c OR l.company_id IS NULL)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_ledgers_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_ledgers_workspace(uuid,uuid) TO authenticated;
