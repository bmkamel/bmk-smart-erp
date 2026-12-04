begin;
alter table bmk.journal_entries
  add column status text not null default 'DRAFT'
    check (status in ('DRAFT','SUBMITTED','APPROVED','POSTED')),
  add column request_key uuid,
  add column approved_by uuid,
  add column posted_by uuid,
  add column posted_at timestamptz,
  add unique(tenant_id,company_id,request_key),
  add foreign key(tenant_id,approved_by) references bmk.tenant_memberships,
  add foreign key(tenant_id,posted_by) references bmk.tenant_memberships,
  add check (approved_by is null or approved_by <> created_by),
  add check (posted_by is null or (approved_by is not null and posted_by <> approved_by and posted_by <> created_by)),
  add check ((status = 'POSTED') = (posted_at is not null and posted_by is not null));

insert into bmk.roles values ('journal_maker'),('journal_checker'),('journal_poster')
on conflict do nothing;
insert into bmk.permissions values ('journal.make'),('journal.check'),('journal.post')
on conflict do nothing;
insert into bmk.role_permissions values
 ('journal_maker','journal.make'),('journal_checker','journal.check'),('journal_poster','journal.post')
on conflict do nothing;

-- Financial roles require an explicit company or branch assignment.
create function bmk.journal_actor(t uuid,c uuid,b uuid,p text)
returns uuid language sql stable set search_path = '' as $$
 select m.user_id
 from bmk.user_identities i
 join bmk.tenant_memberships m on m.user_id=i.user_id and m.active and m.tenant_id=t
 where i.auth_user_id=auth.uid()
 and exists (
   select 1 from bmk.role_assignments a
   join bmk.role_permissions rp on rp.role_code=a.role_code and rp.permission_code=p
   where a.tenant_id=t and a.user_id=m.user_id and a.company_id=c
     and (a.branch_id is null or a.branch_id=b)
 );
$$;
revoke all on function bmk.journal_actor(uuid,uuid,uuid,text) from public,anon,authenticated;

