-- ===== 0020 — Reference data: countries + currencies pick-lists =====
-- Group/company creation must pick COUNTRY and BASE CURRENCY from lists (no free typing), to avoid
-- typos and keep reporting consistent. Currency exchange-rate tables, per-company/per-group base
-- currency, and consolidation translation already exist (0003 exchange_rates, 0011 presentation
-- currency, 0017 bmk_group_consolidated_tb, 0018 bmk_save_exchange_rate / bmk_fx_revalue). This
-- migration only adds the master pick-lists + list/maintenance RPCs; it changes no existing flow.
-- Reference masters carry name_en + name_ar (the two platform languages); the platform owner can
-- extend either list from the console via the upsert RPCs — no migration needed for more rows.

-- ---- currencies master: names + active flag, then seed common ISO 4217 codes -------------------
ALTER TABLE bmk.currencies ADD COLUMN IF NOT EXISTS name_en text;
ALTER TABLE bmk.currencies ADD COLUMN IF NOT EXISTS name_ar text;
ALTER TABLE bmk.currencies ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

INSERT INTO bmk.currencies(code, decimals, name_en, name_ar) VALUES
  ('AED',2,'UAE Dirham','درهم إماراتي'),('SAR',2,'Saudi Riyal','ريال سعودي'),
  ('QAR',2,'Qatari Riyal','ريال قطري'),('KWD',3,'Kuwaiti Dinar','دينار كويتي'),
  ('BHD',3,'Bahraini Dinar','دينار بحريني'),('OMR',3,'Omani Rial','ريال عماني'),
  ('EGP',2,'Egyptian Pound','جنيه مصري'),('JOD',3,'Jordanian Dinar','دينار أردني'),
  ('LBP',2,'Lebanese Pound','ليرة لبنانية'),('SYP',2,'Syrian Pound','ليرة سورية'),
  ('IQD',3,'Iraqi Dinar','دينار عراقي'),('YER',2,'Yemeni Rial','ريال يمني'),
  ('SDG',2,'Sudanese Pound','جنيه سوداني'),('LYD',3,'Libyan Dinar','دينار ليبي'),
  ('TND',3,'Tunisian Dinar','دينار تونسي'),('DZD',2,'Algerian Dinar','دينار جزائري'),
  ('MAD',2,'Moroccan Dirham','درهم مغربي'),('MRU',2,'Mauritanian Ouguiya','أوقية موريتانية'),
  ('USD',2,'US Dollar','دولار أمريكي'),('EUR',2,'Euro','يورو'),
  ('GBP',2,'Pound Sterling','جنيه إسترليني'),('CHF',2,'Swiss Franc','فرنك سويسري'),
  ('JPY',0,'Japanese Yen','ين ياباني'),('CNY',2,'Chinese Yuan','يوان صيني'),
  ('INR',2,'Indian Rupee','روبية هندية'),('PKR',2,'Pakistani Rupee','روبية باكستانية'),
  ('TRY',2,'Turkish Lira','ليرة تركية'),('CAD',2,'Canadian Dollar','دولار كندي'),
  ('AUD',2,'Australian Dollar','دولار أسترالي'),('SGD',2,'Singapore Dollar','دولار سنغافوري'),
  ('HKD',2,'Hong Kong Dollar','دولار هونغ كونغ'),('ZAR',2,'South African Rand','راند جنوب أفريقي'),
  ('NGN',2,'Nigerian Naira','نايرا نيجيري'),('KES',2,'Kenyan Shilling','شلن كيني'),
  ('RUB',2,'Russian Ruble','روبل روسي'),('BRL',2,'Brazilian Real','ريال برازيلي'),
  ('MXN',2,'Mexican Peso','بيزو مكسيكي'),('SEK',2,'Swedish Krona','كرونة سويدية'),
  ('NOK',2,'Norwegian Krone','كرونة نرويجية'),('DKK',2,'Danish Krone','كرونة دنماركية'),
  ('PLN',2,'Polish Zloty','زلوتي بولندي'),('IDR',2,'Indonesian Rupiah','روبية إندونيسية'),
  ('MYR',2,'Malaysian Ringgit','رينغيت ماليزي'),('KRW',0,'South Korean Won','وون كوري')
