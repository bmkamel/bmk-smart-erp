-- Shared table guards for direct and primitive GL posting paths.
-- Period row lock serializes posting with period close. A posted journal's
-- lines may be inserted only in the transaction that posted the journal.
CREATE OR REPLACE FUNCTION bmk.guard_journal_entry_posting()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_start date; v_end date; v_open boolean; v_year_closed boolean; v_ids jsonb;
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.status='POSTED' THEN RAISE EXCEPTION 'Posted journal is immutable' USING errcode='42501'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP='UPDATE' AND OLD.status='POSTED' THEN
    RAISE EXCEPTION 'Posted journal is immutable' USING errcode='42501';
  END IF;
  IF NEW.status='POSTED' THEN
    SELECT fp.starts_on,fp.ends_on,fp.is_open,fy.closed
      INTO v_start,v_end,v_open,v_year_closed
      FROM bmk.fiscal_periods fp
      JOIN bmk.fiscal_years fy ON fy.id=fp.fiscal_year_id
        AND fy.tenant_id=fp.tenant_id AND fy.company_id=fp.company_id
      WHERE fp.id=NEW.period_id AND fp.tenant_id=NEW.tenant_id AND fp.company_id=NEW.company_id
      FOR UPDATE OF fp;
    IF v_start IS NULL OR NOT coalesce(v_open,false) OR coalesce(v_year_closed,true)
      OR NEW.entry_date IS NULL OR NEW.entry_date NOT BETWEEN v_start AND v_end
      THEN RAISE EXCEPTION 'Posting requires a date inside an open fiscal period' USING errcode='22023'; END IF;
    IF NEW.branch_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bmk.branches b
      WHERE b.tenant_id=NEW.tenant_id AND b.company_id=NEW.company_id AND b.id=NEW.branch_id)
      THEN RAISE EXCEPTION 'Posting branch outside company' USING errcode='22023'; END IF;
    v_ids:=coalesce(nullif(current_setting('bmk.posted_journal_ids',true),''),'[]')::jsonb;
    PERFORM set_config('bmk.posted_journal_ids',(v_ids||to_jsonb(NEW.id::text))::text,true);
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION bmk.guard_journal_entry_posting() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bmk_guard_journal_entry_posting ON bmk.journal_entries;
CREATE TRIGGER bmk_guard_journal_entry_posting
  BEFORE INSERT OR UPDATE OR DELETE ON bmk.journal_entries
  FOR EACH ROW EXECUTE FUNCTION bmk.guard_journal_entry_posting();

CREATE OR REPLACE FUNCTION bmk.guard_posted_journal_lines()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_status text; v_ids jsonb;
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') THEN
    IF EXISTS (SELECT 1 FROM bmk.journal_entries je WHERE je.id=OLD.journal_id
      AND je.tenant_id=OLD.tenant_id AND je.company_id=OLD.company_id AND je.status='POSTED')
      THEN RAISE EXCEPTION 'Posted journal lines are immutable' USING errcode='42501'; END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  END IF;
  SELECT je.status INTO v_status
    FROM bmk.journal_entries je WHERE je.id=NEW.journal_id
      AND je.tenant_id=NEW.tenant_id AND je.company_id=NEW.company_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Journal line scope does not match its entry' USING errcode='23503'; END IF;
  IF v_status='POSTED' THEN
    v_ids:=coalesce(nullif(current_setting('bmk.posted_journal_ids',true),''),'[]')::jsonb;
    IF TG_OP='UPDATE' OR NOT (v_ids ? NEW.journal_id::text) THEN
      RAISE EXCEPTION 'Posted journal lines are immutable' USING errcode='42501'; END IF;
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION bmk.guard_posted_journal_lines() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bmk_guard_posted_journal_lines ON bmk.journal_lines;
CREATE TRIGGER bmk_guard_posted_journal_lines
  BEFORE INSERT OR UPDATE OR DELETE ON bmk.journal_lines
  FOR EACH ROW EXECUTE FUNCTION bmk.guard_posted_journal_lines();

CREATE OR REPLACE FUNCTION bmk.guard_journal_truncate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  RAISE EXCEPTION 'Journal tables cannot be truncated' USING errcode='42501';
END $fn$;
REVOKE ALL ON FUNCTION bmk.guard_journal_truncate() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bmk_guard_journal_entries_truncate ON bmk.journal_entries;
CREATE TRIGGER bmk_guard_journal_entries_truncate BEFORE TRUNCATE ON bmk.journal_entries
  FOR EACH STATEMENT EXECUTE FUNCTION bmk.guard_journal_truncate();
DROP TRIGGER IF EXISTS bmk_guard_journal_lines_truncate ON bmk.journal_lines;
CREATE TRIGGER bmk_guard_journal_lines_truncate BEFORE TRUNCATE ON bmk.journal_lines
  FOR EACH STATEMENT EXECUTE FUNCTION bmk.guard_journal_truncate();

-- Deferred because existing direct writers insert the POSTED header before
-- inserting its lines. This validates the complete journal at commit.
CREATE OR REPLACE FUNCTION bmk.validate_posted_journal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_dec int; v_lines bigint; v_bad bigint; v_debit numeric; v_credit numeric;
BEGIN
  IF NEW.status<>'POSTED' THEN RETURN NEW; END IF;
  SELECT coalesce(cur.decimals,2) INTO v_dec FROM bmk.companies co
    LEFT JOIN bmk.currencies cur ON cur.code=co.base_currency
    WHERE co.tenant_id=NEW.tenant_id AND co.id=NEW.company_id;
  IF NOT FOUND OR v_dec NOT BETWEEN 0 AND 8 THEN
    RAISE EXCEPTION 'Journal company or currency precision invalid' USING errcode='22023'; END IF;
  SELECT count(*),count(*) FILTER (WHERE jl.debit IS NULL OR jl.credit IS NULL
      OR jl.debit::text IN ('NaN','Infinity','-Infinity')
      OR jl.credit::text IN ('NaN','Infinity','-Infinity')
      OR jl.debit<0 OR jl.credit<0 OR (jl.debit>0 AND jl.credit>0)
      OR (jl.debit=0 AND jl.credit=0)
      OR jl.debit<>round(jl.debit,v_dec) OR jl.credit<>round(jl.credit,v_dec)),
    coalesce(sum(jl.debit),0),coalesce(sum(jl.credit),0)
    INTO v_lines,v_bad,v_debit,v_credit
    FROM bmk.journal_lines jl WHERE jl.tenant_id=NEW.tenant_id
      AND jl.company_id=NEW.company_id AND jl.journal_id=NEW.id;
  IF v_lines<2 OR v_bad>0 OR v_debit<=0 OR v_debit<>v_credit THEN
    RAISE EXCEPTION 'Posted journal must have valid precise balanced lines' USING errcode='22023'; END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION bmk.validate_posted_journal() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS bmk_posted_journal_balanced ON bmk.journal_entries;
CREATE CONSTRAINT TRIGGER bmk_posted_journal_balanced
  AFTER INSERT OR UPDATE ON bmk.journal_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION bmk.validate_posted_journal();
