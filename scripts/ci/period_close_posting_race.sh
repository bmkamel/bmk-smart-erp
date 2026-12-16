#!/usr/bin/env bash
set -euo pipefail

PSQL=(psql -X -v ON_ERROR_STOP=1 -q)
logs="$(mktemp -d)"
close_first_pid=""
post_first_pid=""
cleanup() {
  if [[ -n "$close_first_pid" ]]; then wait "$close_first_pid" 2>/dev/null || true; fi
  if [[ -n "$post_first_pid" ]]; then wait "$post_first_pid" 2>/dev/null || true; fi
  rm -rf "$logs"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

"${PSQL[@]}" <<'SQL'
DO $fixture_guard$
BEGIN
  IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
    RAISE EXCEPTION 'Disposable authentication fixture required';
  END IF;
END $fixture_guard$;

CREATE TABLE public.ci_period_close_posting_race_fixture (
  scenario text PRIMARY KEY,
  tenant_id uuid NOT NULL,
  company_id uuid NOT NULL,
  auth_user_id uuid NOT NULL,
  user_id uuid NOT NULL,
  fiscal_year_id uuid NOT NULL,
  next_fiscal_year_id uuid NOT NULL,
  period_id uuid NOT NULL,
  cash_account_id uuid NOT NULL,
  equity_account_id uuid NOT NULL,
  retained_earnings_account_id uuid NOT NULL
);

DO $seed$
DECLARE
  item record;
  v_t uuid; v_g uuid; v_c uuid; v_auth uuid; v_user uuid;
  v_fy uuid; v_next_fy uuid; v_period uuid; v_next_period uuid;
  v_cash uuid; v_equity uuid; v_retained uuid;
BEGIN
  INSERT INTO bmk.currencies(code,decimals) VALUES ('AED',2) ON CONFLICT (code) DO NOTHING;
  INSERT INTO bmk.roles(code) VALUES ('journal_poster') ON CONFLICT (code) DO NOTHING;
  INSERT INTO bmk.permissions(code) VALUES ('journal.post') ON CONFLICT (code) DO NOTHING;
  INSERT INTO bmk.role_permissions(role_code,permission_code)
    VALUES ('journal_poster','journal.post') ON CONFLICT DO NOTHING;

  FOR item IN SELECT * FROM (VALUES ('close-first'),('post-first')) AS scenarios(name) LOOP
    v_t:=gen_random_uuid(); v_g:=gen_random_uuid(); v_c:=gen_random_uuid();
    v_auth:=gen_random_uuid(); v_user:=gen_random_uuid();
    v_fy:=gen_random_uuid(); v_next_fy:=gen_random_uuid();
    v_period:=gen_random_uuid(); v_next_period:=gen_random_uuid();
    v_cash:=gen_random_uuid(); v_equity:=gen_random_uuid(); v_retained:=gen_random_uuid();

    INSERT INTO bmk.tenants(id,code,name)
      VALUES(v_t,'RACE-'||substr(v_t::text,1,8),'Close and posting race');
    INSERT INTO bmk.business_groups(tenant_id,id,code,name)
      VALUES(v_t,v_g,'RACE-GROUP','Close and posting race');
    INSERT INTO bmk.companies(tenant_id,id,group_id,code,name,base_currency)
      VALUES(v_t,v_c,v_g,'RACE-COMPANY','Close and posting race','AED');
    INSERT INTO auth.users(id,email)
      VALUES(v_auth,'race-'||v_auth::text||'@example.invalid');
    INSERT INTO bmk.users(id,display_name) VALUES(v_user,'Race poster');
    INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES(v_auth,v_user);
    INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES(v_t,v_user,true);
    INSERT INTO bmk.role_assignments(tenant_id,user_id,role_code,company_id)
      VALUES(v_t,v_user,'journal_poster',v_c);

    INSERT INTO bmk.fiscal_years(tenant_id,company_id,id,code,starts_on,ends_on,closed)
      VALUES(v_t,v_c,v_fy,'2026',DATE '2026-01-01',DATE '2026-12-31',false),
            (v_t,v_c,v_next_fy,'2027',DATE '2027-01-01',DATE '2027-12-31',false);
    INSERT INTO bmk.fiscal_periods(tenant_id,company_id,id,fiscal_year_id,code,starts_on,ends_on,is_open)
      VALUES(v_t,v_c,v_period,v_fy,'2026',DATE '2026-01-01',DATE '2026-12-31',true),
            (v_t,v_c,v_next_period,v_next_fy,'2027',DATE '2027-01-01',DATE '2027-12-31',true);
    INSERT INTO bmk.chart_of_accounts(
      tenant_id,company_id,id,code,name,active,is_postable,account_category,normal_side,open_item_managed
    ) VALUES
      (v_t,v_c,v_cash,'1000','Race cash',true,true,'ASSET','D',false),
      (v_t,v_c,v_equity,'3000','Race capital',true,true,'EQUITY','C',false),
      (v_t,v_c,v_retained,'3200','Retained earnings',true,true,'EQUITY','C',false);

    INSERT INTO public.ci_period_close_posting_race_fixture
      (scenario,tenant_id,company_id,auth_user_id,user_id,fiscal_year_id,next_fiscal_year_id,
       period_id,cash_account_id,equity_account_id,retained_earnings_account_id)
      VALUES(item.name,v_t,v_c,v_auth,v_user,v_fy,v_next_fy,v_period,v_cash,v_equity,v_retained);
  END LOOP;
END $seed$;

CREATE OR REPLACE FUNCTION bmk.ci_pause_period_close_posting_race()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $pause$
BEGIN
  IF current_setting('test.race_pause_action',true)=NEW.action THEN
    PERFORM pg_catalog.pg_sleep(2);
  END IF;
  RETURN NEW;
END $pause$;
CREATE TRIGGER ci_period_close_posting_race_pause
  AFTER INSERT ON bmk.audit_events
  FOR EACH ROW EXECUTE FUNCTION bmk.ci_pause_period_close_posting_race();
SQL

fixture="$(${PSQL[@]} -At -F '|' -c "SELECT tenant_id,company_id,auth_user_id,user_id,fiscal_year_id,next_fiscal_year_id,period_id,cash_account_id,equity_account_id,retained_earnings_account_id FROM public.ci_period_close_posting_race_fixture WHERE scenario='close-first'")"
IFS='|' read -r t1 c1 auth1 user1 fy1 next_fy1 period1 cash1 equity1 retained1 <<<"$fixture"
fixture="$(${PSQL[@]} -At -F '|' -c "SELECT tenant_id,company_id,auth_user_id,user_id,fiscal_year_id,next_fiscal_year_id,period_id,cash_account_id,equity_account_id,retained_earnings_account_id FROM public.ci_period_close_posting_race_fixture WHERE scenario='post-first'")"
IFS='|' read -r t2 c2 auth2 user2 fy2 next_fy2 period2 cash2 equity2 retained2 <<<"$fixture"
[[ -n "$t1" && -n "$t2" ]] || fail "fixture IDs were not created"

wait_for_activity() {
  local app="$1" predicate="$2" result
  for _ in $(seq 1 200); do
    result="$("${PSQL[@]}" -At -c "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name='$app' AND $predicate)")"
    [[ "$result" == "t" ]] && return 0
    sleep 0.05
  done
  fail "timed out waiting for PostgreSQL activity '$app' ($predicate)"
}

