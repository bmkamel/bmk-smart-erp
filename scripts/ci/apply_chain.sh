#!/usr/bin/env bash
# Apply the full bmk migration chain onto a documented foundation, to prove the database is
# reproducible from the repo (DB-001). Usage: scripts/ci/apply_chain.sh [PSQL_CONN]
# PSQL_CONN defaults to the PG* env vars. Bootstrap the historical public schema once;
# 0000/0001 are not replayable, but later security migrations require their tables.
set -euo pipefail

CONN="${1:-}"
PSQL=(psql ${CONN:+"$CONN"} -v ON_ERROR_STOP=1 -q)

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MIG="$ROOT/drizzle/migrations"
FIXTURE="$ROOT/scripts/ci/bmk_foundation.test.sql"

echo "==> loading foundation fixture"
"${PSQL[@]}" -f "$FIXTURE"

mapfile -t TAGS < <(python3 - "$MIG/meta/_journal.json" <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))
skip={'0000_financial_core_foundation','0001_cash_management'}
for e in d['entries']:
    if e['tag'] not in skip: print(e['tag'])
PY
)

echo "==> bootstrapping historical public schema from original migrations"
"${PSQL[@]}" -f "$MIG/0000_financial_core_foundation.sql"
"${PSQL[@]}" -f "$MIG/0001_cash_management.sql"

echo "==> applying ${#TAGS[@]} migrations in journal order"
for tag in "${TAGS[@]}"; do
  "${PSQL[@]}" -f "$MIG/$tag.sql"
done
echo "==> running rollback-only Lovable Security branch/module scope regression (0076)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/lovable_security_branch_scope.test.sql"
echo "==> running rollback-only calculation persistence regression (0077)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/calculation_persistence.test.sql"
echo "==> running rollback-only Lovable Security six-finding regression (0078)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/lovable_security_six_scope.test.sql"
echo "==> running rollback-only governed AR/AP settlement regression (0079)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/arap_governed_settlement.test.sql"
echo "==> running rollback-only Lovable Security ten-finding regression (0080)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/lovable_security_ten_scope.test.sql"
echo "==> running rollback-only admin MFA AAL2 regression (0081)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/admin_mfa_aal2.test.sql"
echo "==> running rollback-only Lovable Security current-finding regression (0082)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/lovable_security_current_scope.test.sql"
echo "==> running rollback-only Lovable Security 18-finding regression (0083)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/lovable_security_18_scope.test.sql"
echo "==> running rollback-only inventory transfer lifecycle UAT"
"${PSQL[@]}" -f "$ROOT/scripts/ci/inventory_transfers.test.sql"
echo "==> verifying P0 finance ACLs after migration replay"
"${PSQL[@]}" -f "$ROOT/scripts/ci/p0_finance_security_migration.test.sql"
echo "==> re-applying the chain to prove idempotency"
for tag in "${TAGS[@]}"; do
  "${PSQL[@]}" -f "$MIG/$tag.sql"
done

echo "==> verifying P0 finance ACLs after both migration replays"
"${PSQL[@]}" -f "$ROOT/scripts/ci/p0_finance_security_migration.test.sql"
echo "==> running company posting policy catalog/ACL/gl-gate regression (0073)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/posting_policy.test.sql"
echo "==> running rollback-only legacy bank-statement ACL regression"
"${PSQL[@]}" -f "$ROOT/scripts/ci/legacy_bank_statement_lines_acl_candidate.test.sql"
echo "==> running rollback-only canonical journal lifecycle behavior UAT"
"${PSQL[@]}" -f "$ROOT/scripts/ci/bmk_journal_lifecycle.test.sql"
echo "==> running rollback-only core accounting closing E2E (Group 2)"
"${PSQL[@]}" -f "$ROOT/scripts/ci/core_accounting_closing_e2e.test.sql"
echo "==> verifying legacy audit triggers cannot be redirected by authenticated temporary relations"
"${PSQL[@]}" -f "$ROOT/scripts/ci/legacy_audit_trigger_search_path_candidate.test.sql"
echo "==> checking historical public table restrictions"
"${PSQL[@]}" -c "DO \$\$ DECLARE r text; p text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP FOREACH p IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP IF has_table_privilege(r,'public.cash_accounts',p) OR has_table_privilege(r,'public.fiscal_periods',p) THEN RAISE EXCEPTION 'legacy table access remains: % %',r,p; END IF; END LOOP; FOREACH p IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP IF has_table_privilege(r,'public.bank_reconciliations',p) THEN RAISE EXCEPTION 'legacy reconciliation write remains: % %',r,p; END IF; END LOOP; END LOOP; END \$\$;"
echo "==> schema sanity"
"${PSQL[@]}" -c "SELECT 'bmk tables='||count(*) FROM information_schema.tables WHERE table_schema='bmk';"
"${PSQL[@]}" -c "SELECT 'public bmk_* funcs='||count(DISTINCT proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND proname LIKE 'bmk\_%';"
echo "==> OK: chain applied + re-applied cleanly (reproducible)."
