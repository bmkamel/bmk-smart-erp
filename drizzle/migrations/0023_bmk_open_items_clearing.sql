-- ===== 0023 — Open-item management + clearing =====
-- Reconciliation accounts (AR, AP, bank/cash control) are "open-item managed": every posted line on
-- them stays an OPEN ITEM until matched (cleared) against offsetting items — e.g. an invoice cleared
-- by its payment. This is the SAP/Oracle sub-ledger reconciliation model. Additive & idempotent.
--
--   chart_of_accounts.open_item_managed  — marks an account as OI-managed
--   journal_lines.partner_type/partner_id — sub-ledger linkage (customer/supplier) carried on the line
--   bmk.open_items                        — one row per posted line on an OI-managed account
--   bmk.clearings                         — a clearing event grouping matched items
--   trigger create_open_items_on_post     — auto-creates open items when an entry becomes POSTED
--   bmk_clear_items(...)                  — full (net-zero) clearing of a selected set
--   bmk_open_items_workspace(...)         — list open/cleared items per account (+ partner)

ALTER TABLE bmk.chart_of_accounts ADD COLUMN IF NOT EXISTS open_item_managed boolean NOT NULL DEFAULT false;
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS partner_type text;   -- 'customer','supplier',...
ALTER TABLE bmk.journal_lines ADD COLUMN IF NOT EXISTS partner_id uuid;

CREATE TABLE IF NOT EXISTS bmk.clearings (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cleared_on date NOT NULL DEFAULT current_date,
  created_by uuid, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE bmk.clearings ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS bmk.open_items (
  tenant_id uuid NOT NULL, company_id uuid NOT NULL,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  partner_type text, partner_id uuid,
  journal_id uuid NOT NULL, line_no int NOT NULL,
  entry_date date NOT NULL, document_no text,
  amount numeric NOT NULL,              -- functional, signed: debit (+) / credit (-)
  currency text,
  open boolean NOT NULL DEFAULT true,
  clearing_id uuid, cleared_at timestamptz,
  UNIQUE (company_id, journal_id, line_no)
);
ALTER TABLE bmk.open_items ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS open_items_acct_idx ON bmk.open_items(tenant_id, company_id, account_id, open);
CREATE INDEX IF NOT EXISTS open_items_partner_idx ON bmk.open_items(tenant_id, company_id, partner_type, partner_id, open);

-- Create open items for the OI-managed lines of an entry, the moment it becomes POSTED.
CREATE OR REPLACE FUNCTION bmk.create_open_items_on_post()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF NEW.status = 'POSTED' AND (OLD.status IS DISTINCT FROM 'POSTED') THEN
    INSERT INTO bmk.open_items(tenant_id,company_id,account_id,partner_type,partner_id,
                               journal_id,line_no,entry_date,document_no,amount,currency)
    SELECT NEW.tenant_id, NEW.company_id, jl.account_id, jl.partner_type, jl.partner_id,
           jl.journal_id, jl.line_no, NEW.entry_date, NEW.document_no, (jl.debit - jl.credit), jl.txn_currency
    FROM bmk.journal_lines jl
    JOIN bmk.chart_of_accounts a ON a.id = jl.account_id
    WHERE jl.journal_id = NEW.id AND a.open_item_managed
    ON CONFLICT (company_id, journal_id, line_no) DO NOTHING;
  END IF;
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS bmk_create_open_items ON bmk.journal_entries;
CREATE TRIGGER bmk_create_open_items
  AFTER UPDATE OF status ON bmk.journal_entries
  FOR EACH ROW EXECUTE FUNCTION bmk.create_open_items_on_post();

-- Full clearing: a selected set of open items on the SAME account must net to zero (within 0.005);
-- marks them cleared under one clearing record. Residual/partial clearing is a later enhancement.
CREATE OR REPLACE FUNCTION public.bmk_clear_items(t uuid, c uuid, p_item_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_actor uuid := bmk.journal_actor(t,c,NULL,'journal.post');
        v_sum numeric; v_accounts int; v_open int; v_clearing uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Access denied' USING errcode='42501'; END IF;
  IF p_item_ids IS NULL OR array_length(p_item_ids,1) IS NULL THEN RAISE EXCEPTION 'No items' USING errcode='22023'; END IF;
  SELECT count(*), count(DISTINCT account_id), coalesce(sum(amount),0)
    INTO v_open, v_accounts, v_sum
  FROM bmk.open_items WHERE id = ANY(p_item_ids) AND tenant_id=t AND company_id=c AND open;
  IF v_open <> array_length(p_item_ids,1) THEN RAISE EXCEPTION 'Some items not found or already cleared' USING errcode='22023'; END IF;
  IF v_accounts <> 1 THEN RAISE EXCEPTION 'Items must be on the same account' USING errcode='22023'; END IF;
  IF abs(v_sum) > 0.005 THEN RAISE EXCEPTION 'Selected items do not net to zero (residual %)', v_sum USING errcode='22023'; END IF;
  INSERT INTO bmk.clearings(tenant_id,company_id,created_by) VALUES (t,c,v_actor) RETURNING id INTO v_clearing;
  UPDATE bmk.open_items SET open=false, clearing_id=v_clearing, cleared_at=now()
    WHERE id = ANY(p_item_ids) AND tenant_id=t AND company_id=c;
  INSERT INTO bmk.audit_events(tenant_id,id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id,occurred_at)
    VALUES (t,gen_random_uuid(),c,NULL,v_actor,'ledger.clear','clearing',v_clearing,gen_random_uuid(),now());
  RETURN v_clearing;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_clear_items(uuid,uuid,uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_clear_items(uuid,uuid,uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.bmk_open_items_workspace(t uuid, c uuid, p_account_id uuid, p_only_open boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read');
BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'oi_accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.open_item_managed AND a.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id',o.id,'account_id',o.account_id,'partner_type',o.partner_type,'partner_id',o.partner_id,
        'entry_date',o.entry_date,'document_no',o.document_no,'amount',o.amount::text,'currency',o.currency,
        'open',o.open) ORDER BY o.entry_date, o.document_no)
      FROM bmk.open_items o
      WHERE o.tenant_id=t AND o.company_id=c
        AND (p_account_id IS NULL OR o.account_id=p_account_id)
        AND (NOT coalesce(p_only_open,true) OR o.open)), '[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_open_items_workspace(uuid,uuid,uuid,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bmk_open_items_workspace(uuid,uuid,uuid,boolean) TO authenticated;
