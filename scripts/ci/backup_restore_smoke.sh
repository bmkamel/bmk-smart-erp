#!/usr/bin/env bash
# Isolated GitHub Actions PostgreSQL only. Never points this smoke at production.
set -euo pipefail

if [[ "${GITHUB_ACTIONS:-}" != "true" || "${PGHOST:-}" != "localhost" || "${PGDATABASE:-}" != "postgres" ]]; then
  echo "Refusing backup/restore smoke outside the disposable GitHub Actions PostgreSQL service." >&2
  exit 2
fi

restore_db="bmk_restore_smoke_${GITHUB_RUN_ID:-$$}"
dump_file="${RUNNER_TEMP:-/tmp}/${restore_db}.dump"
cleanup() {
  dropdb --if-exists "$restore_db" >/dev/null 2>&1 || true
  rm -f "$dump_file"
}
trap cleanup EXIT

pg_dump --format=custom --no-owner --no-privileges --file="$dump_file" --dbname="$PGDATABASE"
createdb "$restore_db"
pg_restore --exit-on-error --no-owner --no-privileges --clean --if-exists --dbname="$restore_db" "$dump_file"

psql --dbname="$restore_db" --set ON_ERROR_STOP=1 <<'SQL'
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
  psql --dbname="$1" --tuples-only --no-align --set ON_ERROR_STOP=1 --command \
    "SELECT (SELECT count(*) FROM bmk.tenants)||'|'||
            (SELECT count(*) FROM bmk.journal_entries)||'|'||
            (SELECT count(*) FROM bmk.journal_lines)||'|'||
            (SELECT count(*) FROM bmk.purchase_orders)"
}
source_counts="$(snapshot_counts "$PGDATABASE" | tr -d '[:space:]')"
restored_counts="$(snapshot_counts "$restore_db" | tr -d '[:space:]')"
if [[ "$source_counts" != "$restored_counts" ]]; then
  echo "Restored row counts differ (source=$source_counts restored=$restored_counts)." >&2
  exit 1
fi

echo "PASS: disposable backup restored; critical BMK objects present; tenant/journal/PO row counts match ($source_counts)."