elapsed_ms() {
  echo $((($2-$1)/1000000))
}

# Close-first: hold the same fiscal-year and period UPDATE locks used by
# bmk_close_fiscal_year, then let its real RPC close while a posting waits.
PGAPPNAME=ci-close-first "${PSQL[@]}" -c "
  BEGIN;
  SELECT set_config('test.uid','$auth1',true);
  SELECT set_config('test.race_pause_action','ledger.year_close',true);
  SELECT public.bmk_close_fiscal_year('$t1','$c1','$fy1','$retained1','$next_fy1');
  COMMIT;" >"$logs/close-first.log" 2>&1 &
close_first_pid=$!
wait_for_activity ci-close-first "wait_event='PgSleep'"

start_ns="$(date +%s%N)"
if PGAPPNAME=ci-post-after-close "${PSQL[@]}" -c "
  BEGIN;
  SELECT set_config('test.uid','$auth1',true);
  SELECT bmk.post_balanced_journal('$t1','$c1',NULL,'$period1',DATE '2026-06-30',
    'CI close-first race', '$user1','ci_period_close_race',NULL,
    jsonb_build_array(jsonb_build_object('account_id','$cash1','debit',10,'credit',0),
                      jsonb_build_object('account_id','$equity1','debit',0,'credit',10)));
  COMMIT;" >"$logs/post-after-close.log" 2>&1; then
  fail "posting unexpectedly succeeded after the close transaction won the period lock"
fi
end_ns="$(date +%s%N)"
[[ "$(elapsed_ms "$start_ns" "$end_ns")" -ge 500 ]] || fail "poster did not wait for the close-first lock"
grep -Fq 'Posting date must be within an open fiscal period' "$logs/post-after-close.log" \
  || fail "close-first posting did not fail with the closed-period guard"
wait "$close_first_pid" || fail "close-first year close failed: $(cat "$logs/close-first.log")"
close_first_pid=""

