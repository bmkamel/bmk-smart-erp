#!/usr/bin/env bash
# Two independent PostgreSQL sessions; dedicated disposable CI database only.
set -euo pipefail
cd "$(dirname "$0")"
psql -X -v ON_ERROR_STOP=1 -Atc "SELECT pg_get_functiondef('auth.uid()'::regprocedure) LIKE '%test.uid%'" | grep -qx t
[[ "${PGHOST:-}" == localhost && "${PGDATABASE:-}" == postgres ]] || exit 1
tmp=$(mktemp -d)
holder=""
cleanup() {
  if [[ -n "$holder" ]]; then kill "$holder" 2>/dev/null || true; wait "$holder" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
# The entire runner database is disposable. Install candidate for this test,
# then remove the trigger/function and fixture rows before snapshot testing.
psql -X -v ON_ERROR_STOP=1 -f candidates/uecoa_reference_lock.sql
ids=$(psql -X -v ON_ERROR_STOP=1 -Atc "SELECT gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()")
IFS='|' read -r t g c a j <<< "$ids"
psql -X -v ON_ERROR_STOP=1 <<SQL
INSERT INTO bmk.tenants(id,code,name) VALUES('$t','LOCK-$t','Lock test');
INSERT INTO bmk.business_groups(tenant_id,id,code,name) VALUES('$t','$g','G','Group');
INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency) VALUES('$t','$c','$g','C','Company','AED');
INSERT INTO bmk.chart_of_accounts(tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side)
VALUES('$t','$c','$a','110101001','Cash',true,true,'ASSET','D');
INSERT INTO bmk.journal_entries(tenant_id,company_id,id,status,entry_date,description)
VALUES('$t','$c','$j','DRAFT',current_date,'Lock test');
SQL
# Hold a reference writer transaction open until the competing lock is tested.
mkfifo "$tmp/input"
exec 3<>"$tmp/input"
psql -X -v ON_ERROR_STOP=1 <"$tmp/input" >"$tmp/holder.log" 2>&1 &
holder=$!
printf '%s\n' "BEGIN;" "INSERT INTO bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit) VALUES('$t','$c','$j',1,'$a',1,0);" "\\echo HOLDER_READY" >&3
for i in $(seq 1 100); do
  if grep -q '^HOLDER_READY$' "$tmp/holder.log"; then break; fi
  kill -0 "$holder" || { cat "$tmp/holder.log"; exit 1; }
  sleep 0.1
done
grep -q '^HOLDER_READY$' "$tmp/holder.log" || { cat "$tmp/holder.log"; exit 1; }
# NOWAIT must return lock_not_available, not an unrelated failure.
psql -X -v ON_ERROR_STOP=1 <<SQL
DO \$test\$
DECLARE blocked boolean:=false;
BEGIN
 BEGIN
  PERFORM 1 FROM bmk.chart_of_accounts WHERE id='$a' AND tenant_id='$t' AND company_id='$c' FOR UPDATE NOWAIT;
 EXCEPTION WHEN lock_not_available THEN blocked:=true;
 END;
 IF NOT blocked THEN RAISE EXCEPTION 'Concurrent reference did not block exclusive account lock'; END IF;
END \$test\$;
SQL
printf '%s\n' "COMMIT;" "\\q" >&3
wait "$holder"
holder=""
exec 3>&-
# Once writer commits, exclusive lock is available and the reference is visible.
psql -X -v ON_ERROR_STOP=1 <<SQL
BEGIN;
DO \$test\$
BEGIN
 PERFORM 1 FROM bmk.chart_of_accounts WHERE id='$a' AND tenant_id='$t' AND company_id='$c' FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account disappeared'; END IF;
 IF NOT EXISTS (SELECT 1 FROM bmk.journal_lines WHERE account_id='$a' AND tenant_id='$t' AND company_id='$c')
 THEN RAISE EXCEPTION 'Committed reference missing'; END IF;
END \$test\$;
ROLLBACK;
DELETE FROM bmk.journal_lines WHERE journal_id='$j' AND tenant_id='$t' AND company_id='$c';
DELETE FROM bmk.journal_entries WHERE id='$j' AND tenant_id='$t' AND company_id='$c';
DELETE FROM bmk.chart_of_accounts WHERE id='$a' AND tenant_id='$t' AND company_id='$c';
DELETE FROM bmk.companies WHERE id='$c' AND tenant_id='$t';
DELETE FROM bmk.business_groups WHERE id='$g' AND tenant_id='$t';
DELETE FROM bmk.tenants WHERE id='$t';
DROP TRIGGER uecoa_lock_journal_account ON bmk.journal_lines;
DROP FUNCTION bmk.uecoa_lock_journal_account();
SQL
echo 'PASS UECOA concurrent GL reference lock'