ON CONFLICT (code) DO UPDATE
  SET name_en=COALESCE(bmk.currencies.name_en,excluded.name_en),
      name_ar=COALESCE(bmk.currencies.name_ar,excluded.name_ar);

-- ---- countries master (ISO 3166-1 alpha-2) + seed ----------------------------------------------
CREATE TABLE IF NOT EXISTS bmk.countries (
  code char(2) PRIMARY KEY,
  name_en text NOT NULL,
  name_ar text NOT NULL,
  default_currency text,
  active boolean NOT NULL DEFAULT true
);
ALTER TABLE bmk.countries ENABLE ROW LEVEL SECURITY;

INSERT INTO bmk.countries(code,name_en,name_ar,default_currency) VALUES
  ('AE','United Arab Emirates','الإمارات العربية المتحدة','AED'),
  ('SA','Saudi Arabia','المملكة العربية السعودية','SAR'),
  ('QA','Qatar','قطر','QAR'),('KW','Kuwait','الكويت','KWD'),('BH','Bahrain','البحرين','BHD'),
  ('OM','Oman','عُمان','OMR'),('EG','Egypt','مصر','EGP'),('JO','Jordan','الأردن','JOD'),
  ('LB','Lebanon','لبنان','LBP'),('SY','Syria','سوريا','SYP'),('IQ','Iraq','العراق','IQD'),
  ('YE','Yemen','اليمن','YER'),('SD','Sudan','السودان','SDG'),('LY','Libya','ليبيا','LYD'),
  ('TN','Tunisia','تونس','TND'),('DZ','Algeria','الجزائر','DZD'),('MA','Morocco','المغرب','MAD'),
  ('MR','Mauritania','موريتانيا','MRU'),('SO','Somalia','الصومال','USD'),
  ('DJ','Djibouti','جيبوتي','USD'),('KM','Comoros','جزر القمر','USD'),
  ('PS','Palestine','فلسطين','ILS'),
  ('US','United States','الولايات المتحدة','USD'),('GB','United Kingdom','المملكة المتحدة','GBP'),
  ('FR','France','فرنسا','EUR'),('DE','Germany','ألمانيا','EUR'),('IT','Italy','إيطاليا','EUR'),
  ('ES','Spain','إسبانيا','EUR'),('NL','Netherlands','هولندا','EUR'),('CH','Switzerland','سويسرا','CHF'),
  ('SE','Sweden','السويد','SEK'),('NO','Norway','النرويج','NOK'),('DK','Denmark','الدنمارك','DKK'),
  ('PL','Poland','بولندا','PLN'),('RU','Russia','روسيا','RUB'),('TR','Turkey','تركيا','TRY'),
  ('CN','China','الصين','CNY'),('JP','Japan','اليابان','JPY'),('IN','India','الهند','INR'),
  ('PK','Pakistan','باكستان','PKR'),('KR','South Korea','كوريا الجنوبية','KRW'),
  ('SG','Singapore','سنغافورة','SGD'),('HK','Hong Kong','هونغ كونغ','HKD'),
  ('MY','Malaysia','ماليزيا','MYR'),('ID','Indonesia','إندونيسيا','IDR'),
  ('TH','Thailand','تايلاند','USD'),('VN','Vietnam','فيتنام','USD'),('PH','Philippines','الفلبين','USD'),
  ('AU','Australia','أستراليا','AUD'),('NZ','New Zealand','نيوزيلندا','USD'),
  ('CA','Canada','كندا','CAD'),('BR','Brazil','البرازيل','BRL'),('MX','Mexico','المكسيك','MXN'),
  ('AR','Argentina','الأرجنتين','USD'),('ZA','South Africa','جنوب أفريقيا','ZAR'),
  ('NG','Nigeria','نيجيريا','NGN'),('KE','Kenya','كينيا','KES'),('ET','Ethiopia','إثيوبيا','USD'),
  ('GH','Ghana','غانا','USD')
