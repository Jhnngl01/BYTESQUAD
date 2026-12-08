create or replace function public.manage_auth_user_account(
  p_user_id uuid,
  p_role text,
  p_status text,
  p_expected_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target auth.users%rowtype;
  next_metadata jsonb;
  active_superadmins bigint;
begin
  if p_role is not null and p_role not in ('admin', 'user') then
    raise exception using errcode = '22023', message = 'Only Admin and User roles may be assigned through this function.';
  end if;
  if p_status is not null and p_status not in ('active', 'pending', 'blocked') then
    raise exception using errcode = '22023', message = 'Status must be active, pending, or blocked.';
  end if;
  if p_expected_status is not null and p_expected_status not in ('active', 'pending', 'blocked') then
    raise exception using errcode = '22023', message = 'The expected account status is invalid.';
  end if;
  if p_role is null and p_status is null then
    raise exception using errcode = '22023', message = 'At least one account field must be provided.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(67283421, 1);

  select users.*
  into target
  from auth.users as users
  where users.id = p_user_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'The requested account was not found.';
  end if;

  if p_expected_status is not null
    and (target.raw_app_meta_data ->> 'status') is distinct from p_expected_status then
    raise exception using
      errcode = 'P0001',
      message = 'ACCOUNT_STATUS_CHANGED: The account is no longer in the expected status.';
  end if;

  next_metadata := coalesce(target.raw_app_meta_data, '{}'::jsonb);
  if p_role is not null then
    next_metadata := jsonb_set(next_metadata, '{role}', to_jsonb(p_role), true);
  end if;
  if p_status is not null then
    next_metadata := jsonb_set(next_metadata, '{status}', to_jsonb(p_status), true);
  end if;

  if target.raw_app_meta_data ->> 'role' = 'superadmin'
    and target.raw_app_meta_data ->> 'status' = 'active'
    and not (next_metadata ->> 'role' = 'superadmin' and next_metadata ->> 'status' = 'active') then
    select count(*)
    into active_superadmins
    from auth.users as users
    where users.raw_app_meta_data ->> 'role' = 'superadmin'
      and users.raw_app_meta_data ->> 'status' = 'active';

    if active_superadmins <= 1 then
      raise exception using
        errcode = 'P0001',
        message = 'LAST_ACTIVE_SUPERADMIN: Action denied. At least one active Super Admin must remain in the system.';
    end if;
  end if;

  update auth.users
  set raw_app_meta_data = next_metadata
  where id = target.id;

  return jsonb_build_object(
    'id', target.id,
    'email', target.email,
    'created_at', target.created_at,
    'app_metadata', next_metadata,
    'user_metadata', coalesce(target.raw_user_meta_data, '{}'::jsonb)
  );
end;
$$;

revoke all on function public.manage_auth_user_account(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.manage_auth_user_account(uuid, text, text, text) to service_role;