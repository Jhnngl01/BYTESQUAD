create or replace function public.soft_delete_erp_customer(p_custno text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  customer_id text;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;

  select users.raw_app_meta_data
  into caller_metadata
  from auth.users as users
  where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;

  if not exists (
    select 1
    from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'customers'
      and permissions.can_read = true
      and permissions.can_update = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to delete customers.';
  end if;

  customer_id := nullif(btrim(p_custno), '');
  if customer_id is null or char_length(customer_id) > 5 then
    raise exception using errcode = '22023', message = 'A valid customer ID is required.';
  end if;

  update public.customer as existing
  set is_deleted = true
  where existing.custno = customer_id
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The customer was not found or is already deleted.';
  end if;

  return jsonb_build_object('custno', customer_id, 'is_deleted', true);
end;
$$;

create or replace function public.restore_erp_customer(p_custno text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  customer_id text;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;

  select users.raw_app_meta_data
  into caller_metadata
  from auth.users as users
  where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;

  if not exists (
    select 1
    from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'customers'
      and permissions.can_read = true
      and permissions.can_update = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to restore customers.';
  end if;

  customer_id := nullif(btrim(p_custno), '');
  if customer_id is null or char_length(customer_id) > 5 then
    raise exception using errcode = '22023', message = 'A valid customer ID is required.';
  end if;

  update public.customer as existing
  set is_deleted = false
  where existing.custno = customer_id
    and existing.is_deleted = true;
  if not found then
    raise exception using errcode = 'P0002', message = 'The customer was not found or is already active.';
  end if;

  return jsonb_build_object('custno', customer_id, 'is_deleted', false);
end;
$$;

revoke all on function public.soft_delete_erp_customer(text) from public, anon;
revoke all on function public.restore_erp_customer(text) from public, anon;
grant execute on function public.soft_delete_erp_customer(text) to authenticated;
grant execute on function public.restore_erp_customer(text) to authenticated;

revoke insert, update, delete on table public.customer from public, anon, authenticated;
grant select on table public.customer to authenticated;
