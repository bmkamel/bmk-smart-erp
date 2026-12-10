-- ===== 0022 — Document types + gapless legal numbering =====
-- World-class ERPs assign every posted financial document a GAPLESS, sequential legal number per
-- (company, document type, fiscal year) — a statutory/VAT requirement in most jurisdictions (GCC VAT,
-- EU, etc.). This is distinct from the cosmetic `display_code` (0019): legal numbers must be gapless
-- and are allocated at POSTING time. Additive & idempotent.
--
--   bmk.document_types      — master of document categories per module (JV, AR invoice, AP invoice, …)
--   bmk.document_sequences  — gapless counter per (company, doc_type, fiscal_year)
--   bmk.next_document_number(...) — atomic allocator (locks the row), returns the formatted number
--   journal_entries.document_type / document_no — the assigned legal number (set by the post step)

CREATE TABLE IF NOT EXISTS bmk.document_types (
  tenant_id uuid NOT NULL,
  company_id uuid,                       -- NULL = tenant-wide default type
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,                    -- 'JV','ARINV','APINV','RCPT','PYMT',...
  name_en text NOT NULL,
  name_ar text NOT NULL,
  module text NOT NULL DEFAULT 'gl',
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE bmk.document_types ENABLE ROW LEVEL SECURITY;
-- tenant-wide defaults (company_id NULL) are unique per (tenant, code); company types per (company, code)
CREATE UNIQUE INDEX IF NOT EXISTS document_types_company_uq
  ON bmk.document_types(company_id, code) WHERE company_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS document_types_tenant_uq
  ON bmk.document_types(tenant_id, code) WHERE company_id IS NULL;

CREATE TABLE IF NOT EXISTS bmk.document_sequences (
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  doc_type text NOT NULL,
  fiscal_year_id uuid NOT NULL,
  prefix text NOT NULL DEFAULT '',
  separator text NOT NULL DEFAULT '-',
  pad int NOT NULL DEFAULT 5,
  next_no bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, doc_type, fiscal_year_id)
);
ALTER TABLE bmk.document_sequences ENABLE ROW LEVEL SECURITY;

-- Allocate the next gapless legal number. Creates the per-year sequence on first use (prefix defaults
-- to the doc_type + the fiscal year code). Locks the row so numbers are gapless and unique.
CREATE OR REPLACE FUNCTION bmk.next_document_number(t uuid, c uuid, p_doc_type text, p_fiscal_year_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE s record; v_no bigint; v_year text;
BEGIN
  SELECT * INTO s FROM bmk.document_sequences
    WHERE company_id=c AND doc_type=p_doc_type AND fiscal_year_id=p_fiscal_year_id FOR UPDATE;
  IF s.company_id IS NULL THEN
    SELECT code INTO v_year FROM bmk.fiscal_years WHERE id=p_fiscal_year_id;
    INSERT INTO bmk.document_sequences(tenant_id,company_id,doc_type,fiscal_year_id,prefix,next_no)
      VALUES (t,c,p_doc_type,p_fiscal_year_id, p_doc_type||coalesce('/'||v_year,''), 1)
      RETURNING * INTO s;
  END IF;
  v_no := s.next_no;
  UPDATE bmk.document_sequences SET next_no = next_no + 1, updated_at=now()
    WHERE company_id=c AND doc_type=p_doc_type AND fiscal_year_id=p_fiscal_year_id;
  RETURN s.prefix || s.separator || lpad(v_no::text, greatest(s.pad,0), '0');
END $fn$;
GRANT EXECUTE ON FUNCTION bmk.next_document_number(uuid,uuid,text,uuid) TO authenticated;

-- legal number on the journal entry (document header)
ALTER TABLE bmk.journal_entries ADD COLUMN IF NOT EXISTS document_type text;
ALTER TABLE bmk.journal_entries ADD COLUMN IF NOT EXISTS document_no text;
CREATE UNIQUE INDEX IF NOT EXISTS journal_entries_docno_uq
  ON bmk.journal_entries(company_id, document_type, document_no)
  WHERE document_no IS NOT NULL;

-- admin: configure a document type and (optionally) its per-year sequence format
CREATE OR REPLACE FUNCTION public.bmk_set_document_type(
  t uuid, c uuid, p_code text, p_name_en text, p_name_ar text, p_module text, p_active boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)
          OR (c IS NOT NULL AND bmk.can_admin_company(v_uid,t,c))) THEN
    RAISE EXCEPTION 'Admin access denied' USING errcode='42501'; END IF;
  IF c IS NOT NULL THEN
    INSERT INTO bmk.document_types(tenant_id,company_id,code,name_en,name_ar,module,active)
      VALUES (t,c,p_code,p_name_en,p_name_ar,coalesce(nullif(p_module,''),'gl'),coalesce(p_active,true))
      ON CONFLICT (company_id,code) WHERE company_id IS NOT NULL DO UPDATE SET name_en=excluded.name_en,
        name_ar=excluded.name_ar,module=excluded.module,active=excluded.active
      RETURNING id INTO v_id;
  ELSE
    INSERT INTO bmk.document_types(tenant_id,company_id,code,name_en,name_ar,module,active)
      VALUES (t,NULL,p_code,p_name_en,p_name_ar,coalesce(nullif(p_module,''),'gl'),coalesce(p_active,true))
      ON CONFLICT (tenant_id,code) WHERE company_id IS NULL DO UPDATE SET name_en=excluded.name_en,
        name_ar=excluded.name_ar,module=excluded.module,active=excluded.active
      RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_document_type(uuid,uuid,text,text,text,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_document_type(uuid,uuid,text,text,text,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_set_document_sequence(
  t uuid, c uuid, p_doc_type text, p_fiscal_year_id uuid, p_prefix text, p_separator text, p_pad int, p_next_no bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)
          OR (c IS NOT NULL AND bmk.can_admin_company(v_uid,t,c))) THEN
    RAISE EXCEPTION 'Admin access denied' USING errcode='42501'; END IF;
  INSERT INTO bmk.document_sequences(tenant_id,company_id,doc_type,fiscal_year_id,prefix,separator,pad,next_no)
    VALUES (t,c,p_doc_type,p_fiscal_year_id,coalesce(p_prefix,''),coalesce(nullif(p_separator,''),'-'),
            coalesce(nullif(p_pad,0),5),greatest(coalesce(p_next_no,1),1))
    ON CONFLICT (company_id,doc_type,fiscal_year_id) DO UPDATE SET prefix=excluded.prefix,
      separator=excluded.separator,pad=excluded.pad,
      next_no=greatest(excluded.next_no,bmk.document_sequences.next_no),updated_at=now();
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_document_sequence(uuid,uuid,text,uuid,text,text,int,bigint) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_document_sequence(uuid,uuid,text,uuid,text,text,int,bigint) TO authenticated;

-- seed the common default document types tenant-wide for existing tenants (idempotent)
INSERT INTO bmk.document_types(tenant_id,company_id,code,name_en,name_ar,module)
SELECT tn.id, NULL, d.code, d.en, d.ar, d.module
FROM bmk.tenants tn
CROSS JOIN (VALUES
  ('JV','Journal Voucher','سند قيد','gl'),
  ('ARINV','Sales Invoice','فاتورة مبيعات','ar'),
  ('APINV','Purchase Invoice','فاتورة مشتريات','ap'),
  ('RCPT','Receipt','سند قبض','treasury'),
  ('PYMT','Payment','سند صرف','treasury')
) AS d(code,en,ar,module)
ON CONFLICT (tenant_id,code) WHERE company_id IS NULL DO NOTHING;
