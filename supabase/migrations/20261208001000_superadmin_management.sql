alter table public.profiles
  add column if not exists approved_at timestamptz,
  add column if not exists approved_by uuid references auth.users (id);

create or replace function public.approve_pending_user(actor_id uuid, target_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  actor_status text;
  target_status text;
  target_role text;
  target_account_status text;
begin
  select role, account_status
  into actor_role, actor_status
  from public.profiles
  where user_id = actor_id
  for update;

  if actor_role is distinct from 'superadmin' or actor_status is distinct from 'active' then
    raise exception 'FORBIDDEN: Superadmin access required'
      using errcode = '42501';
  end if;

  select status, role, account_status
  into target_status, target_role, target_account_status
  from public.profiles
  where user_id = target_id
  for update;

  if target_status is null then
    raise exception 'NOT_FOUND: Target user was not found'
      using errcode = 'P0002';
  end if;

  if target_status <> 'pending' then
    raise exception 'CONFLICT: Only pending users can be approved'
      using errcode = 'P0001';
  end if;

  if target_role <> 'user' then
    raise exception 'CONFLICT: Only regular users can be approved'
      using errcode = 'P0001';
  end if;

  if target_account_status <> 'active' then
    raise exception 'CONFLICT: Blocked or ineligible accounts cannot be approved'
      using errcode = 'P0001';
  end if;

  update public.profiles
  set status = 'approved',
      approved_at = now(),
      approved_by = actor_id
  where user_id = target_id;
end;
$$;

create or replace function public.assign_admin_role(actor_id uuid, target_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  actor_status text;
  target_status text;
  target_role text;
  target_account_status text;
begin
  select role, account_status
  into actor_role, actor_status
  from public.profiles
  where user_id = actor_id
  for update;

  if actor_role is distinct from 'superadmin' or actor_status is distinct from 'active' then
    raise exception 'FORBIDDEN: Superadmin access required'
      using errcode = '42501';
  end if;

  select status, role, account_status
  into target_status, target_role, target_account_status
  from public.profiles
  where user_id = target_id
  for update;

  if target_status is null then
    raise exception 'NOT_FOUND: Target user was not found'
      using errcode = 'P0002';
  end if;

  if target_role <> 'user' then
    raise exception 'CONFLICT: Only regular users can be promoted to Admin'
      using errcode = 'P0001';
  end if;

  if target_status <> 'approved' or target_account_status <> 'active' then
    raise exception 'CONFLICT: Only approved active users can be promoted to Admin'
      using errcode = 'P0001';
  end if;

  update public.profiles
  set role = 'admin'
  where user_id = target_id;
end;
$$;

create or replace function public.manage_superadmin_account(
  actor_id uuid,
  target_id uuid,
  action text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  actor_status text;
  target_role text;
  target_status text;
  active_superadmins bigint;
  target_would_be_removed boolean;
begin
  select role, account_status
  into actor_role, actor_status
  from public.profiles
  where user_id = actor_id
  for update;

  if actor_role is distinct from 'superadmin' or actor_status is distinct from 'active' then
    raise exception 'FORBIDDEN: Superadmin access required'
      using errcode = '42501';
  end if;

  select role, account_status
  into target_role, target_status
  from public.profiles
  where user_id = target_id
  for update;

  if target_role is null then
    raise exception 'NOT_FOUND: Target account was not found'
      using errcode = 'P0002';
  end if;

  if target_role <> 'superadmin' then
    if action = 'demote_to_user' or action = 'demote_to_admin' or action = 'block' then
      raise exception 'FORBIDDEN: This operation can only be used for Superadmin accounts'
        using errcode = '42501';
    end if;
  end if;

  if action not in ('demote_to_admin', 'demote_to_user', 'block') then
    raise exception 'BAD_REQUEST: Invalid Superadmin action'
      using errcode = '22023';
  end if;

  target_would_be_removed := target_role = 'superadmin'
    and target_status = 'active'
    and action in ('demote_to_admin', 'demote_to_user', 'block');

  if target_would_be_removed then
    perform pg_advisory_xact_lock(hashtext('bytesquad-active-superadmins'));

    select count(*)
    into active_superadmins
    from public.profiles
    where role = 'superadmin' and account_status = 'active';

    if active_superadmins <= 1 then
      raise exception 'CONFLICT: Action denied: The last remaining active Superadmin account cannot be removed, disabled, or demoted. At least one active Superadmin must remain in the system.'
        using errcode = 'P0001';
    end if;
  end if;

  if action = 'block' then
    update public.profiles set account_status = 'blocked' where user_id = target_id;
  elsif action = 'demote_to_admin' then
    update public.profiles set role = 'admin' where user_id = target_id;
  elsif action = 'demote_to_user' then
    update public.profiles set role = 'user' where user_id = target_id;
  end if;
end;
$$;

revoke all on function public.approve_pending_user(uuid, uuid) from public, anon, authenticated;
revoke all on function public.assign_admin_role(uuid, uuid) from public, anon, authenticated;
revoke all on function public.manage_superadmin_account(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.approve_pending_user(uuid, uuid) to service_role;
grant execute on function public.assign_admin_role(uuid, uuid) to service_role;
grant execute on function public.manage_superadmin_account(uuid, uuid, text) to service_role;
