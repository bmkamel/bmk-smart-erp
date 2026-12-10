-- ===== 0019 — Release 2 foundation =====
-- Additive, idempotent foundations for the R2 batch, built to international ERP standards:
--   (i18n) Multilingual names via a LANGUAGE-KEYED translation model (SAP MAKT / Oracle _TL style),
--          supporting an unlimited number of languages — not fixed per-language columns. Every entity
--          keeps its base `name` as the default/fallback value; `bmk.translations` holds per-language
--          overrides keyed by (entity_type, entity_id, lang, field). The language dimension reuses the
--          existing `bmk.languages` master and per-tenant `bmk.tenant_languages`. This scales to "all
--          countries" and to any translatable field (name, description, …).
--   (D) Dual codes: a configurable, mutable `display_code` on every user-facing coded entity. The
--       existing `code` (and the uuid PK) stay the IMMUTABLE internal linking keys — relationships
--       never depend on display_code, so re-coding for reports/users never breaks links. A
--       per-(tenant[,company],entity_type) numbering scheme generates display codes; the group/company
--       admin sets and may later change the scheme. `next_display_code()` is the generator.
--   (A) Platform settings: a singleton row controlling public self-signup + default trial length.
-- System/enum tables (currencies, languages, roles, permissions, fiscal_years/periods, module codes)
-- are intentionally excluded from display_code — their codes are system keys, not cosmetic.

-- ---- (i18n) language-keyed translations (unlimited languages) ------------------------------------
CREATE TABLE IF NOT EXISTS bmk.translations (
  tenant_id uuid NOT NULL,
  entity_type text NOT NULL,          -- 'group','company','branch','customer','supplier','account','item',...
  entity_id uuid NOT NULL,
  lang text NOT NULL,                 -- language code (references bmk.languages.code)
  field text NOT NULL DEFAULT 'name', -- translatable field: 'name','description',...
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entity_type, entity_id, lang, field)
);
ALTER TABLE bmk.translations ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS translations_tenant_idx ON bmk.translations(tenant_id, entity_type, entity_id);

