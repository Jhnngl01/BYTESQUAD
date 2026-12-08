create or replace function public.create_erp_customer(
  p_custno text,
  p_custname text,
  p_address text,
  p_payterm text
)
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
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to add customers.';
  end if;

  customer_id := nullif(btrim(p_custno), '');
  if customer_id is null or char_length(customer_id) > 5 then
    raise exception using errcode = '22023', message = 'Customer ID is required and must be 5 characters or fewer.';
  end if;
  if p_custname is not null and char_length(btrim(p_custname)) > 20 then
    raise exception using errcode = '22023', message = 'Customer name must be 20 characters or fewer.';
  end if;
  if p_address is not null and char_length(btrim(p_address)) > 50 then
    raise exception using errcode = '22023', message = 'Address must be 50 characters or fewer.';
  end if;
  if p_payterm is not null and btrim(p_payterm) not in ('COD', '30D', '45D') then
    raise exception using errcode = '22023', message = 'Payment terms is not an allowed value.';
  end if;
  if exists (select 1 from public.customer as existing where existing.custno = customer_id) then
    raise exception using errcode = '23505', message = 'A customer with this ID already exists.';
  end if;

  insert into public.customer (custno, custname, address, payterm, is_deleted)
  values (
    customer_id,
    nullif(btrim(p_custname), ''),
    nullif(btrim(p_address), ''),
    nullif(btrim(p_payterm), ''),
    false
  )
  returning customer.custno into customer_id;

  return jsonb_build_object('custno', customer_id);
end;
$$;

create or replace function public.update_erp_customer(
  p_custno text,
  p_custname text,
  p_address text,
  p_payterm text
)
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
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to edit customers.';
  end if;

  customer_id := nullif(btrim(p_custno), '');
  if customer_id is null or char_length(customer_id) > 5 then
    raise exception using errcode = '22023', message = 'A valid customer ID is required.';
  end if;
  if p_custname is not null and char_length(btrim(p_custname)) > 20 then
    raise exception using errcode = '22023', message = 'Customer name must be 20 characters or fewer.';
  end if;
  if p_address is not null and char_length(btrim(p_address)) > 50 then
    raise exception using errcode = '22023', message = 'Address must be 50 characters or fewer.';
  end if;
  if p_payterm is not null and btrim(p_payterm) not in ('COD', '30D', '45D') then
    raise exception using errcode = '22023', message = 'Payment terms is not an allowed value.';
  end if;

  update public.customer as existing
  set custname = nullif(btrim(p_custname), ''),
      address = nullif(btrim(p_address), ''),
      payterm = nullif(btrim(p_payterm), '')
  where existing.custno = customer_id
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The customer was not found or is inactive.';
  end if;

  return jsonb_build_object('custno', customer_id);
end;
$$;

revoke all on function public.create_erp_customer(text, text, text, text) from public, anon;
revoke all on function public.update_erp_customer(text, text, text, text) from public, anon;
grant execute on function public.create_erp_customer(text, text, text, text) to authenticated;
grant execute on function public.update_erp_customer(text, text, text, text) to authenticated;
