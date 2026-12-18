-- Read model for governed posting inbox (0071). Server computes can_* flags
-- from maker/checker/poster identity so UI never invents SoD permissions.
CREATE OR REPLACE FUNCTION public.bmk_governed_posting_workspace(t uuid,c uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE v_make uuid:=bmk.journal_actor(t,c,NULL,'journal.make');
  v_check uuid:=bmk.journal_actor(t,c,NULL,'journal.check');
  v_post uuid:=bmk.journal_actor(t,c,NULL,'journal.post');
BEGIN
  IF v_make IS NULL AND v_check IS NULL AND v_post IS NULL
    THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
  PERFORM bmk.require_module(t,c,'gl');
  RETURN jsonb_build_object(
    'permissions',jsonb_build_object('request',v_make IS NOT NULL,'check',v_check IS NOT NULL,'post',v_post IS NOT NULL),
    'periods',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,'starts_on',f.starts_on,'ends_on',f.ends_on) ORDER BY f.starts_on)
      FROM bmk.fiscal_periods f JOIN bmk.fiscal_years y ON y.id=f.fiscal_year_id AND y.tenant_id=f.tenant_id AND y.company_id=f.company_id
      WHERE f.tenant_id=t AND f.company_id=c AND f.is_open AND NOT y.closed),'[]'::jsonb),
    'accounts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name) ORDER BY a.code)
      FROM bmk.chart_of_accounts a WHERE a.tenant_id=t AND a.company_id=c AND a.active AND a.is_postable),'[]'::jsonb),
    'requests',coalesce((SELECT jsonb_agg(x ORDER BY x->>'requested_at' DESC) FROM (
      SELECT jsonb_build_object('id',r.id,'kind',r.kind,'period_id',r.period_id,'posting_date',r.posting_date,
        'description',r.description,'lines',r.lines,'status',r.status,'requested_at',r.requested_at,
        'journal_id',r.journal_id,'rejection_reason',r.rejection_reason,
        'total',(SELECT coalesce(sum((e->>'debit')::numeric),0)::text FROM jsonb_array_elements(r.lines) e),
        'can_approve',v_check IS NOT NULL AND r.status='SUBMITTED' AND r.requested_by<>v_check,
        'can_reject',v_check IS NOT NULL AND r.status='SUBMITTED' AND r.requested_by<>v_check,
        'can_cancel',v_make IS NOT NULL AND r.status IN ('SUBMITTED','APPROVED') AND r.requested_by=v_make,
        'can_post',v_post IS NOT NULL AND r.status='APPROVED' AND r.requested_by<>v_post AND r.approved_by IS NOT NULL AND r.approved_by<>v_post) x
      FROM bmk.governed_posting_requests r WHERE r.tenant_id=t AND r.company_id=c
      ORDER BY r.requested_at DESC LIMIT 100) s),'[]'::jsonb));
END $fn$;
REVOKE EXECUTE ON FUNCTION public.bmk_governed_posting_workspace(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.bmk_governed_posting_workspace(uuid,uuid) TO authenticated;
