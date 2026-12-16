#!/usr/bin/env bash
# Isolated GitHub Actions PostgreSQL 16 service only. Never points this smoke at production.
set -euo pipefail

if [[ "${GITHUB_ACTIONS:-}" != "true" ]]; then
  echo "Refusing backup/restore smoke outside the disposable GitHub Actions PostgreSQL service." >&2
  exit 2
fi

service_id="$(docker ps --filter ancestor=postgres:16 --format "{{.ID}}" | head -n 1)"
if [[ -z "$service_id" || "$service_id" =~ [^a-fA-F0-9] ]]; then
  echo "Refusing backup/restore smoke outside the disposable GitHub Actions PostgreSQL service." >&2
  exit 2
fi

source_db="${PGDATABASE:-postgres}"
restore_db="bmk_restore_smoke_${GITHUB_RUN_ID:-$$}"
dump_file="${RUNNER_TEMP:-/tmp}/${restore_db}.dump"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cleanup() {
  docker exec "$service_id" dropdb --if-exists -U postgres "$restore_db" >/dev/null 2>&1 || true
  rm -f "$dump_file"
}
trap cleanup EXIT

# Run matching PostgreSQL 16 client binaries inside the PostgreSQL 16 service container.
docker exec "$service_id" pg_dump -U postgres --format=custom --no-owner \
  --dbname="$source_db" > "$dump_file"
docker exec "$service_id" createdb -U postgres --template=template0 "$restore_db"
docker exec -i "$service_id" pg_restore --exit-on-error --no-owner \
  --clean --if-exists -U postgres --dbname="$restore_db" < "$dump_file"

docker exec -i "$service_id" psql -U postgres --dbname="$restore_db" --set ON_ERROR_STOP=1 <<'SQL'
DO $restore$
BEGIN
  IF to_regclass('bmk.journal_entries') IS NULL
     OR to_regclass('bmk.journal_lines') IS NULL
     OR to_regclass('bmk.purchase_orders') IS NULL
     OR to_regprocedure('public.bmk_trial_balance_report(uuid,uuid,date,date)') IS NULL THEN
    RAISE EXCEPTION 'Restored database is missing critical BMK accounting/procurement objects';
  END IF;
END
$restore$;
SQL

snapshot_counts() {
  docker exec "$service_id" psql -U postgres --dbname="$1" --tuples-only --no-align \
    --set ON_ERROR_STOP=1 --command \
    "SELECT (SELECT count(*) FROM bmk.tenants)||'|'||
            (SELECT count(*) FROM bmk.journal_entries)||'|'||
            (SELECT count(*) FROM bmk.journal_lines)||'|'||
            (SELECT count(*) FROM bmk.purchase_orders)"
}
source_counts="$(snapshot_counts "$source_db" | tr -d '[:space:]')"
restored_counts="$(snapshot_counts "$restore_db" | tr -d '[:space:]')"
if [[ "$source_counts" != "$restored_counts" ]]; then
  echo "Restored row counts differ (source=$source_counts restored=$restored_counts)." >&2
  exit 1
fi

# A restore must preserve the P0 API boundary as well as data. Run via the
# runner's psql client so psql \\ir includes resolve from the checked-out test path.
psql --host="${PGHOST:-localhost}" --port="${PGPORT:-5432}" \
  --username="${PGUSER:-postgres}" --dbname="$restore_db" --set ON_ERROR_STOP=1 \
  --file="$root/scripts/ci/p0_finance_security_migration.test.sql"

echo "PASS: PostgreSQL 16 disposable backup restored; BMK objects, tenant/journal/PO counts, and P0 finance ACL/RLS gates match ($source_counts)."
