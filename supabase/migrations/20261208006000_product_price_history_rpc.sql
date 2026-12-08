create or replace function public.create_erp_price_history(
  p_prodcode text,
  p_effdate date,
  p_unitprice numeric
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
      and permissions.module_key = 'pricing'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to add product prices.';
  end if;

  product_code := nullif(btrim(p_prodcode), '');
  if product_code is null or char_length(product_code) > 6 then
    raise exception using errcode = '22023', message = 'A valid product code is required.';
  end if;
  if p_effdate is null then
    raise exception using errcode = '22023', message = 'An effective date is required.';
  end if;
  if p_unitprice is null or p_unitprice < 0.01 or p_unitprice > 99999999.99 then
    raise exception using errcode = '22023', message = 'The unit price must be between 0.01 and 99999999.99.';
  end if;
  if round(p_unitprice, 2) <> p_unitprice then
    raise exception using errcode = '22023', message = 'The unit price supports up to 2 decimal places.';
  end if;
  if not exists (
    select 1 from public.product as existing
    where existing.prodcode = product_code
      and (existing.is_deleted is null or existing.is_deleted = false)
  ) then
    raise exception using errcode = 'P0002', message = 'The selected product was not found or is inactive.';
  end if;
  if exists (
    select 1 from public.pricehist as existing
    where existing.prodcode = product_code
      and existing.effdate = p_effdate
      and (existing.is_deleted is null or existing.is_deleted = false)
  ) then
    raise exception using errcode = '23505', message = 'A price already exists for this product and effective date.';
  end if;

  insert into public.pricehist (effdate, prodcode, unitprice, is_deleted)
  values (p_effdate, product_code, p_unitprice, false);

  return jsonb_build_object('prodcode', product_code, 'effdate', p_effdate, 'unitprice', p_unitprice);
end;
$$;

create or replace function public.update_erp_price_history(
  p_prodcode text,
  p_old_effdate date,
  p_effdate date,
  p_unitprice numeric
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
      and permissions.module_key = 'pricing'
      and permissions.can_read = true
      and permissions.can_update = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to edit product prices.';
  end if;

  product_code := nullif(btrim(p_prodcode), '');
  if product_code is null or p_old_effdate is null or p_effdate is null then
    raise exception using errcode = '22023', message = 'The product, original effective date, and new effective date are required.';
  end if;
  if p_unitprice is null or p_unitprice < 0.01 or p_unitprice > 99999999.99 then
    raise exception using errcode = '22023', message = 'The unit price must be between 0.01 and 99999999.99.';
  end if;
  if round(p_unitprice, 2) <> p_unitprice then
    raise exception using errcode = '22023', message = 'The unit price supports up to 2 decimal places.';
  end if;
  if exists (
    select 1 from public.pricehist as existing
    where existing.prodcode = product_code
      and existing.effdate = p_effdate
      and (existing.is_deleted is null or existing.is_deleted = false)
      and (existing.effdate is distinct from p_old_effdate)
  ) then
    raise exception using errcode = '23505', message = 'A price already exists for this product and effective date.';
  end if;

  update public.pricehist as existing
  set effdate = p_effdate,
      unitprice = p_unitprice
  where existing.prodcode = product_code
    and existing.effdate = p_old_effdate
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The price history entry was not found or is inactive.';
  end if;

  return jsonb_build_object('prodcode', product_code, 'effdate', p_effdate, 'unitprice', p_unitprice);
end;
$$;

create or replace function public.delete_erp_price_history(p_prodcode text, p_effdate date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  select users.raw_app_meta_data into caller_metadata from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'pricing'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to remove product prices.';
  end if;

  update public.pricehist as existing
  set is_deleted = true
  where existing.prodcode = btrim(p_prodcode)
    and existing.effdate = p_effdate
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The price history entry was not found or is already removed.';
  end if;

  return jsonb_build_object('prodcode', btrim(p_prodcode), 'effdate', p_effdate, 'is_deleted', true);
end;
$$;

create or replace function public.restore_erp_price_history(p_prodcode text, p_effdate date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  select users.raw_app_meta_data into caller_metadata from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'pricing'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to restore product prices.';
  end if;
  if exists (
    select 1 from public.pricehist as existing
    where existing.prodcode = btrim(p_prodcode)
      and existing.effdate = p_effdate
      and (existing.is_deleted is null or existing.is_deleted = false)
  ) then
    raise exception using errcode = '23505', message = 'An active price already exists for this product and effective date.';
  end if;

  update public.pricehist as existing
  set is_deleted = false
  where existing.prodcode = btrim(p_prodcode)
    and existing.effdate = p_effdate
    and existing.is_deleted = true;
  if not found then
    raise exception using errcode = 'P0002', message = 'The removed price history entry was not found or is already active.';
  end if;

  return jsonb_build_object('prodcode', btrim(p_prodcode), 'effdate', p_effdate, 'is_deleted', false);
end;
$$;

revoke all on function public.create_erp_price_history(text, date, numeric) from public, anon;
revoke all on function public.update_erp_price_history(text, date, date, numeric) from public, anon;
revoke all on function public.delete_erp_price_history(text, date) from public, anon;
revoke all on function public.restore_erp_price_history(text, date) from public, anon;
grant execute on function public.create_erp_price_history(text, date, numeric) to authenticated;
grant execute on function public.update_erp_price_history(text, date, date, numeric) to authenticated;
grant execute on function public.delete_erp_price_history(text, date) to authenticated;
grant execute on function public.restore_erp_price_history(text, date) to authenticated;

revoke insert, update, delete on table public.pricehist from public, anon, authenticated;
grant select on table public.pricehist to authenticated;