create function public.bmk_create_journal(
 t uuid,c uuid,b uuid,period uuid,entry_day date,memo text,request_id uuid,lines jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
 actor uuid := bmk.journal_actor(t,c,b,'journal.make');
 entry_id uuid;
 existing bmk.journal_entries%rowtype;
 existing_lines jsonb;
 normalized_lines jsonb;
begin
 if actor is null then raise exception 'Journal access denied' using errcode='42501'; end if;
 if request_id is null or jsonb_typeof(lines) is distinct from 'array' then
   raise exception 'Request ID and line array required' using errcode='22023';
 end if;
 if jsonb_array_length(lines) not between 2 and 500 then
   raise exception 'Journal requires 2 to 500 lines' using errcode='22023';
 end if;
 select jsonb_agg(jsonb_build_object('account_id',x.account_id,'debit',coalesce(x.debit,0),'credit',coalesce(x.credit,0)) order by x.ordinality)
 into normalized_lines
 from rows from(jsonb_to_recordset(lines) as(account_id uuid,debit numeric(20,6),credit numeric(20,6))) with ordinality x;
 insert into bmk.journal_entries(tenant_id,company_id,branch_id,period_id,entry_date,description,created_by,request_key)
 values(t,c,b,period,entry_day,memo,actor,request_id)
 on conflict(tenant_id,company_id,request_key) do nothing returning id into entry_id;
 if entry_id is null then
   select * into strict existing from bmk.journal_entries
   where tenant_id=t and company_id=c and request_key=request_id;
   select jsonb_agg(jsonb_build_object('account_id',l.account_id,'debit',l.debit,'credit',l.credit) order by l.line_no)
   into existing_lines from bmk.journal_lines l
   where l.tenant_id=t and l.company_id=c and l.journal_id=existing.id;
   if existing.created_by<>actor or existing.branch_id<>b or existing.period_id<>period
      or existing.entry_date<>entry_day or existing.description<>memo or existing_lines is distinct from normalized_lines then
     raise exception 'Request ID conflicts with an existing journal' using errcode='23505';
   end if;
   return existing.id;
 end if;
 insert into bmk.journal_lines(tenant_id,company_id,journal_id,line_no,account_id,debit,credit)
 select t,c,entry_id,x.ordinality,x.account_id,coalesce(x.debit,0),coalesce(x.credit,0)
 from rows from(jsonb_to_recordset(lines) as(account_id uuid,debit numeric(20,6),credit numeric(20,6))) with ordinality x;
 insert into bmk.audit_events(tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id)
 values(t,c,b,actor,'journal.create','journal',entry_id,request_id);
 return entry_id;
end;
$$;

create function public.bmk_transition_journal(t uuid,c uuid,b uuid,entry_id uuid,operation text)
returns text language plpgsql security definer set search_path = '' as $$
declare
 entry bmk.journal_entries%rowtype;
 actor uuid;
 permission text;
 target text;
 required_status text;
 currency_scale smallint;
begin
 case operation
  when 'submit' then permission := 'journal.make'; target := 'SUBMITTED'; required_status := 'DRAFT';
  when 'approve' then permission := 'journal.check'; target := 'APPROVED'; required_status := 'SUBMITTED';
  when 'post' then permission := 'journal.post'; target := 'POSTED'; required_status := 'APPROVED';
  else raise exception 'Unsupported journal operation' using errcode='22023';
 end case;
 actor := bmk.journal_actor(t,c,b,permission);
 if actor is null then raise exception 'Journal access denied' using errcode='42501'; end if;
 select * into entry from bmk.journal_entries
 where tenant_id=t and company_id=c and branch_id=b and id=entry_id for update;
 if not found then raise exception 'Journal not available' using errcode='42501'; end if;
 if (operation='submit' and actor<>entry.created_by)
    or (operation='approve' and actor=entry.created_by)
    or (operation='post' and (actor=entry.created_by or actor=entry.approved_by)) then
   raise exception 'Journal separation of duties required' using errcode='42501';
 end if;
 if entry.status=target and
    (operation='submit' or (operation='approve' and actor=entry.approved_by)
     or (operation='post' and actor=entry.posted_by)) then return target; end if;
 if entry.status<>required_status then raise exception 'Invalid journal transition' using errcode='22023'; end if;
 if operation='post' then
   perform 1 from bmk.fiscal_periods f join bmk.fiscal_years y
   on (y.tenant_id,y.company_id,y.id)=(f.tenant_id,f.company_id,f.fiscal_year_id)
   where f.tenant_id=t and f.company_id=c and f.id=entry.period_id and f.is_open
     and entry.entry_date between f.starts_on and f.ends_on
     and entry.entry_date between y.starts_on and y.ends_on
   for share of f,y;
   if not found then raise exception 'Posting period is closed or invalid' using errcode='22023'; end if;
   select k.decimals into strict currency_scale from bmk.companies o
   join bmk.currencies k on k.code=o.base_currency where o.tenant_id=t and o.id=c for share of o,k;
   perform 1 from bmk.journal_lines l join bmk.chart_of_accounts a
     on (a.tenant_id,a.company_id,a.id)=(l.tenant_id,l.company_id,l.account_id)
     where l.tenant_id=t and l.company_id=c and l.journal_id=entry_id
     order by a.id for share of a;
   if not exists (
      select 1 from bmk.journal_lines l join bmk.chart_of_accounts a
      on (a.tenant_id,a.company_id,a.id)=(l.tenant_id,l.company_id,l.account_id)
      where l.tenant_id=t and l.company_id=c and l.journal_id=entry_id
      having count(*)>=2 and sum(l.debit)=sum(l.credit)
       and bool_and(a.active and trunc(l.debit,currency_scale)=l.debit and trunc(l.credit,currency_scale)=l.credit)
   ) then raise exception 'Journal balance, account, or currency precision invalid' using errcode='22023'; end if;
 end if;
 update bmk.journal_entries set status=target,
   approved_by=case when operation='approve' then actor else approved_by end,
   posted_by=case when operation='post' then actor else posted_by end,
   posted_at=case when operation='post' then now() else posted_at end
 where tenant_id=t and company_id=c and id=entry_id;
 insert into bmk.audit_events(tenant_id,company_id,branch_id,actor_id,action,entity_type,entity_id,request_id)
 values(t,c,b,actor,'journal.'||operation,'journal',entry_id,entry.request_key);
 return target;
end;
$$;
revoke all on function public.bmk_create_journal(uuid,uuid,uuid,uuid,date,text,uuid,jsonb),
 public.bmk_transition_journal(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.bmk_create_journal(uuid,uuid,uuid,uuid,date,text,uuid,jsonb),
 public.bmk_transition_journal(uuid,uuid,uuid,uuid,text) to authenticated;
commit;