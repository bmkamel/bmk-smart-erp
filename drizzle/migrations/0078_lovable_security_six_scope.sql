-- 0078 — Lovable Security six-finding scope closure (code only).
-- Invite scope, remaining 0041 workspaces, former-admin posting policy,
-- deleted/inactive collaborators (0011/0046), and disabled chart access.
-- No live application is performed by merging this file.

ALTER TABLE bmk.admin_invites
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
UPDATE bmk.admin_invites
SET expires_at = created_at + interval '14 days'
WHERE expires_at IS NULL;
ALTER TABLE bmk.admin_invites
  ALTER COLUMN expires_at SET DEFAULT (now() + interval '14 days');

-- An explicit company disable wins even for an otherwise unmanaged tenant.
CREATE OR REPLACE FUNCTION bmk.company_module_enabled(t uuid, c uuid, p_module text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT EXISTS (SELECT 1 FROM bmk.companies WHERE id=c AND tenant_id=t)
    AND EXISTS (SELECT 1 FROM bmk.modules WHERE code=p_module AND active)
    AND NOT EXISTS (
      SELECT 1 FROM bmk.company_module_activations
      WHERE tenant_id=t AND company_id=c AND module_code=p_module AND NOT enabled)
    AND NOT EXISTS (
      SELECT 1 FROM bmk.tenant_module_subscriptions
      WHERE tenant_id=t AND module_code=p_module AND NOT enabled)
    AND CASE
      WHEN NOT EXISTS (SELECT 1 FROM bmk.tenant_subscriptions WHERE tenant_id=t) THEN true
      ELSE bmk.subscription_active(t)
        AND EXISTS (
          SELECT 1 FROM bmk.tenant_module_subscriptions
          WHERE tenant_id=t AND module_code=p_module AND enabled)
    END
$fn$;

-- A group-admin assignment is scoped by its group/company/branch. A branch-scoped
-- assignment is not a company administrator. Deleted/inactive membership never counts.
CREATE OR REPLACE FUNCTION bmk.group_admin_can_company(p_uid uuid, t uuid, c uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
    JOIN bmk.tenant_memberships m
      ON m.tenant_id=ra.tenant_id AND m.user_id=ra.user_id AND m.active
    JOIN bmk.companies co ON co.id=c AND co.tenant_id=t
    WHERE ui.auth_user_id=p_uid AND ra.tenant_id=t AND ra.role_code='group_admin'
      AND ra.branch_id IS NULL
      AND (ra.company_id IS NULL OR ra.company_id=c)
      AND (ra.group_id IS NULL OR ra.group_id=co.group_id)
  )
$fn$;
REVOKE ALL ON FUNCTION bmk.group_admin_can_company(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION bmk.group_admin_can_company(uuid,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION bmk.can_admin_company(p_uid uuid, t uuid, c uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT EXISTS (SELECT 1 FROM bmk.companies WHERE id=c AND tenant_id=t)
    AND (
      bmk.is_platform_admin(p_uid)
      OR bmk.group_admin_can_company(p_uid,t,c)
      OR EXISTS (
        SELECT 1
        FROM bmk.role_assignments ra
        JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
        JOIN bmk.tenant_memberships m
          ON m.tenant_id=ra.tenant_id AND m.user_id=ra.user_id AND m.active
        JOIN bmk.companies co ON co.id=c AND co.tenant_id=t
        WHERE ui.auth_user_id=p_uid AND ra.tenant_id=t AND ra.company_id=c
          AND ra.role_code='company_admin' AND ra.branch_id IS NULL
          AND (ra.group_id IS NULL OR ra.group_id=co.group_id)
      )
    )
$fn$;

CREATE OR REPLACE FUNCTION bmk.has_role(p_uid uuid, t uuid, c uuid, r text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT EXISTS (
    SELECT 1
    FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
    JOIN bmk.tenant_memberships m
      ON m.tenant_id=ra.tenant_id AND m.user_id=ra.user_id AND m.active
    JOIN bmk.companies co ON co.id=c AND co.tenant_id=t
    WHERE ui.auth_user_id=p_uid AND ra.tenant_id=t AND ra.role_code=r
      AND ra.branch_id IS NULL
      AND (ra.company_id=c OR ra.company_id IS NULL)
      AND (ra.group_id IS NULL OR ra.group_id=co.group_id)
  )
$fn$;

-- Invites: platform/tenant-wide group admin may invite group admins; scoped group
-- admins only inside their company/group; company admins only operational roles
-- in their own company. Company-scoped roles always require that company.
CREATE OR REPLACE FUNCTION public.bmk_invite_admin(t uuid, p_email text, p_role text, p_company_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE
  v_uid uuid := auth.uid(); v_id uuid; v_email text := lower(btrim(coalesce(p_email,'')));
  v_platform boolean := bmk.is_platform_admin(v_uid);
  v_tenant_group_admin boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  IF p_role NOT IN ('company_admin','group_admin','ledger_reader','journal_maker','journal_checker','journal_poster') THEN
    RAISE EXCEPTION 'Invalid role' USING errcode='22023'; END IF;
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'Invalid email' USING errcode='22023'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM bmk.role_assignments ra
    JOIN bmk.user_identities ui ON ui.user_id=ra.user_id
    JOIN bmk.tenant_memberships m ON m.tenant_id=ra.tenant_id AND m.user_id=ra.user_id AND m.active
    WHERE ui.auth_user_id=v_uid AND ra.tenant_id=t AND ra.role_code='group_admin'
      AND ra.group_id IS NULL AND ra.company_id IS NULL AND ra.branch_id IS NULL
  ) INTO v_tenant_group_admin;

  IF p_role='group_admin' THEN
    IF p_company_id IS NOT NULL THEN
      RAISE EXCEPTION 'Group admin invite must not be company-scoped' USING errcode='22023'; END IF;
    IF NOT (v_platform OR v_tenant_group_admin) THEN
      RAISE EXCEPTION 'Group admin invite denied' USING errcode='42501'; END IF;
  ELSE
    IF p_company_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM bmk.companies WHERE id=p_company_id AND tenant_id=t) THEN
      RAISE EXCEPTION 'Company not in tenant' USING errcode='22023'; END IF;
    IF NOT (
      v_platform
      OR bmk.group_admin_can_company(v_uid,t,p_company_id)
      OR (p_role<>'company_admin' AND bmk.can_admin_company(v_uid,t,p_company_id))
    ) THEN RAISE EXCEPTION 'Invite denied for this company' USING errcode='42501'; END IF;
  END IF;

  INSERT INTO bmk.admin_invites(tenant_id,id,email,role_code,company_id,created_by,expires_at)
  VALUES (t,gen_random_uuid(),v_email,p_role,p_company_id,v_uid,now()+interval '14 days')
  RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_invite_admin(uuid,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_invite_admin(uuid,text,text,uuid) TO authenticated;

-- Claim only a confirmed, unexpired, unrevoked, structurally valid invite.
-- A fresh invite may reactivate a removed collaborator; an old one cannot.
CREATE OR REPLACE FUNCTION public.bmk_claim_invite()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_uid uuid := auth.uid(); v_email text; v_user uuid; inv record; n int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING errcode='42501'; END IF;
  SELECT email INTO v_email FROM auth.users WHERE id=v_uid AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RETURN 0; END IF;
  SELECT user_id INTO v_user FROM bmk.user_identities WHERE auth_user_id=v_uid;
  IF v_user IS NULL THEN
    INSERT INTO bmk.users(id,display_name) VALUES (gen_random_uuid(), split_part(v_email,'@',1)) RETURNING id INTO v_user;
    INSERT INTO bmk.user_identities(auth_user_id,user_id) VALUES (v_uid,v_user);
  END IF;
  FOR inv IN
    SELECT * FROM bmk.admin_invites
    WHERE lower(email)=lower(v_email) AND NOT claimed AND revoked_at IS NULL
      AND expires_at > now()
      AND role_code IN ('company_admin','group_admin','ledger_reader','journal_maker','journal_checker','journal_poster')
      AND ((role_code='group_admin' AND company_id IS NULL AND branch_id IS NULL)
        OR (role_code<>'group_admin' AND company_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM bmk.companies co WHERE co.id=company_id AND co.tenant_id=tenant_id
            AND (group_id IS NULL OR group_id=co.group_id))))
    FOR UPDATE
  LOOP
    INSERT INTO bmk.tenant_memberships(tenant_id,user_id,active) VALUES (inv.tenant_id,v_user,true)
      ON CONFLICT (tenant_id,user_id) DO UPDATE SET active=true;
    IF NOT EXISTS (
      SELECT 1 FROM bmk.role_assignments
      WHERE tenant_id=inv.tenant_id AND user_id=v_user AND role_code=inv.role_code
        AND group_id IS NOT DISTINCT FROM inv.group_id
        AND company_id IS NOT DISTINCT FROM inv.company_id
        AND branch_id IS NOT DISTINCT FROM inv.branch_id) THEN
      INSERT INTO bmk.role_assignments(id,tenant_id,user_id,role_code,group_id,company_id,branch_id)
      VALUES (gen_random_uuid(),inv.tenant_id,v_user,inv.role_code,inv.group_id,inv.company_id,inv.branch_id);
    END IF;
    UPDATE bmk.admin_invites SET claimed=true WHERE id=inv.id;
    n := n + 1;
  END LOOP;
  RETURN n;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_claim_invite() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_claim_invite() TO authenticated;

-- Remaining 0041 workspaces: branch-filter records and never embed the chart
-- when GL is disabled for the company.
CREATE OR REPLACE FUNCTION public.bmk_procurement_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'procurement');
  RETURN jsonb_build_object(
    'purchase_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id',po.id,'po_number',po.po_number,'display_code',po.display_code,'supplier_id',po.supplier_id,'order_date',po.order_date,'status',po.status,'subtotal',po.subtotal::text,'tax_amount',po.tax_amount::text,'total',po.total::text, 'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'line_no',l.line_no,'item_id',l.item_id,'description',l.description,'quantity',l.quantity::text,'unit_price',l.unit_price::text,'received_qty',l.received_qty::text,'invoiced_qty',l.invoiced_qty::text) ORDER BY l.line_no) FROM bmk.purchase_order_lines l WHERE l.po_id=po.id),'[]'::jsonb)) ORDER BY po.order_date DESC, po.po_number) FROM bmk.purchase_orders po WHERE po.tenant_id=t AND po.company_id=c AND (po.branch_id IS NULL OR po.branch_id=b)), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'code',s.code,'name',s.name) ORDER BY s.code) FROM bmk.suppliers s WHERE s.tenant_id=t AND s.company_id=c AND s.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'tracked',i.tracked) ORDER BY i.sku) FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code) FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active AND (w.branch_id IS NULL OR w.branch_id=b)), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb) ELSE '[]'::jsonb END);
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_sales_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,b,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'sales');
  RETURN jsonb_build_object(
    'sales_orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id',so.id,'so_number',so.so_number,'display_code',so.display_code,'customer_id',so.customer_id,'order_date',so.order_date,'status',so.status,'subtotal',so.subtotal::text,'tax_amount',so.tax_amount::text,'total',so.total::text, 'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('id',l.id,'line_no',l.line_no,'item_id',l.item_id,'description',l.description,'quantity',l.quantity::text,'unit_price',l.unit_price::text,'delivered_qty',l.delivered_qty::text,'invoiced_qty',l.invoiced_qty::text) ORDER BY l.line_no) FROM bmk.sales_order_lines l WHERE l.so_id=so.id),'[]'::jsonb)) ORDER BY so.order_date DESC, so.so_number) FROM bmk.sales_orders so WHERE so.tenant_id=t AND so.company_id=c AND (so.branch_id IS NULL OR so.branch_id=b)), '[]'::jsonb),
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',cu.id,'code',cu.code,'name',cu.name) ORDER BY cu.code) FROM bmk.customers cu WHERE cu.tenant_id=t AND cu.company_id=c AND cu.active), '[]'::jsonb),
    'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'sku',i.sku,'name',i.name,'tracked',i.tracked) ORDER BY i.sku) FROM bmk.items i WHERE i.tenant_id=t AND i.company_id=c AND i.active), '[]'::jsonb),
    'warehouses', coalesce((SELECT jsonb_agg(jsonb_build_object('id',w.id,'code',w.code,'name',w.name) ORDER BY w.code) FROM bmk.warehouses w WHERE w.tenant_id=t AND w.company_id=c AND w.active AND (w.branch_id IS NULL OR w.branch_id=b)), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb) ELSE '[]'::jsonb END);
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_assets_workspace(t uuid, c uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_read uuid := bmk.journal_actor(t,c,NULL,'ledger.read'); BEGIN
  IF v_read IS NULL THEN RAISE EXCEPTION 'Ledger access denied' USING errcode='42501'; END IF;
  PERFORM bmk.require_module(t,c,'fixed_assets');
  RETURN jsonb_build_object(
    'categories', coalesce((SELECT jsonb_agg(jsonb_build_object('id',ac.id,'code',ac.code,'name',ac.name,'method',ac.method,'useful_life_months',ac.useful_life_months,'asset_account_id',ac.asset_account_id,'accum_depr_account_id',ac.accum_depr_account_id,'depr_expense_account_id',ac.depr_expense_account_id) ORDER BY ac.code) FROM bmk.asset_categories ac WHERE ac.tenant_id=t AND ac.company_id=c AND ac.active), '[]'::jsonb),
    'assets', coalesce((SELECT jsonb_agg(jsonb_build_object('id',fa.id,'code',fa.code,'display_code',fa.display_code,'name',fa.name,'category_id',fa.category_id,'acquisition_date',fa.acquisition_date,'cost',fa.cost::text,'accumulated_depreciation',fa.accumulated_depreciation::text,'nbv',(fa.cost-fa.accumulated_depreciation)::text,'status',fa.status) ORDER BY fa.code) FROM bmk.fixed_assets fa WHERE fa.tenant_id=t AND fa.company_id=c), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND NOT EXISTS (SELECT 1 FROM bmk.chart_of_accounts ch WHERE ch.parent_id=a.id)), '[]'::jsonb) ELSE '[]'::jsonb END);
END $fn$;

-- AP/AR keep their own module access but no longer leak a disabled GL chart.
CREATE OR REPLACE FUNCTION public.bmk_ap_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_reader uuid := bmk.journal_actor(t,c,b,'ap.read');
        v_manager uuid := bmk.journal_actor(t,c,b,'ap.manage');
        v_poster uuid := bmk.journal_actor(t,c,b,'ap.post');
BEGIN
  PERFORM bmk.require_module(t,c,'ap');
  IF coalesce(v_reader,v_manager,v_poster) IS NULL THEN RAISE EXCEPTION 'AP access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL, 'can_post', v_poster IS NOT NULL,
    'invoices', coalesce((SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object('lines',(SELECT coalesce(jsonb_agg(jsonb_build_object('line_no',l.line_no,'account_id',l.account_id,'description',l.description,'amount',l.amount::text) ORDER BY l.line_no),'[]'::jsonb) FROM bmk.ap_invoice_lines l WHERE l.tenant_id=t AND l.company_id=c AND l.invoice_id=i.id)) ORDER BY i.invoice_date DESC, i.invoice_number DESC)
      FROM (SELECT id,branch_id,invoice_number,invoice_date,supplier_id,currency,status,subtotal::text,tax_amount::text,total::text,tax_account_id,journal_id FROM bmk.ap_invoices WHERE tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b)) i), '[]'::jsonb),
    'suppliers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'payable_account_id',x.payable_account_id) ORDER BY x.code) FROM bmk.suppliers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb) ELSE '[]'::jsonb END,
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC) FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb));
END $fn$;

