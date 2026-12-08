create or replace function public.create_erp_product(
  p_prodcode text,
  p_description text,
  p_unit text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  product_code text;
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
      and permissions.module_key = 'products'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to add products.';
  end if;

  product_code := nullif(btrim(p_prodcode), '');
  if product_code is null or char_length(product_code) > 6 then
    raise exception using errcode = '22023', message = 'Product code is required and must be 6 characters or fewer.';
  end if;
  if p_description is not null and char_length(btrim(p_description)) > 30 then
    raise exception using errcode = '22023', message = 'Product description must be 30 characters or fewer.';
  end if;
  if p_unit is not null and btrim(p_unit) not in ('pc', 'ea', 'mtr', 'pkg', 'ltr') then
    raise exception using errcode = '22023', message = 'Unit is not an allowed value.';
  end if;
  if exists (
    select 1 from public.product as existing
    where existing.prodcode = product_code
  ) then
    raise exception using errcode = '23505', message = 'A product with this code already exists.';
  end if;

  insert into public.product (prodcode, description, unit, is_deleted)
  values (
    product_code,
    nullif(btrim(p_description), ''),
    nullif(btrim(p_unit), ''),
    false
  );

  return jsonb_build_object('prodcode', product_code);
end;
$$;

create or replace function public.update_erp_product(
  p_prodcode text,
  p_description text,
  p_unit text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  product_code text;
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
      and permissions.module_key = 'products'
      and permissions.can_read = true
      and permissions.can_update = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to edit products.';
  end if;

  product_code := nullif(btrim(p_prodcode), '');
  if product_code is null or char_length(product_code) > 6 then
    raise exception using errcode = '22023', message = 'A valid product code is required.';
  end if;
  if p_description is not null and char_length(btrim(p_description)) > 30 then
    raise exception using errcode = '22023', message = 'Product description must be 30 characters or fewer.';
  end if;
  if p_unit is not null and btrim(p_unit) not in ('pc', 'ea', 'mtr', 'pkg', 'ltr') then
    raise exception using errcode = '22023', message = 'Unit is not an allowed value.';
  end if;

  update public.product as existing
  set description = nullif(btrim(p_description), ''),
      unit = nullif(btrim(p_unit), '')
  where existing.prodcode = product_code
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The product was not found or is inactive.';
  end if;

  return jsonb_build_object('prodcode', product_code);
end;
$$;

create or replace function public.restore_erp_product(p_prodcode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  product_code text;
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
      and permissions.module_key = 'products'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to restore products.';
  end if;

  product_code := nullif(btrim(p_prodcode), '');
  if product_code is null or char_length(product_code) > 6 then
    raise exception using errcode = '22023', message = 'A valid product code is required.';
  end if;

  update public.product as existing
  set is_deleted = false
  where existing.prodcode = product_code
    and existing.is_deleted = true;
  if not found then
    raise exception using errcode = 'P0002', message = 'The product was not found or is already active.';
  end if;

  return jsonb_build_object('prodcode', product_code, 'is_deleted', false);
end;
$$;

create or replace function public.soft_delete_erp_product(p_prodcode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  product_code text;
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
      and permissions.module_key = 'products'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to delete products.';
  end if;

  product_code := nullif(btrim(p_prodcode), '');
  if product_code is null or char_length(product_code) > 6 then
    raise exception using errcode = '22023', message = 'A valid product code is required.';
  end if;

  update public.product as existing
  set is_deleted = true
  where existing.prodcode = product_code
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The product was not found or is already inactive.';
  end if;

  return jsonb_build_object('prodcode', product_code, 'is_deleted', true);
end;
$$;

revoke all on function public.create_erp_product(text, text, text) from public, anon;
revoke all on function public.update_erp_product(text, text, text) from public, anon;
revoke all on function public.soft_delete_erp_product(text) from public, anon;
revoke all on function public.restore_erp_product(text) from public, anon;
grant execute on function public.create_erp_product(text, text, text) to authenticated;
grant execute on function public.update_erp_product(text, text, text) to authenticated;
grant execute on function public.soft_delete_erp_product(text) to authenticated;
grant execute on function public.restore_erp_product(text) to authenticated;

revoke insert, update, delete on table public.product from public, anon, authenticated;
grant select on table public.product to authenticated;
