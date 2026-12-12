-- Review candidate only; install in a disposable transaction.
DO $guard$
BEGIN
 IF pg_get_functiondef('auth.uid()'::regprocedure) NOT LIKE '%test.uid%' THEN
 RAISE EXCEPTION 'Disposable authentication fixture required';
 END IF;
END $guard$;
-- Explicit approved per-parent segment configuration, never infer from trailing zeros.
-- Example: prefix 110101, width 3, trailing zeros 0.
CREATE TABLE bmk.uecoa_code_ranges (
 tenant_id uuid NOT NULL, company_id uuid NOT NULL, parent_id uuid NOT NULL,
 prefix text NOT NULL CHECK(prefix ~ '^[0-9]{1,8}$'),
 segment_width int NOT NULL CHECK(segment_width BETWEEN 1 AND 8),
 trailing_zeros int NOT NULL CHECK(trailing_zeros BETWEEN 0 AND 7),
 next_value bigint NOT NULL CHECK(next_value>=1),
 PRIMARY KEY(tenant_id,company_id,parent_id),
 CHECK(length(prefix)+segment_width+trailing_zeros=9)
);
CREATE TABLE bmk.uecoa_code_reservations (
 tenant_id uuid NOT NULL, company_id uuid NOT NULL, code text NOT NULL CHECK(code ~ '^[0-9]{9}$'),
 parent_id uuid NOT NULL, reserved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,company_id,code)
);
REVOKE ALL ON bmk.uecoa_code_ranges,bmk.uecoa_code_reservations FROM PUBLIC,anon,authenticated;
CREATE FUNCTION bmk.uecoa_code_reservation_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $fn$
BEGIN RAISE EXCEPTION 'Account code reservation is permanent' USING ERRCODE='42501'; END $fn$;
CREATE TRIGGER uecoa_reservation_no_mutation BEFORE UPDATE OR DELETE ON bmk.uecoa_code_reservations
FOR EACH ROW EXECUTE FUNCTION bmk.uecoa_code_reservation_immutable();
CREATE TRIGGER uecoa_reservation_no_truncate BEFORE TRUNCATE ON bmk.uecoa_code_reservations
FOR EACH STATEMENT EXECUTE FUNCTION bmk.uecoa_code_reservation_immutable();

CREATE FUNCTION bmk.uecoa_allocate_code(t uuid,c uuid,p uuid)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $fn$
DECLARE parent_row bmk.chart_of_accounts%rowtype;
 cfg bmk.uecoa_code_ranges%rowtype; n bigint; ceiling bigint; proposed text; reserved text;
BEGIN
 -- Company-wide lock serializes overlapping ranges; parent lock protects eligibility.
 PERFORM 1 FROM bmk.companies WHERE tenant_id=t AND id=c FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Company missing' USING ERRCODE='22023'; END IF;
 SELECT * INTO parent_row FROM bmk.chart_of_accounts
 WHERE tenant_id=t AND company_id=c AND id=p FOR UPDATE;
 IF NOT FOUND OR parent_row.active IS DISTINCT FROM true OR parent_row.is_postable IS DISTINCT FROM false THEN
 RAISE EXCEPTION 'Parent is missing or ineligible' USING ERRCODE='22023'; END IF;
 SELECT * INTO cfg FROM bmk.uecoa_code_ranges WHERE tenant_id=t AND company_id=c AND parent_id=p FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Parent has no approved numbering configuration' USING ERRCODE='22023'; END IF;
 IF parent_row.code IS DISTINCT FROM cfg.prefix||repeat('0',9-length(cfg.prefix)) THEN
 RAISE EXCEPTION 'Parent code does not match numbering range' USING ERRCODE='22023'; END IF;
 n:=cfg.next_value;
 ceiling:=power(10::numeric,cfg.segment_width)::bigint-1;
 WHILE n<=ceiling LOOP
   proposed:=cfg.prefix||lpad(n::text,cfg.segment_width,'0')||repeat('0',cfg.trailing_zeros);
   IF NOT EXISTS(SELECT 1 FROM bmk.chart_of_accounts WHERE tenant_id=t AND company_id=c AND code=proposed) THEN
     INSERT INTO bmk.uecoa_code_reservations(tenant_id,company_id,code,parent_id)
     VALUES(t,c,proposed,p) ON CONFLICT DO NOTHING RETURNING code INTO reserved;
     IF reserved IS NOT NULL THEN
       UPDATE bmk.uecoa_code_ranges SET next_value=n+1 WHERE tenant_id=t AND company_id=c AND parent_id=p;
       RETURN reserved;
     END IF;
   END IF;
   n:=n+1;
 END LOOP;
 RAISE EXCEPTION 'Account numbering range exhausted' USING ERRCODE='22023';
END $fn$;
REVOKE ALL ON FUNCTION bmk.uecoa_allocate_code(uuid,uuid,uuid),bmk.uecoa_code_reservation_immutable() FROM PUBLIC,anon,authenticated;
-- Internal allocator only. Future authorized creation RPC must allocate and insert in one
-- transaction. Existing/manual/import paths must be reconciled before production use.
-- Historical retired codes must be backfilled from verified evidence before activation.
