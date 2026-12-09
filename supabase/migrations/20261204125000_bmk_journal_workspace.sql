begin;
create function public.bmk_journal_workspace(
 t uuid, c uuid, b uuid, period uuid default null,
 after_date date default null, after_id uuid default null, page_size integer default 30
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 maker uuid := bmk.journal_actor(t,c,b,'journal.make');
 checker uuid := bmk.journal_actor(t,c,b,'journal.check');
 poster uuid := bmk.journal_actor(t,c,b,'journal.post');
 reader uuid := bmk.journal_actor(t,c,b,'ledger.read');
begin
 if coalesce(maker,checker,poster,reader) is null or not exists (
   select 1 from bmk.branches s where s.tenant_id=t and s.company_id=c and s.id=b
 ) then raise exception 'Journal workspace access denied' using errcode='42501'; end if;
 if page_size is null or page_size not between 1 and 100
    or (after_date is null) <> (after_id is null) then
   raise exception 'Invalid pagination' using errcode='22023';
 end if;
 return (
   with page_candidates as (
     select e.id,e.entry_date,e.period_id,e.description,e.status,e.reverses_id,
       coalesce(e.status='DRAFT' and e.created_by=maker,false) as can_submit,
       coalesce(e.status='SUBMITTED' and checker is not null and e.created_by<>checker,false) as can_approve,
       coalesce(e.status='APPROVED' and poster is not null
         and e.created_by<>poster and e.approved_by<>poster,false) as can_post
     from bmk.journal_entries e
     where e.tenant_id=t and e.company_id=c and e.branch_id=b
       and (period is null or e.period_id=period)
       and (after_id is null or (e.entry_date,e.id)<(after_date,after_id))
       and ((e.created_by=maker) or (checker is not null and e.status='SUBMITTED')
         or (poster is not null and e.status='APPROVED')
         or (reader is not null and e.status='POSTED'))
     order by e.entry_date desc,e.id desc limit page_size+1
   ), page as (
     select * from page_candidates order by entry_date desc,id desc limit page_size
   )
   select jsonb_build_object(
     'can_create',maker is not null,
     'can_read_ledger',reader is not null,
     'periods',coalesce((
       select jsonb_agg(jsonb_build_object('id',f.id,'code',f.code,
         'starts_on',f.starts_on,'ends_on',f.ends_on,'is_open',f.is_open)
         order by f.starts_on desc,f.id)
       from bmk.fiscal_periods f where f.tenant_id=t and f.company_id=c
     ),'[]'::jsonb),
     'accounts',coalesce((
       select jsonb_agg(jsonb_build_object('id',a.id,'code',a.code,'name',a.name)
         order by a.code,a.id)
       from bmk.chart_of_accounts a where a.tenant_id=t and a.company_id=c
         and a.active and maker is not null
     ),'[]'::jsonb),
     'entries',coalesce((
       select jsonb_agg(to_jsonb(e) || jsonb_build_object('lines',(
         select coalesce(jsonb_agg(jsonb_build_object('line_no',l.line_no,
           'account_id',a.id,'account_code',a.code,'account_name',a.name,
           'debit',l.debit::text,'credit',l.credit::text) order by l.line_no),'[]'::jsonb)
         from bmk.journal_lines l join bmk.chart_of_accounts a
         on (a.tenant_id,a.company_id,a.id)=(l.tenant_id,l.company_id,l.account_id)
         where l.tenant_id=t and l.company_id=c and l.journal_id=e.id
       )) order by e.entry_date desc,e.id desc) from page e
     ),'[]'::jsonb),
     'has_more',(select count(*)>page_size from page_candidates)
   )
 );
end;
$$;
revoke all on function public.bmk_journal_workspace(uuid,uuid,uuid,uuid,date,uuid,integer)
 from public,anon,authenticated;
grant execute on function public.bmk_journal_workspace(uuid,uuid,uuid,uuid,date,uuid,integer)
 to authenticated;
commit;