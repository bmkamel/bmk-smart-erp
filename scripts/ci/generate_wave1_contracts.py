#!/usr/bin/env python3
"""Generate Wave-1 contract docs from checked-in code only. No invention.

Sources (read-only):
  - drizzle/migrations/*.sql        CREATE TABLE bmk.*  -> data dictionary
  - src/lib/bmk/contract.ts         RPC_SIGNATURES      -> RPC catalogue
  - src/lib/bmk/areas.ts            AREAS               -> units/areas
  - docs/rtm/requirements.json                          -> RTM trace (as-is)
  - docs/blueprint/DECISION_REGISTER_V2.json            -> 190-decision matrix

Outputs (deterministic: no timestamps, source order preserved):
  - docs/contracts/WAVE1_CONTRACTS_AR_EN.md
  - docs/blueprint/DECISION_MATRIX_190_AR_EN.md

Scope limits, stated in the generated docs as well:
  - The data dictionary reflects CREATE TABLE statements only; later
    ALTER TABLE statements are NOT merged in, so it is not a claim about
    the current/live schema.
  - The RPC catalogue reflects contract.ts only, not a live database.
  - Decision -> unit/contract/test links are keyword-based PROPOSALS.
    They are explicitly tagged as proposals, never as acceptance.

Usage:  python3 scripts/ci/generate_wave1_contracts.py [--check]
  --check  regenerate in memory and fail if the files on disk differ.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "drizzle" / "migrations"
CONTRACT_TS = ROOT / "src" / "lib" / "bmk" / "contract.ts"
AREAS_TS = ROOT / "src" / "lib" / "bmk" / "areas.ts"
RTM_JSON = ROOT / "docs" / "rtm" / "requirements.json"
DECISIONS_JSON = ROOT / "docs" / "blueprint" / "DECISION_REGISTER_V2.json"
OUT_CONTRACTS = ROOT / "docs" / "contracts" / "WAVE1_CONTRACTS_AR_EN.md"
OUT_MATRIX = ROOT / "docs" / "blueprint" / "DECISION_MATRIX_190_AR_EN.md"

PROPOSED_TAG = "مقترح — ليس قبولًا / PROPOSED — NOT ACCEPTANCE"
NO_CONTRACT = "— (لا عقد مطابق بالاسم في contract.ts/الجداول؛ يُحدَّد لاحقًا / no name-matching contract in contract.ts/tables; to be specified)"


def esc(text: object) -> str:
    """Escape a value for a Markdown table cell."""
    return re.sub(r"\s+", " ", str(text)).strip().replace("|", "\\|")


# --------------------------------------------------------------------------
# SQL parsing (CREATE TABLE only)
# --------------------------------------------------------------------------
def strip_sql_comments(sql: str) -> str:
    out, i, n = [], 0, len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'":  # string literal, '' is an escaped quote
            j = i + 1
            while j < n:
                if sql[j] == "'":
                    if j + 1 < n and sql[j + 1] == "'":
                        j += 2
                        continue
                    break
                j += 1
            out.append(sql[i : j + 1])
            i = j + 1
        elif sql.startswith("--", i):
            j = sql.find("\n", i)
            i = n if j == -1 else j
        elif sql.startswith("/*", i):
            j = sql.find("*/", i + 2)
            i = n if j == -1 else j + 2
            out.append(" ")
        else:
            out.append(ch)
            i += 1
    return "".join(out)


def balanced(sql: str, start: int, open_ch: str, close_ch: str) -> tuple[str, int]:
    """Return (inner_text, index_after_close) for the group opening at start."""
    assert sql[start] == open_ch
    depth, i, n = 0, start, len(sql)
    while i < n:
        ch = sql[i]
        if ch == "'":
            i += 1
            while i < n:
                if sql[i] == "'":
                    if i + 1 < n and sql[i + 1] == "'":
                        i += 2
                        continue
                    break
                i += 1
        elif ch == '"':
            i = sql.find('"', i + 1)
            if i == -1:
                raise ValueError("unterminated quoted identifier")
        elif ch == open_ch:
            depth += 1
        elif ch == close_ch:
            depth -= 1
            if depth == 0:
                return sql[start + 1 : i], i + 1
        i += 1
    raise ValueError(f"unbalanced {open_ch}{close_ch} from offset {start}")


def split_top_level(body: str) -> list[str]:
    parts, depth, start, i, n = [], 0, 0, 0, len(body)
    while i < n:
        ch = body[i]
        if ch == "'":
            i += 1
            while i < n:
                if body[i] == "'":
                    if i + 1 < n and body[i + 1] == "'":
                        i += 2
                        continue
                    break
                i += 1
        elif ch == '"':
            i = body.find('"', i + 1)
            if i == -1:
                raise ValueError("unterminated quoted identifier")
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        elif ch == "," and depth == 0:
            parts.append(body[start:i])
            start = i + 1
        i += 1
    parts.append(body[start:])
    return [p.strip() for p in parts if p.strip()]


CONSTRAINT_HEADS = {"CONSTRAINT", "PRIMARY", "UNIQUE", "CHECK", "FOREIGN", "EXCLUDE", "LIKE"}


def parse_tables() -> list[dict]:
    tables: list[dict] = []
    pattern = re.compile(
        r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"
        r'(?P<schema>[A-Za-z_]\w*)\.(?P<name>"[^"]+"|[A-Za-z_]\w*)\s*\(',
        re.IGNORECASE,
    )
    for path in sorted(MIGRATIONS.glob("*.sql")):
        sql = strip_sql_comments(path.read_text(encoding="utf-8"))
        for m in pattern.finditer(sql):
            if m.group("schema").lower() != "bmk":
                continue
            body, _ = balanced(sql, m.end() - 1, "(", ")")
            columns, constraints = [], []
            for item in split_top_level(body):
                head = re.match(r'"?([A-Za-z_]\w*)"?', item)
                if head and head.group(1).upper() in CONSTRAINT_HEADS:
                    constraints.append(re.sub(r"\s+", " ", item).strip())
                elif head:
                    rest = item[head.end() :].strip()
                    columns.append(
                        {
                            "name": head.group(1),
                            "definition": re.sub(r"\s+", " ", rest).strip(),
                        }
                    )
                else:
                    raise ValueError(f"unparsable item in {path.name}: {item[:80]!r}")
            tables.append(
                {
                    "table": f"bmk.{m.group('name').strip(chr(34))}",
                    "source": f"drizzle/migrations/{path.name}",
                    "columns": columns,
                    "constraints": constraints,
                }
            )
    names = [t["table"] for t in tables]
    if len(names) != len(set(names)):
        dupes = [n for n, c in Counter(names).items() if c > 1]
        raise ValueError(f"duplicate CREATE TABLE for: {dupes}")
    if not tables:
        raise ValueError("no bmk CREATE TABLE found")
    return tables


# --------------------------------------------------------------------------
# TypeScript parsing (contract.ts / areas.ts)
# --------------------------------------------------------------------------
def parse_rpcs() -> list[dict]:
    text = CONTRACT_TS.read_text(encoding="utf-8")
    start = text.index("export const RPC_SIGNATURES")
    end = text.index("} as const", start)
    block = text[start:end]
    rpcs = []
    for m in re.finditer(r"(?m)^  (bmk_\w+):\s*\[", block):
        inner, _ = balanced(block, m.end() - 1, "[", "]")
        args = re.findall(r'\[\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\]', inner)
        residue = re.sub(r'\[\s*"[^"]+"\s*,\s*"[^"]+"\s*\]', "", inner)
        if residue.strip(" \t\r\n,"):
            raise ValueError(f"unparsable RPC args for {m.group(1)}: {residue!r}")
        rpcs.append({"name": m.group(1), "args": args})
    names = [r["name"] for r in rpcs]
    if len(names) != len(set(names)):
        raise ValueError("duplicate RPC name in contract.ts")
    if not rpcs:
        raise ValueError("no RPC signatures parsed")
    return rpcs


def _ts_string(chunk: str, field: str) -> str:
    m = re.search(rf'\b{field}:\s*"([^"]*)"', chunk)
    if not m:
        raise ValueError(f"areas.ts: missing {field} in chunk {chunk[:80]!r}")
    return m.group(1)


def _ts_string_array(chunk: str, field: str) -> list[str]:
    m = re.search(rf"\b{field}:\s*\[", chunk)
    if not m:
        raise ValueError(f"areas.ts: missing {field}[] in chunk {chunk[:80]!r}")
    inner, _ = balanced(chunk, m.end() - 1, "[", "]")
    return re.findall(r'"([^"]+)"', inner)


def parse_areas() -> list[dict]:
    text = AREAS_TS.read_text(encoding="utf-8")
    block = text[text.index("export const AREAS") : text.index("export const SECTIONS")]
    id_matches = list(re.finditer(r'\bid:\s*"([^"]+)"', block))
    areas = []
    for idx, m in enumerate(id_matches):
        chunk = block[m.start() : id_matches[idx + 1].start() if idx + 1 < len(id_matches) else len(block)]
        areas.append(
            {
                "id": m.group(1),
                "module": _ts_string(chunk, "module"),
                "section": _ts_string(chunk, "section"),
                "en": _ts_string(chunk, "en"),
                "ar": _ts_string(chunk, "ar"),
                "views": _ts_string_array(chunk, "views"),
                "actions": _ts_string_array(chunk, "actions"),
            }
        )
    ids = [a["id"] for a in areas]
    if len(ids) != len(set(ids)) or not areas:
        raise ValueError("duplicate/empty area ids in areas.ts")
    return areas


# --------------------------------------------------------------------------
# Document 1: WAVE1_CONTRACTS_AR_EN.md
# --------------------------------------------------------------------------
def counter_table(title_ar: str, title_en: str, counter: Counter) -> list[str]:
    lines = [f"**{title_ar} / {title_en}**", "", "| القيمة / Value | العدد / Count |", "|---|---:|"]
    for value in sorted(counter, key=lambda v: (-counter[v], str(v))):
        lines.append(f"| `{esc(value)}` | {counter[value]} |")
    lines.append("")
    return lines


def build_contracts_doc(tables, rpcs, areas, rtm) -> str:
    reqs = rtm["requirements"]
    accepted = sum(1 for r in reqs if r.get("accepted") is True)
    total_columns = sum(len(t["columns"]) for t in tables)
    total_args = sum(len(r["args"]) for r in rpcs)
    lines: list[str] = []
    add = lines.append

    add("# عقود الموجة الأولى / Wave 1 Contracts (AR/EN)")
    add("")
    add("> **وثيقة مولّدة آليًا من الكود الفعلي فقط — لا تُحرَّر يدويًا.**")
    add("> **Generated from checked-in code only — do not edit by hand.**")
    add("> إعادة التوليد / Regenerate: `python3 scripts/ci/generate_wave1_contracts.py`")
    add("")
    add("## حدود النطاق / Scope limits (مهم / important)")
    add("")
    add("- قاموس البيانات مأخوذ من عبارات `CREATE TABLE bmk.*` في `drizzle/migrations/*.sql` فقط؛ عبارات `ALTER TABLE` اللاحقة **غير** مدمجة، فهذا ليس ادعاءً عن المخطط الحالي أو الحي.")
    add("- The data dictionary reflects `CREATE TABLE bmk.*` statements in `drizzle/migrations/*.sql` only; later `ALTER TABLE` statements are **not** merged in, so this is not a claim about the current or live schema.")
    add("- كتالوج RPC مأخوذ من `src/lib/bmk/contract.ts` (`RPC_SIGNATURES`) فقط، لا من قاعدة بيانات حية. / The RPC catalogue reflects `src/lib/bmk/contract.ts` (`RPC_SIGNATURES`) only, not a live database.")
    add("- الوحدات مأخوذة من `src/lib/bmk/areas.ts` (`AREAS`) كما هي. / Units are `AREAS` from `src/lib/bmk/areas.ts`, as-is.")
    add("- تتبع RTM منقول من `docs/rtm/requirements.json` كما هو، بلا أي ترقية حالة. / RTM trace is copied from `docs/rtm/requirements.json` as-is, with no status upgraded.")
    add("")
    add("## ملخص الأعداد / Counts")
    add("")
    add("| البند / Item | العدد / Count | المصدر / Source |")
    add("|---|---:|---|")
    add(f"| جداول `bmk.*` (CREATE TABLE) / bmk tables | {len(tables)} | `drizzle/migrations/*.sql` |")
    add(f"| أعمدة معرفة في CREATE TABLE / columns in CREATE TABLE | {total_columns} | `drizzle/migrations/*.sql` |")
    add(f"| RPC في العقد / RPCs in contract | {len(rpcs)} | `src/lib/bmk/contract.ts` |")
    add(f"| وسائط RPC إجمالًا / total RPC arguments | {total_args} | `src/lib/bmk/contract.ts` |")
    add(f"| وحدات/مناطق / areas | {len(areas)} | `src/lib/bmk/areas.ts` |")
    add(f"| متطلبات RTM / RTM requirements | {len(reqs)} | `docs/rtm/requirements.json` |")
    add(f"| متطلبات RTM مقبولة (`accepted=true`) / accepted | {accepted} | `docs/rtm/requirements.json` |")
    add("")

    # 1) Data dictionary
    add("## 1) قاموس البيانات / Data dictionary — `bmk.*`")
    add("")
    add("| # | الجدول / Table | ملف المصدر / Source file | أعمدة / Cols | قيود جدول / Table constraints |")
    add("|---:|---|---|---:|---:|")
    for i, t in enumerate(tables, 1):
        add(f"| {i} | `{t['table']}` | `{t['source']}` | {len(t['columns'])} | {len(t['constraints'])} |")
    add("")
    add("### تفاصيل الأعمدة كما في CREATE TABLE / Column detail as written in CREATE TABLE")
    add("")
    for t in tables:
        add(f"#### `{t['table']}` — `{t['source']}`")
        add("")
        add("| العمود / Column | التعريف كما في المصدر / Definition as in source |")
        add("|---|---|")
        for col in t["columns"]:
            add(f"| `{esc(col['name'])}` | `{esc(col['definition']) or '—'}` |")
        if t["constraints"]:
            add("")
            add("قيود على مستوى الجدول / Table-level constraints:")
            add("")
            for c in t["constraints"]:
                add(f"- `{esc(c)}`")
        add("")

    # 2) RPC catalogue
    add("## 2) كتالوج RPC / RPC catalogue — `src/lib/bmk/contract.ts`")
    add("")
    add("| # | RPC | عدد الوسائط / Args | الوسائط (الاسم:النوع) / Arguments (name:type) |")
    add("|---:|---|---:|---|")
    for i, r in enumerate(rpcs, 1):
        args = ", ".join(f"{name}:{typ}" for name, typ in r["args"]) or "—"
        add(f"| {i} | `{r['name']}` | {len(r['args'])} | `{esc(args)}` |")
    add("")

    # 3) Areas
    add("## 3) الوحدات / Units (areas) — `src/lib/bmk/areas.ts`")
    add("")
    add("| # | id | module | section | EN | عربي | views (RPC) | actions (RPC) |")
    add("|---:|---|---|---|---|---|---|---|")
    for i, a in enumerate(areas, 1):
        views = ", ".join(f"`{v}`" for v in a["views"]) or "—"
        actions = ", ".join(f"`{v}`" for v in a["actions"]) or "—"
        add(
            f"| {i} | `{a['id']}` | `{a['module']}` | `{a['section']}` | {esc(a['en'])} "
            f"| {esc(a['ar'])} | {views} | {actions} |"
        )
    add("")

    # 4) RTM trace
    add("## 4) تتبع RTM / RTM trace — `docs/rtm/requirements.json` (كما هو / as-is)")
    add("")
    add(f"- `as_of`: `{esc(rtm.get('as_of'))}` — `source_commit`: `{esc(rtm.get('source_commit'))}` — `schema_version`: `{esc(rtm.get('schema_version'))}`")
    add(f"- الإجمالي / Total: **{len(reqs)}** — المقبول (`accepted=true`) / Accepted: **{accepted}** — غير المقبول / Not accepted: **{len(reqs) - accepted}**")
    if accepted == 0:
        add("- **لا يوجد أي متطلب مقبول في المصدر (0 مقبول). / No requirement is accepted in the source (0 accepted).**")
    add("")
    for field, ar in [
        ("code", "حالة الكود"),
        ("tests", "حالة الاختبارات"),
        ("ui", "حالة الواجهة"),
        ("live", "حالة الحي"),
        ("domain", "المجال"),
        ("priority", "الأولوية"),
        ("scope", "النطاق"),
    ]:
        lines.extend(counter_table(ar, field, Counter(str(r.get(field)) for r in reqs)))
    add("### كل المتطلبات وحالاتها كما في المصدر / All requirements and statuses as in source")
    add("")
    add("| # | id | domain | priority | scope | code | tests | ui | live | accepted |")
    add("|---:|---|---|---|---|---|---|---|---|---|")
    for i, r in enumerate(reqs, 1):
        add(
            f"| {i} | `{esc(r.get('id'))}` | {esc(r.get('domain'))} | `{esc(r.get('priority'))}` "
            f"| `{esc(r.get('scope'))}` | `{esc(r.get('code'))}` | `{esc(r.get('tests'))}` "
            f"| `{esc(r.get('ui'))}` | `{esc(r.get('live'))}` | `{esc(r.get('accepted'))}` |"
        )
    add("")
    return "\n".join(lines)


# --------------------------------------------------------------------------
# Document 2: DECISION_MATRIX_190_AR_EN.md
# Keyword rules: (keywords, proposed unit, proposed contracts, proposed test)
# Contract refs are validated against contract.ts RPC names and bmk tables;
# a rule may also cite a generated doc, or declare that no name-matching
# contract exists. First matching rule wins; the matched keyword is shown.
# --------------------------------------------------------------------------
RULES: list[tuple[list[str], str, list[str], str]] = [
    (["golden user journey", "accounting uat", "testing architecture", "acceptance gate",
      "rtm", "evidence traceability", "objective progress", "vertical slice"],
     "cross-cutting: QA/evidence (لا وحدة واحدة في areas.ts)",
     ["docs/rtm/requirements.json"],
     "مقترح: acceptance test per slice + RTM evidence review; no acceptance without evidence"),
    (["education", "student", "school", "fee", "assessment", "timetable", "attendance", "teacher"],
     "school / fees / assessments / timetable (areas.ts)",
     ["bmk_education_workspace", "bmk_fees_workspace", "bmk_timetable_workspace"],
     "مقترح: integration test على مسار التسجيل/الرسوم/التقييم + negative scope test"),
    (["industry pack", "industry screens", "industry visual", "industry ai", "operational & industry"],
     "cross-cutting: module catalogue (لا وحدة صناعة في areas.ts)",
     ["bmk_module_catalog", "bmk_set_tenant_modules"],
     "مقترح: entitlement test لتفعيل/تعطيل الحزمة + isolation test بين المستأجرين"),
    (["tax", "vat", "regulatory integration"],
     "tax (areas.ts)",
     ["bmk_tax_workspace", "bmk_vat_return", "bmk_calc_tax", "bmk_set_tenant_country"],
     "مقترح: calculation test بقيم معروفة + country-pack regression test"),
    (["country pack", "country-specific"],
     "tax / reference (areas.ts)",
     ["bmk_set_tenant_country", "bmk_upsert_country", "bmk_reference_lists"],
     "مقترح: pack activation test + reference-data regression test"),
    (["consolidation", "group reporting"],
     "reports (areas.ts)",
     ["bmk_group_consolidated_tb", "bmk_group_overview"],
     "مقترح: consolidation reconciliation test (مجموع الشركات = المجموعة)"),
    (["reporting", "report ", "reports", "dashboard", "kpi", "analytics", "semantic layer",
      "business intelligence", " bi ", "export & scheduled", "lineage", "filters & dimensions"],
     "reports (areas.ts)",
     ["bmk_financial_statements", "bmk_trial_balance_report", "bmk_balances_by_dimension"],
     "مقترح: report-total reconciliation test مقابل دفتر الأستاذ + filter/permission test"),
    (["ai", "agent", "rag", "model registry", "open-weight", "credential vault", "api keys",
      "intelligent routing", "autonomy", "use case specification", "multi-provider", "failover"],
     "cross-cutting: AI (لا وحدة AI في areas.ts)",
     [],
     "مقترح: deterministic-fallback test + human-approval gate test + cost/audit log test"),
    (["universal posting", "posting engine", "shared engines", "enterprise core", "uecoa",
      "chart", "general ledger", "journal", "deterministic accounting", "accounting integrity"],
     "chart / reports (areas.ts)",
     ["bmk_chart_workspace", "bmk_create_journal", "bmk_transition_journal", "bmk_general_ledger"],
     "مقترح: balanced-journal test + unbalanced/closed-period negative test"),
    (["budget"],
     "budgets (areas.ts)",
     ["bmk_budget_workspace", "bmk_budget_vs_actual"],
     "مقترح: budget-vs-actual reconciliation test"),
    (["lease"],
     "leases (areas.ts)",
     ["bmk_leases_workspace", "bmk_lease_schedule", "bmk_post_lease_period"],
     "مقترح: lease schedule amortisation test بقيم معروفة"),
    (["visual asset", "media", "brand", "logo", "icon", "image", "screenshot",
      "intellectual property", "license governance", "asset registry", "asset inventory",
      "asset strategy", "asset classification", "asset lifecycle", "asset acceptance"],
     "cross-cutting: media/brand (لا وحدة في areas.ts)",
     [],
     "مقترح: asset-registry completeness check + licence/tenant-isolation test"),
    (["fixed asset", "depreciation"],
     "assets (areas.ts)",
     ["bmk_assets_workspace", "bmk_run_depreciation", "bmk_dispose_asset"],
     "مقترح: depreciation schedule test بقيم معروفة"),
    (["inventory", "stock"],
     "inventory (areas.ts)",
     ["bmk_inventory_workspace", "bmk_create_stock_movement", "bmk_post_stock_movement"],
     "مقترح: stock movement valuation test + negative-stock guard test"),
    (["procurement", "purchase"],
     "procurement (areas.ts)",
     ["bmk_procurement_workspace", "bmk_save_po", "bmk_approve_po", "bmk_receive_po", "bmk_invoice_po"],
     "مقترح: PO lifecycle integration test + approval SoD test"),
    (["sales"],
     "sales (areas.ts)",
     ["bmk_sales_workspace", "bmk_save_so", "bmk_confirm_so", "bmk_deliver_so", "bmk_invoice_so"],
     "مقترح: SO lifecycle integration test + stock/COGS reconciliation test"),
    (["receivable"],
     "receivables (areas.ts)",
     ["bmk_ar_workspace", "bmk_open_items_workspace", "bmk_clear_items"],
     "مقترح: open-item clearing reconciliation test"),
    (["payable"],
     "payables (areas.ts)",
     ["bmk_ap_workspace", "bmk_open_items_workspace", "bmk_clear_items"],
     "مقترح: open-item clearing reconciliation test"),
    (["business partner", "partner model"],
     "receivables / payables (areas.ts)",
     ["bmk_partners_workspace", "bmk_save_customer", "bmk_save_supplier"],
     "مقترح: partner dedupe/scope test"),
    (["integration", "webhook", "connector", "interoperability", "outbox", "business events",
      "import & export", "data import"],
     "cross-cutting: integration (لا وحدة في areas.ts)",
     ["src/lib/bmk/contract.ts"],
     "مقترح: contract test + idempotency/replay test + failure-recovery test"),
    (["banking", "treasury", "payment integration"],
     "treasury (areas.ts)",
     ["bmk_treasury_workspace", "bmk_save_cash_account"],
     "مقترح: bank reconciliation test + unmatched-line negative test"),
    (["workflow", "approval governance"],
     "cross-cutting: workflow (لا وحدة في areas.ts)",
     ["bmk_workflow_start", "bmk_workflow_act", "bmk_workflow_status"],
     "مقترح: approval-chain test + self-approval SoD negative test"),
    (["setup", "registration", "customer journey", "onboarding", "implementation center"],
     "cross-cutting: setup (لا وحدة setup في areas.ts)",
     ["bmk_setup_draft_save", "bmk_setup_draft_get", "bmk_setup_draft_list", "bmk_signup_group"],
     "مقترح: resumable-setup test (حفظ/استئناف) + duplicate-signup negative test"),
    (["settings"],
     "reference (areas.ts) / cross-cutting settings",
     ["bmk_company_settings_get", "bmk_set_company_settings", "bmk_set_platform_settings"],
     "مقترح: settings scope test (tenant/company) + unauthorised-change negative test"),
    (["module", "catalogue", "catalog", "entitlement", "subscription"],
     "cross-cutting: platform/modules (لا وحدة في areas.ts)",
     ["bmk_module_catalog", "bmk_my_entitlements", "bmk_set_tenant_modules", "bmk_set_company_modules"],
     "مقترح: entitlement gate test (وحدة معطلة = RPC مرفوض)"),
    (["currency", "exchange", "decimal precision", "multi-ledger", "ledger"],
     "fx / reports (areas.ts)",
     ["bmk_fx_workspace", "bmk_save_exchange_rate", "bmk_ledgers_workspace", "bmk_set_ledger"],
     "مقترح: FX revaluation test بقيم معروفة + rounding/precision test"),
    (["numbering", "document lineage", "document sequence"],
     "reference (areas.ts)",
     ["bmk_numbering_workspace", "bmk_set_numbering_scheme", "bmk_set_document_sequence"],
     "مقترح: sequence uniqueness/concurrency test"),
    (["period close", "period-close"],
     "period-close (areas.ts)",
     ["bmk_period_close_workspace", "bmk_start_period_close", "bmk_review_period_close"],
     "مقترح: close-readiness gate test + posting-into-closed-period negative test"),
    (["organization", "ownership model", "tenant", "company model"],
     "cross-cutting: organisation (لا وحدة في areas.ts)",
     ["bmk_group_create_company", "bmk_group_overview", "bmk_provision_tenant"],
     "مقترح: cross-tenant isolation test + scope-escalation negative test"),
    (["database", "schema", "data dictionary", "entity catalogue", "entity crosswalk",
      "duplicate tables", "primary & foreign", "rls", "multi-tenancy", "data isolation",
      "retention", "controlled deletion", "migration", "indexing", "backup",
      "disaster", "data classification", "audit trail", "historical versioning",
      "accounting events", "postgresql", "bmk schema"],
     "cross-cutting: data/database (لا وحدة في areas.ts)",
     ["docs/contracts/WAVE1_CONTRACTS_AR_EN.md"],
     "مقترح: schema-inventory diff test + RLS cross-tenant negative test + migration rollback test"),
    (["api", "rpc", "rest", "idempotency", "developer portal", "service accounts"],
     "cross-cutting: API (لا وحدة في areas.ts)",
     ["src/lib/bmk/contract.ts"],
     "مقترح: RPC contract test (الوسائط/الأنواع) + unauthorised-call negative test"),
    (["security", "iam", "mfa", "rbac", "abac", "permission", "segregation of duties",
      "encryption", "secrets", "owasp", "privacy", "grc", "incident", "sdlc",
      "privileged access", "sessions", "user lifecycle", "defense in depth",
      "continuous control", "exception monitoring"],
     "cross-cutting: security (لا وحدة في areas.ts)",
     ["bmk_my_entitlements", "bmk_add_platform_admin", "bmk_invite_admin"],
     "مقترح: authorisation negative test + SoD test + audit-log assertion"),
    (["translation", "arabic", "rtl", "ltr", "locale", "bilingual", "terminology"],
     "cross-cutting: i18n (لا وحدة في areas.ts)",
     ["bmk.translations", "bmk_reference_lists"],
     "مقترح: AR/EN parity check + RTL rendering test"),
    (["accessibility", "wcag"],
     "cross-cutting: UX (لا وحدة في areas.ts)",
     [],
     "مقترح: WCAG 2.2 AA automated + keyboard/screen-reader manual test"),
    (["screen", "ux", "ui ", "user experience", "launchpad", "navigation", "theme",
      "design system", "component library", "visual identity", "appearance", "workspace",
      "responsive", "search", "command palette", "data grid", "forms", "error handling",
      "screen states", "personalization", "designer"],
     "cross-cutting: UX/screens (لا وحدة في areas.ts)",
     [],
     "مقترح: screen-spec checklist test + empty/error/loading state test"),
    (["mail", "calendar", "meeting"],
     "cross-cutting: collaboration (لا وحدة في areas.ts)",
     [],
     "مقترح: integration test بعد تحديد العقد؛ لا عقد مطابق بالاسم حاليًا"),
    (["performance", "concurrency"],
     "cross-cutting: performance (لا وحدة في areas.ts)",
     [],
     "مقترح: load/concurrency test بحدود معلنة قبل التنفيذ"),
    (["governance", "github", "roadmap", "delivery", "release", "milestone", "blueprint",
      "decision", "review", "coordination", "hourly", "parallel", "dependency", "baseline",
      "commercial readiness", "risk management", "benchmark", "open-source", "consensus",
      "archive", "supersession", "vision", "non-negotiables", "source hierarchy",
      "delegation", "progressive complexity", "specification structure", "documentation",
      "registries", "file structure", "priority", "execution", "development under"],
     "cross-cutting: governance/delivery (لا وحدة في areas.ts)",
     ["docs/blueprint/DECISION_REGISTER_V2.json"],
     "مقترح: governance checklist review + evidence link check (ليس اختبار كود)"),
]


def match_decision(decision_text: str) -> tuple[str, str, list[str], str] | None:
    # Word-boundary matching (optional plural) so short keywords do not fire
    # inside unrelated words: "ai" in mail/trail, "lease" in release,
    # "vat" in private.
    haystack = decision_text.lower()
    for keywords, unit, contracts, test in RULES:
        for kw in keywords:
            pattern = r"(?<![a-z])" + re.escape(kw.strip()) + r"(?:s|es)?(?![a-z])"
            if re.search(pattern, haystack):
                return kw.strip(), unit, contracts, test
    return None


def build_matrix_doc(decisions_doc, rpc_names: set[str], table_names: set[str]) -> tuple[str, int]:
    decisions = decisions_doc["decisions"]
    ids = [d["id"] for d in decisions]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate decision ids")
    # Validate every contract reference in the rules against real code.
    for _kw, _unit, contracts, _test in RULES:
        for ref in contracts:
            if ref in rpc_names or ref in table_names or ref.startswith(("docs/", "src/")):
                continue
            raise ValueError(f"rule references unknown contract: {ref}")

    rows, mapped = [], 0
    for d in decisions:
        hit = match_decision(d["decision"])
        if hit:
            mapped += 1
            keyword, unit, contracts, test = hit
            contract_cell = ", ".join(f"`{c}`" for c in contracts) if contracts else NO_CONTRACT
        else:
            keyword, unit, contract_cell, test = (
                "— (لا مطابقة كلمة مفتاحية / no keyword match)",
                "غير مربوط — يحتاج فرزًا يدويًا / unmapped — manual triage",
                NO_CONTRACT,
                "مقترح: فرز يدوي أولًا ثم تحديد اختبار / manual triage first",
            )
        rows.append((d, keyword, unit, contract_cell, test))

    lines: list[str] = []
    add = lines.append
    add("# مصفوفة القرارات الـ190 / Decision Matrix 190 (AR/EN)")
    add("")
    add("> **وثيقة مولّدة آليًا — لا تُحرَّر يدويًا.** إعادة التوليد / Regenerate:")
    add("> `python3 scripts/ci/generate_wave1_contracts.py`")
    add("")
    add("## تنبيه صريح / Explicit notice")
    add("")
    add(f"- كل ربط في أعمدة «الوحدة/العقد/الاختبار المقترح» هو **{PROPOSED_TAG}**: ربط مقترح بالكلمات المفتاحية فقط، ولا يعني تنفيذًا ولا قبولًا ولا تحققًا.")
    add("- Every unit/contract/test link below is a **keyword-based proposal only** — it does not mean implemented, accepted, or verified.")
    add("- حقول القرار منقولة كما هي من `docs/blueprint/DECISION_REGISTER_V2.json`، بما فيها `implementation_acceptance` وحالتا المراجعة الدقيقة.")
    add("- Decision fields are copied as-is from `docs/blueprint/DECISION_REGISTER_V2.json`, including `implementation_acceptance` and both exact-revision fields.")
    add("- أسماء RPC/الجداول المذكورة كعقود مقترحة موجودة فعليًا في `src/lib/bmk/contract.ts` أو في جداول `bmk.*` (يتحقق السكربت من ذلك ويفشل عند أي اسم غير موجود). حيث لا يوجد عقد مطابق بالاسم يُكتب ذلك صراحة.")
    add("- RPC/table names cited as proposed contracts really exist in `src/lib/bmk/contract.ts` or among `bmk.*` tables (the script validates this and fails on any unknown name). Where no name-matching contract exists, that is stated explicitly.")
    add("")
    add("## ملخص الأعداد / Counts")
    add("")
    add(f"- `date`: `{esc(decisions_doc.get('date'))}` — `status`: `{esc(decisions_doc.get('status'))}`")
    add(f"- إجمالي القرارات / Total decisions: **{len(decisions)}**")
    add(f"- مربوط بكلمة مفتاحية (مقترح) / Keyword-mapped (proposed): **{mapped}** — غير مربوط / Unmapped: **{len(decisions) - mapped}**")
    add("")
    lines.extend(counter_table("حسب القسم", "by section", Counter(str(d.get("section")) for d in decisions)))
    for field in ["owner_design", "chatgpt_design", "baz_exact_revision",
                  "codex_exact_revision", "implementation_acceptance"]:
        lines.extend(counter_table(field, field, Counter(str(d.get(field)) for d in decisions)))
    add("## الجدول الكامل / Full table")
    add("")
    add("| # | id | section | القرار / Decision | owner_design | chatgpt_design | baz_exact_revision | codex_exact_revision | implementation_acceptance | كلمة مفتاحية / Keyword | وحدة مقترحة / Proposed unit | عقد مقترح / Proposed contract | اختبار مقترح / Proposed test | الوسم / Tag |")
    add("|---:|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for i, (d, keyword, unit, contract_cell, test) in enumerate(rows, 1):
        add(
            f"| {i} | `{esc(d['id'])}` | `{esc(d['section'])}` | {esc(d['decision'])} "
            f"| `{esc(d['owner_design'])}` | `{esc(d['chatgpt_design'])}` "
            f"| `{esc(d['baz_exact_revision'])}` | `{esc(d['codex_exact_revision'])}` "
            f"| `{esc(d['implementation_acceptance'])}` | `{esc(keyword)}` "
            f"| {esc(unit)} | {contract_cell} | {esc(test)} | {PROPOSED_TAG} |"
        )
    add("")
    return "\n".join(lines), mapped


def main() -> int:
    check = "--check" in sys.argv[1:]
    tables = parse_tables()
    rpcs = parse_rpcs()
    areas = parse_areas()
    rtm = json.loads(RTM_JSON.read_text(encoding="utf-8"))
    decisions_doc = json.loads(DECISIONS_JSON.read_text(encoding="utf-8"))

    contracts_doc = build_contracts_doc(tables, rpcs, areas, rtm)
    matrix_doc, mapped = build_matrix_doc(
        decisions_doc, {r["name"] for r in rpcs}, {t["table"] for t in tables}
    )

    reqs = rtm["requirements"]
    accepted = sum(1 for r in reqs if r.get("accepted") is True)
    print(f"bmk tables (CREATE TABLE): {len(tables)}")
    print(f"columns in CREATE TABLE:   {sum(len(t['columns']) for t in tables)}")
    print(f"RPCs (contract.ts):        {len(rpcs)}")
    print(f"areas (areas.ts):          {len(areas)}")
    print(f"RTM requirements:          {len(reqs)} (accepted: {accepted})")
    print(f"decisions:                 {len(decisions_doc['decisions'])} "
          f"(keyword-mapped proposed: {mapped}, unmapped: {len(decisions_doc['decisions']) - mapped})")

    outputs = [(OUT_CONTRACTS, contracts_doc), (OUT_MATRIX, matrix_doc)]
    if check:
        stale = [str(p.relative_to(ROOT)) for p, content in outputs
                 if not p.exists() or p.read_text(encoding="utf-8") != content]
        if stale:
            print(f"STALE (regenerate): {stale}", file=sys.stderr)
            return 1
        print("check: both documents are up to date")
        return 0
    for path, content in outputs:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
        print(f"wrote {path.relative_to(ROOT)} ({len(content.splitlines())} lines)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
