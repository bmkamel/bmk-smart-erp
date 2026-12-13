begin;
alter table bmk.journal_entries
 add column reverses_id uuid,
 add unique(tenant_id,company_id,reverses_id),
 add foreign key(tenant_id,company_id,reverses_id) references bmk.journal_entries,
 add check(reverses_id is null or reverses_id<>id);

-- A reversal starts as a draft and passes through independent approval and posting.
create function public.bmk_create_reversal(t uuid,c uuid,b uuid,original_id uuid,
 period uuid,entry_day date,reason text,request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid := bmk.journal_actor(t,c,b,'journal.make');
 original bmk.journal_entries%rowtype;
 reversal_id uuid;
 existing bmk.journal_entries%rowtype;
begin
 if actor is null then raise exception 'Journal access denied' using errcode='42501'; end if;
 if request_id is null or period is null or reason is null or btrim(reason)='' then
   raise exception 'Reversal request ID, period and reason required' using errcode='22023';
 end if;
 select * into original from bmk.journal_entries e
 where e.tenant_id=t and e.company_id=c and e.branch_id=b and e.id=original_id
   and e.status='POSTED' and e.reverses_id is null for update;
 if not found then raise exception 'Posted original not available' using errcode='22023'; end if;
 if entry_day is null or entry_day<original.entry_date then
   raise exception 'Reversal date precedes original entry' using errcode='22023';
 end if;
 insert into bmk.journal_entries(tenant_id,company_id,branch_id,period_id,entry_date,
    description,created_by,request_key,reverses_id)
 values(t,c,b,period,entry_day,reason,actor,request_id,original_id)
 on conflict(tenant_id,company_id,request_key) do nothing returning id into reversal_id;
 if reversal_id is null then
   select * into strict existing from bmk.journal_entries e
   where e.tenant_id=t and e.company_id=c and e.request_key=request_id;
   if existing.reverses_id is distinct from original_id or existing.created_by<>actor
      or existing.period_id<>period or existing.entry_date<>entry_day or existing.description<>reason then
     raise exception 'Request ID conflicts with an existing journal' using errcode='23505';
   end if;
   return existing.id;
 end if;
 insert into bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
 select t,c,reversal_id,l.line_no,l.account_id,l.credit,l.debit
 from bmk.journal_lines l
 where l.tenant_id=t and l.company_id=c and l.journal_id=original_id;
 insert into bmk.audit_events(tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id)
 values(t,c,b,actor,'journal.reverse.request','journal',reversal_id,request_id);
 return reversal_id;
end;
$$;
revoke all on function public.bmk_create_reversal(uuid,uuid,uuid,uuid,uuid,date,text,uuid)
 from public,anon,authenticated;
grant execute on function public.bmk_create_reversal(uuid,uuid,uuid,uuid,uuid,date,text,uuid)
 to authenticated;
commit;