ON CONFLICT (code) DO NOTHING;

-- ensure ILS exists (referenced by PS) without implying any position — standard ISO currency row
INSERT INTO bmk.currencies(code,decimals,name_en,name_ar) VALUES ('ILS',2,'Shekel','شيكل')
  ON CONFLICT (code) DO NOTHING;

-- ---- pick-list RPC (for country/currency dropdowns) --------------------------------------------
CREATE OR REPLACE FUNCTION public.bmk_reference_lists()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT jsonb_build_object(
    'countries', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'code',code,'name_en',name_en,'name_ar',name_ar,'default_currency',default_currency)
      ORDER BY name_en) FROM bmk.countries WHERE active), '[]'::jsonb),
    'currencies', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'code',code,'decimals',decimals,'name_en',name_en,'name_ar',name_ar)
      ORDER BY code) FROM bmk.currencies WHERE active), '[]'::jsonb));
$fn$;
GRANT EXECUTE ON FUNCTION public.bmk_reference_lists() TO anon, authenticated;

-- ---- platform-owner maintenance: extend either master -----------------------------------------
CREATE OR REPLACE FUNCTION public.bmk_upsert_country(p_code text, p_name_en text, p_name_ar text, p_default_currency text, p_active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  INSERT INTO bmk.countries(code,name_en,name_ar,default_currency,active)
    VALUES (upper(p_code),p_name_en,p_name_ar,nullif(p_default_currency,''),coalesce(p_active,true))
    ON CONFLICT (code) DO UPDATE SET name_en=excluded.name_en,name_ar=excluded.name_ar,
      default_currency=excluded.default_currency,active=excluded.active;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_upsert_country(text,text,text,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_upsert_country(text,text,text,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_upsert_currency(p_code text, p_decimals int, p_name_en text, p_name_ar text, p_active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT bmk.is_platform_admin(v_uid) THEN RAISE EXCEPTION 'Platform access denied' USING errcode='42501'; END IF;
  INSERT INTO bmk.currencies(code,decimals,name_en,name_ar,active)
    VALUES (upper(p_code),coalesce(p_decimals,2),p_name_en,p_name_ar,coalesce(p_active,true))
    ON CONFLICT (code) DO UPDATE SET decimals=excluded.decimals,name_en=excluded.name_en,
      name_ar=excluded.name_ar,active=excluded.active;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_upsert_currency(text,int,text,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_upsert_currency(text,int,text,text,boolean) TO authenticated;

-- ---- exchange-rate workspace (list currencies + recent rates for the rate-maintenance screen) --
CREATE OR REPLACE FUNCTION public.bmk_fx_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT (bmk.is_group_admin(v_uid,t) OR bmk.is_platform_admin(v_uid)
          OR (c IS NOT NULL AND bmk.can_admin_company(v_uid,t,c))) THEN
    RAISE EXCEPTION 'Admin access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'presentation_currency', (SELECT presentation_currency FROM bmk.tenant_settings WHERE tenant_id=t),
    'currencies', coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'name_en',name_en,'name_ar',name_ar) ORDER BY code)
      FROM bmk.currencies WHERE active), '[]'::jsonb),
    'rates', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',r.id,'from_code',r.from_code,'to_code',r.to_code,'rate_date',r.rate_date,'rate',r.rate::text)
      ORDER BY r.rate_date DESC, r.from_code) FROM bmk.exchange_rates r
      WHERE r.tenant_id=t AND (c IS NULL OR r.company_id=c OR r.company_id IS NULL)
      LIMIT 200), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_fx_workspace(uuid,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_fx_workspace(uuid,uuid) TO authenticated;
