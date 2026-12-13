#!/usr/bin/env python3
"""Emit read-only owner preflight SQL; no production DDL or authentication simulation."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
reference = ROOT / "data/finance/BMK_NEXUS_UECOA_V1.1.json"
raw = reference.read_bytes()
rows = json.loads(raw)
assert len(rows) == 396
assert len({r["code"] for r in rows}) == 396
assert sum(r["is_postable"] for r in rows) == 262
assert all(len(r["code"]) == 9 and r["code"].isascii() and r["code"].isdigit() for r in rows)
payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
assert "$uecoa_reference$" not in payload
print("-- Reference SHA256: " + hashlib.sha256(raw).hexdigest())
print("BEGIN READ ONLY;")
print("SET LOCAL statement_timeout = '30s';")
print(f"""
WITH ref AS (
 SELECT * FROM jsonb_to_recordset($uecoa_reference${payload}$uecoa_reference$::jsonb)
 AS x(code text,parent_code text,category text,normal_balance text,is_active boolean,is_postable boolean)
), expected AS (
 SELECT c.tenant_id,c.group_id,c.id company_id,r.*
 FROM bmk.companies c CROSS JOIN ref r
), comparison AS (
 SELECT e.*,a.id account_id,a.parent_id,
 (a.id IS NOT NULL AND coalesce(p.code,'')=e.parent_code
 AND a.account_category=upper(e.category)
 AND a.active=e.is_active AND a.is_postable=e.is_postable
 AND (e.normal_balance='N/A' OR a.normal_side=CASE e.normal_balance WHEN 'Debit' THEN 'D' WHEN 'Credit' THEN 'C' ELSE e.normal_balance END)) IS TRUE AS matches
 FROM expected e LEFT JOIN bmk.chart_of_accounts a
 ON (a.tenant_id,a.company_id,a.code)=(e.tenant_id,e.company_id,e.code)
 LEFT JOIN bmk.chart_of_accounts p ON (p.tenant_id,p.company_id,p.id)=(a.tenant_id,a.company_id,a.parent_id)
)
SELECT tenant_id,group_id,company_id,count(*) expected_accounts,
 count(account_id) matched_codes,count(*) FILTER(WHERE NOT matches) mismatches,
 (SELECT count(*) FROM bmk.chart_of_accounts a WHERE a.tenant_id=x.tenant_id AND a.company_id=x.company_id) actual_accounts,
 (SELECT count(*) FROM bmk.uecoa_code_reservations r WHERE r.tenant_id=x.tenant_id AND r.company_id=x.company_id) reservations,
 (SELECT count(*) FROM bmk.uecoa_code_ranges r WHERE r.tenant_id=x.tenant_id AND r.company_id=x.company_id) ranges
 FROM comparison x GROUP BY tenant_id,group_id,company_id ORDER BY tenant_id,company_id;
SELECT to_regclass('bmk.uecoa_platform_release') platform_release,
 to_regclass('bmk.uecoa_group_templates') group_templates,
 to_regprocedure('public.bmk_uecoa_manage(uuid,uuid,text,jsonb)') management_rpc,
 has_function_privilege('authenticated','public.bmk_uecoa_manage(uuid,uuid,text,jsonb)','EXECUTE') management_enabled,
 has_function_privilege('authenticated','public.bmk_save_account(uuid,uuid,uuid,text,text,uuid,text,boolean)','EXECUTE') legacy_enabled;
ROLLBACK;
""")
