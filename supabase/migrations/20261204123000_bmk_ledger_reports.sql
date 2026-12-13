begin;
insert into bmk.roles values ('ledger_reader') on conflict do nothing;
insert into bmk.permissions values ('ledger.read') on conflict do nothing;
insert into bmk.role_permissions values ('ledger_reader','ledger.read') on conflict do nothing;
create index journal_posted_branch_period_idx
  on bmk.journal_entries(tenant_id,company_id,branch_id,period_id,entry_date,id)
  where status='POSTED';
create function public.bmk_general_ledger(t uuid,c uuid,b uuid,period uuid)
returns table(journal_id uuid,entry_date date,description text,line_no integer,
 account_id uuid,account_code text,account_name text,debit numeric,credit numeric)
language plpgsql stable security definer set search_path='' as $$
begin
 if bmk.journal_actor(t,c,b,'ledger.read') is null then
   raise exception 'Ledger access denied' using errcode='42501';
 end if;
 return query select e.id,e.entry_date,e.description,l.line_no,a.id,a.code,a.name,l.debit,l.credit
 from bmk.journal_entries e
 join bmk.journal_lines l on (l.tenant_id,l.company_id,l.journal_id)=(e.tenant_id,e.company_id,e.id)
 join bmk.chart_of_accounts a on (a.tenant_id,a.company_id,a.id)=(l.tenant_id,l.company_id,l.account_id)
 where e.tenant_id=t and e.company_id=c and e.branch_id=b and e.period_id=period and e.status='POSTED'
 order by e.entry_date,e.id,l.line_no;
end;
$$;
create function public.bmk_trial_balance(t uuid,c uuid,b uuid,period uuid)
returns table(account_id uuid,account_code text,account_name text,
 total_debit numeric,total_credit numeric,net_movement numeric)
language sql stable set search_path='' as $$
 select l.account_id,l.account_code,l.account_name,sum(l.debit),sum(l.credit),sum(l.debit-l.credit)
 from public.bmk_general_ledger(t,c,b,period) l
 group by l.account_id,l.account_code,l.account_name
 order by l.account_code,l.account_id;
$$;
revoke all on function public.bmk_general_ledger(uuid,uuid,uuid,uuid),
 public.bmk_trial_balance(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.bmk_general_ledger(uuid,uuid,uuid,uuid),
 public.bmk_trial_balance(uuid,uuid,uuid,uuid) to authenticated;
commit;