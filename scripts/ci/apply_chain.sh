#!/usr/bin/env bash
# Apply the full bmk migration chain onto a documented foundation, to prove the database is
# reproducible from the repo (DB-001). Usage: scripts/ci/apply_chain.sh [PSQL_CONN]
# PSQL_CONN defaults to the PG* env vars. Skips the 0000/0001 public demo migrations.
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

echo "==> applying ${#TAGS[@]} migrations in journal order"
for tag in "${TAGS[@]}"; do
  "${PSQL[@]}" -f "$MIG/$tag.sql"
done
echo "==> re-applying the chain to prove idempotency"
for tag in "${TAGS[@]}"; do
  "${PSQL[@]}" -f "$MIG/$tag.sql"
done

echo "==> schema sanity"
"${PSQL[@]}" -c "SELECT 'bmk tables='||count(*) FROM information_schema.tables WHERE table_schema='bmk';"
"${PSQL[@]}" -c "SELECT 'public bmk_* funcs='||count(DISTINCT proname) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND proname LIKE 'bmk\_%';"
echo "==> OK: chain applied + re-applied cleanly (reproducible)."
