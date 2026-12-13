begin;

-- Only this RPC exposes organizational assignments to signed-in clients.
-- Supabase verifies identity; the caller cannot supply a user or tenant ID.
create function public.bmk_session()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with identity as (
    select u.id, u.display_name
    from bmk.user_identities i
    join bmk.users u on u.id = i.user_id
    where i.auth_user_id = auth.uid()
  ),
  eligible as (
    select a.*
    from identity i
    join bmk.tenant_memberships m on m.user_id = i.id and m.active
    join bmk.role_assignments a on a.tenant_id = m.tenant_id and a.user_id = m.user_id
    join bmk.role_permissions rp on rp.role_code = a.role_code
      and rp.permission_code = 'workspace.access'
  ),
  scopes as (
    select distinct t.id as tenant_id, t.code as tenant_code, t.name as tenant_name,
      g.id as group_id, g.code as group_code, g.name as group_name,
      c.id as company_id, c.code as company_code, c.name as company_name,
      b.id as branch_id, b.code as branch_code, b.name as branch_name
    from eligible a
    join bmk.tenants t on t.id = a.tenant_id
    join bmk.companies c on c.tenant_id = a.tenant_id
      and (a.group_id is null or a.group_id = c.group_id)
      and (a.company_id is null or a.company_id = c.id)
    join bmk.business_groups g on g.tenant_id = c.tenant_id and g.id = c.group_id
    join bmk.branches b on b.tenant_id = c.tenant_id and b.company_id = c.id
      and (a.branch_id is null or a.branch_id = b.id)
    where (a.role_code = 'system_admin' and a.group_id is null and a.company_id is null)
       or (a.role_code = 'group_admin' and a.group_id is not null)
       or (a.role_code = 'company_admin' and a.company_id is not null)
  )
  select jsonb_build_object(
    'user_id', i.id,
    'display_name', i.display_name,
    'scopes', coalesce(
      (select jsonb_agg(to_jsonb(s) order by tenant_code, group_code, company_code, branch_code)
       from scopes s), '[]'::jsonb
    )
  )
  from identity i;
$$;

revoke all on function public.bmk_session() from public, anon, authenticated;
grant execute on function public.bmk_session() to authenticated;

insert into bmk.roles (code) values ('system_admin'), ('group_admin'), ('company_admin')
on conflict do nothing;
insert into bmk.permissions (code) values ('workspace.access') on conflict do nothing;
insert into bmk.role_permissions (role_code, permission_code)
values ('system_admin', 'workspace.access'), ('group_admin', 'workspace.access'),
       ('company_admin', 'workspace.access')
on conflict do nothing;

commit;