# Post-first: pause the canonical posting primitive inside its audit insert while
# it still owns the period lock; the actual year-close RPC must wait and close only
# after the balanced posted entry commits.
PGAPPNAME=ci-post-first "${PSQL[@]}" -c "
  BEGIN;
  SELECT set_config('test.uid','$auth2',true);
  SELECT set_config('test.race_pause_action','journal.post',true);
  SELECT bmk.post_balanced_journal('$t2','$c2',NULL,'$period2',DATE '2026-06-30',
    'CI post-first race', '$user2','ci_period_close_race',NULL,
    jsonb_build_array(jsonb_build_object('account_id','$cash2','debit',10,'credit',0),
                      jsonb_build_object('account_id','$equity2','debit',0,'credit',10)));
  COMMIT;" >"$logs/post-first.log" 2>&1 &
post_first_pid=$!
wait_for_activity ci-post-first "wait_event='PgSleep'"

start_ns="$(date +%s%N)"
PGAPPNAME=ci-close-after-post "${PSQL[@]}" -c "
  BEGIN;
  SELECT set_config('test.uid','$auth2',true);
  SELECT set_config('test.race_pause_action','',true);
  SELECT public.bmk_close_fiscal_year('$t2','$c2','$fy2','$retained2','$next_fy2');
  COMMIT;" >"$logs/close-after-post.log" 2>&1 &
close_after_post_pid=$!
wait_for_activity ci-close-after-post "wait_event_type='Lock'"
wait "$post_first_pid" || fail "post-first journal posting failed: $(cat "$logs/post-first.log")"
post_first_pid=""
wait "$close_after_post_pid" || fail "post-first year close failed: $(cat "$logs/close-after-post.log")"
end_ns="$(date +%s%N)"
[[ "$(elapsed_ms "$start_ns" "$end_ns")" -ge 500 ]] || fail "year close did not wait for the posting lock"

"${PSQL[@]}" <<'SQL'
DO $assert$
DECLARE v_close_first record; v_post_first record;
BEGIN
  SELECT * INTO STRICT v_close_first FROM public.ci_period_close_posting_race_fixture WHERE scenario='close-first';
  SELECT * INTO STRICT v_post_first FROM public.ci_period_close_posting_race_fixture WHERE scenario='post-first';
  IF NOT EXISTS (SELECT 1 FROM bmk.fiscal_years WHERE tenant_id=v_close_first.tenant_id
      AND company_id=v_close_first.company_id AND id=v_close_first.fiscal_year_id AND closed)
     OR NOT EXISTS (SELECT 1 FROM bmk.fiscal_periods WHERE tenant_id=v_close_first.tenant_id
      AND company_id=v_close_first.company_id AND id=v_close_first.period_id AND NOT is_open)
     OR EXISTS (SELECT 1 FROM bmk.journal_entries WHERE tenant_id=v_close_first.tenant_id
      AND company_id=v_close_first.company_id AND description='CI close-first race') THEN
    RAISE EXCEPTION 'Close-first race did not close the period and reject the waiting posting atomically';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM bmk.fiscal_years WHERE tenant_id=v_post_first.tenant_id
      AND company_id=v_post_first.company_id AND id=v_post_first.fiscal_year_id AND closed)
     OR NOT EXISTS (SELECT 1 FROM bmk.fiscal_periods WHERE tenant_id=v_post_first.tenant_id
      AND company_id=v_post_first.company_id AND id=v_post_first.period_id AND NOT is_open)
     OR (SELECT count(*) FROM bmk.journal_entries WHERE tenant_id=v_post_first.tenant_id
      AND company_id=v_post_first.company_id AND description='CI post-first race' AND status='POSTED')<>1
     OR (SELECT sum(debit) = 10 AND sum(credit) = 10 AND sum(debit-credit) = 0 FROM bmk.journal_lines jl JOIN bmk.journal_entries je
      ON je.tenant_id=jl.tenant_id AND je.company_id=jl.company_id AND je.id=jl.journal_id
      WHERE je.tenant_id=v_post_first.tenant_id AND je.company_id=v_post_first.company_id
        AND je.description='CI post-first race') IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Post-first race did not retain exactly one balanced journal before close';
  END IF;
  IF (SELECT count(*) FROM bmk.audit_events ae JOIN bmk.journal_entries je
      ON je.tenant_id=ae.tenant_id AND je.company_id=ae.company_id AND je.id=ae.entity_id
      WHERE ae.tenant_id=v_post_first.tenant_id AND ae.company_id=v_post_first.company_id
        AND ae.action='journal.post' AND je.description='CI post-first race')<>1 THEN
    RAISE EXCEPTION 'Post-first race audit event did not reconcile to the unique posted journal';
  END IF;
  RAISE NOTICE 'PASS: close-first rejects the waiting post; post-first makes close wait for one balanced, audited journal';
END $assert$;
DROP TRIGGER ci_period_close_posting_race_pause ON bmk.audit_events;
DROP FUNCTION bmk.ci_pause_period_close_posting_race();
DROP TABLE public.ci_period_close_posting_race_fixture;
SQL

echo "PASS: concurrent period close and posting serialized in both lock orderings"