-- Resolve a field for an entity in a requested language, falling back to the base value.
CREATE OR REPLACE FUNCTION bmk.tr(p_entity_type text, p_entity_id uuid, p_field text, p_lang text, p_fallback text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT coalesce(
    (SELECT value FROM bmk.translations
       WHERE entity_type=p_entity_type AND entity_id=p_entity_id AND field=p_field AND lang=p_lang),
    p_fallback)
$fn$;
GRANT EXECUTE ON FUNCTION bmk.tr(text,uuid,text,text,text) TO authenticated;

-- Return all translations of a field as a jsonb map {lang: value, ...} (for edit forms).
CREATE OR REPLACE FUNCTION bmk.tr_map(p_entity_type text, p_entity_id uuid, p_field text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT coalesce(jsonb_object_agg(lang, value), '{}'::jsonb) FROM bmk.translations
    WHERE entity_type=p_entity_type AND entity_id=p_entity_id AND field=p_field
$fn$;
GRANT EXECUTE ON FUNCTION bmk.tr_map(text,uuid,text) TO authenticated;

-- Upsert translations for one entity field across languages, passed as jsonb {lang: value, ...}.
-- Called by save RPCs after writing the base row. Empty values are skipped.
CREATE OR REPLACE FUNCTION bmk.set_translations(t uuid, p_entity_type text, p_entity_id uuid, p_field text, p_values jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE k text; v text;
BEGIN
  IF p_values IS NULL THEN RETURN; END IF;
  FOR k, v IN SELECT key, value FROM jsonb_each_text(p_values) LOOP
    IF nullif(v,'') IS NOT NULL THEN
      INSERT INTO bmk.translations(tenant_id,entity_type,entity_id,lang,field,value)
        VALUES (t,p_entity_type,p_entity_id,lower(k),p_field,v)
        ON CONFLICT (entity_type,entity_id,lang,field) DO UPDATE SET value=excluded.value, updated_at=now();
    END IF;
  END LOOP;
END $fn$;
GRANT EXECUTE ON FUNCTION bmk.set_translations(uuid,text,uuid,text,jsonb) TO authenticated;

-- ---- (D) display_code columns (code stays the immutable internal key) ----------------------------
DO $mig$
DECLARE
  cd_tables text[] := ARRAY[
    'business_groups','tenants','companies','branches','customers','suppliers','chart_of_accounts',
    'cost_centers','profit_centers','departments','warehouses','payment_terms','tax_codes',
    'units_of_measure'];
  tb text;
BEGIN
  -- guard each ALTER with to_regclass so the migration is safe on any subset of the foundation
  -- (on the live DB every target table exists and is altered; a missing table is simply skipped).
  FOREACH tb IN ARRAY cd_tables LOOP
    IF to_regclass('bmk.'||tb) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE bmk.%I ADD COLUMN IF NOT EXISTS display_code text', tb);
      EXECUTE format('UPDATE bmk.%I SET display_code = code WHERE display_code IS NULL', tb);
    END IF;
  END LOOP;
  -- items uses `sku` as its internal code; give it a display_code backfilled from sku
  IF to_regclass('bmk.items') IS NOT NULL THEN
    ALTER TABLE bmk.items ADD COLUMN IF NOT EXISTS display_code text;
    UPDATE bmk.items SET display_code = sku WHERE display_code IS NULL;
  END IF;
END $mig$;

-- ---- (D) numbering schemes + generator ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS bmk.numbering_schemes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  company_id uuid,                       -- NULL = tenant-wide default; a company row overrides it
  entity_type text NOT NULL,             -- 'customer','supplier','account','company','branch','item',...
  prefix text NOT NULL DEFAULT '',
  suffix text NOT NULL DEFAULT '',
  separator text NOT NULL DEFAULT '',
  pad int NOT NULL DEFAULT 4,
  seq_next bigint NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE bmk.numbering_schemes ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX IF NOT EXISTS numbering_schemes_company_uq
  ON bmk.numbering_schemes(tenant_id, company_id, entity_type) WHERE company_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS numbering_schemes_tenant_uq
  ON bmk.numbering_schemes(tenant_id, entity_type) WHERE company_id IS NULL;

-- Atomically produce the next display code for (tenant, company, entity_type). Prefers a
-- company-scoped scheme, else the tenant-wide one. Returns NULL when no scheme exists, so callers
-- fall back to the internal code. Locks the scheme row so concurrent inserts never collide.
CREATE OR REPLACE FUNCTION bmk.next_display_code(t uuid, c uuid, p_entity_type text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE s record; v_seq bigint; v_mid text; v_code text;
BEGIN
  SELECT * INTO s FROM bmk.numbering_schemes
    WHERE tenant_id=t AND entity_type=p_entity_type AND active
      AND (company_id = c OR company_id IS NULL)
    ORDER BY (company_id IS NOT NULL) DESC   -- company-scoped wins over tenant-wide
    LIMIT 1
  FOR UPDATE;
  IF s.id IS NULL THEN RETURN NULL; END IF;
  v_seq := s.seq_next;
  UPDATE bmk.numbering_schemes SET seq_next = seq_next + 1, updated_at = now() WHERE id = s.id;
  v_mid := s.prefix;
  IF s.prefix <> '' AND s.separator <> '' THEN v_mid := v_mid || s.separator; END IF;
  v_code := v_mid || lpad(v_seq::text, greatest(s.pad,0), '0');
  IF s.suffix <> '' THEN
    v_code := v_code || CASE WHEN s.separator <> '' THEN s.separator ELSE '' END || s.suffix;
  END IF;
  RETURN v_code;
END $fn$;
GRANT EXECUTE ON FUNCTION bmk.next_display_code(uuid,uuid,text) TO authenticated;

-- Group/company admin: set a numbering scheme for an entity type.
CREATE OR REPLACE FUNCTION public.bmk_set_numbering_scheme(
  t uuid, c uuid, p_entity_type text, p_prefix text, p_suffix text, p_separator text, p_pad int, p_seq_start bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_id uuid;
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)
          OR (c IS NOT NULL AND bmk.can_admin_company(v_uid,t,c))) THEN
    RAISE EXCEPTION 'Admin access denied' USING errcode='42501'; END IF;
  IF nullif(p_entity_type,'') IS NULL THEN RAISE EXCEPTION 'entity_type required' USING errcode='22023'; END IF;
  IF c IS NOT NULL THEN
    INSERT INTO bmk.numbering_schemes(tenant_id,company_id,entity_type,prefix,suffix,separator,pad,seq_next)
      VALUES (t,c,p_entity_type,coalesce(p_prefix,''),coalesce(p_suffix,''),coalesce(p_separator,''),
              coalesce(nullif(p_pad,0),4),greatest(coalesce(p_seq_start,1),1))
      ON CONFLICT (tenant_id,company_id,entity_type) WHERE company_id IS NOT NULL
        DO UPDATE SET prefix=excluded.prefix,suffix=excluded.suffix,separator=excluded.separator,
                      pad=excluded.pad,seq_next=greatest(excluded.seq_next,bmk.numbering_schemes.seq_next),
                      updated_at=now()
      RETURNING id INTO v_id;
  ELSE
    INSERT INTO bmk.numbering_schemes(tenant_id,company_id,entity_type,prefix,suffix,separator,pad,seq_next)
      VALUES (t,NULL,p_entity_type,coalesce(p_prefix,''),coalesce(p_suffix,''),coalesce(p_separator,''),
              coalesce(nullif(p_pad,0),4),greatest(coalesce(p_seq_start,1),1))
      ON CONFLICT (tenant_id,entity_type) WHERE company_id IS NULL
        DO UPDATE SET prefix=excluded.prefix,suffix=excluded.suffix,separator=excluded.separator,
                      pad=excluded.pad,seq_next=greatest(excluded.seq_next,bmk.numbering_schemes.seq_next),
                      updated_at=now()
      RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_numbering_scheme(uuid,uuid,text,text,text,text,int,bigint) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_numbering_scheme(uuid,uuid,text,text,text,text,int,bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_numbering_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)
          OR (c IS NOT NULL AND bmk.can_admin_company(v_uid,t,c))) THEN
    RAISE EXCEPTION 'Admin access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'schemes', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',n.id,'company_id',n.company_id,'entity_type',n.entity_type,'prefix',n.prefix,
        'suffix',n.suffix,'separator',n.separator,'pad',n.pad,'seq_next',n.seq_next,'active',n.active)
      ORDER BY n.entity_type) FROM bmk.numbering_schemes n
      WHERE n.tenant_id=t AND (c IS NULL OR n.company_id=c OR n.company_id IS NULL)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_numbering_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_numbering_workspace(uuid,uuid) TO authenticated;