CREATE OR REPLACE FUNCTION public.bmk_ar_workspace(t uuid, c uuid, b uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_reader uuid := bmk.journal_actor(t,c,b,'ar.read');
        v_manager uuid := bmk.journal_actor(t,c,b,'ar.manage');
        v_poster uuid := bmk.journal_actor(t,c,b,'ar.post');
BEGIN
  PERFORM bmk.require_module(t,c,'ar');
  IF coalesce(v_reader,v_manager,v_poster) IS NULL THEN RAISE EXCEPTION 'AR access denied' USING errcode='42501'; END IF;
  RETURN jsonb_build_object(
    'can_manage', v_manager IS NOT NULL, 'can_post', v_poster IS NOT NULL,
    'invoices', coalesce((SELECT jsonb_agg(to_jsonb(i) || jsonb_build_object('lines',(SELECT coalesce(jsonb_agg(jsonb_build_object('line_no',l.line_no,'account_id',l.account_id,'description',l.description,'amount',l.amount::text) ORDER BY l.line_no),'[]'::jsonb) FROM bmk.ar_invoice_lines l WHERE l.tenant_id=t AND l.company_id=c AND l.invoice_id=i.id)) ORDER BY i.invoice_date DESC, i.invoice_number DESC)
      FROM (SELECT id,branch_id,invoice_number,invoice_date,customer_id,currency,status,subtotal::text,tax_amount::text,total::text,tax_account_id,journal_id FROM bmk.ar_invoices WHERE tenant_id=t AND company_id=c AND (branch_id IS NULL OR branch_id=b)) i), '[]'::jsonb),
    'customers', coalesce((SELECT jsonb_agg(jsonb_build_object('id',x.id,'code',x.code,'name',x.name,'receivable_account_id',x.receivable_account_id) ORDER BY x.code) FROM bmk.customers x WHERE x.tenant_id=t AND x.company_id=c AND x.active), '[]'::jsonb),
    'accounts', CASE WHEN bmk.company_module_enabled(t,c,'gl') THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code) FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active), '[]'::jsonb) ELSE '[]'::jsonb END,
    'periods', coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'is_open',f.is_open) ORDER BY f.starts_on DESC) FROM bmk.fiscal_periods f WHERE f.tenant_id=t AND f.company_id=c), '[]'::jsonb));
END $fn$;

REVOKE EXECUTE ON FUNCTION public.bmk_procurement_workspace(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_procurement_workspace(uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_sales_workspace(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_sales_workspace(uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_assets_workspace(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_assets_workspace(uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_ap_workspace(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_ap_workspace(uuid,uuid,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.bmk_ar_workspace(uuid,uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_ar_workspace(uuid,uuid,uuid) TO authenticated;