-- ---- (A) platform settings: public signup toggle + default trial length --------------------------
CREATE TABLE IF NOT EXISTS bmk.platform_settings (
  id boolean PRIMARY KEY DEFAULT true,
  public_signup_enabled boolean NOT NULL DEFAULT true,
  default_trial_days int NOT NULL DEFAULT 90,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT platform_settings_singleton CHECK (id)
);
INSERT INTO bmk.platform_settings(id) VALUES (true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE bmk.platform_settings ENABLE ROW LEVEL SECURITY;

-- readable before auth so the landing can show/hide the "create account" path
CREATE OR REPLACE FUNCTION public.bmk_public_signup_enabled()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT coalesce((SELECT public_signup_enabled FROM bmk.platform_settings WHERE id), true)
$fn$;
GRANT EXECUTE ON FUNCTION public.bmk_public_signup_enabled() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.bmk_set_platform_settings(p_public_signup boolean, p_trial_days int)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  UPDATE bmk.platform_settings SET
    public_signup_enabled = coalesce(p_public_signup, public_signup_enabled),
    default_trial_days = coalesce(nullif(p_trial_days,0), default_trial_days),
    updated_at = now() WHERE id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_set_platform_settings(boolean,int) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_set_platform_settings(boolean,int) TO authenticated;
