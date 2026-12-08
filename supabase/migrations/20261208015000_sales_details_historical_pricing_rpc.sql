alter table public.salesdetail
  add column if not exists unitprice numeric(12,2),
  add column if not exists subtotal numeric(14,2),
  add column if not exists updated_at timestamptz;

alter table public.salesdetail
  add constraint if not exists salesdetail_unitprice_check
  check (unitprice is null or unitprice >= 0);

alter table public.salesdetail
  add constraint if not exists salesdetail_subtotal_check
  check (subtotal is null or subtotal >= 0);

create or replace function public.get_applicable_product_price(p_prodcode text, p_salesdate date)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  applicable_price numeric;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  select users.raw_app_meta_data into caller_metadata from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'salesdetail'
      and permissions.can_read = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to view sales details.';
  end if;
  if p_prodcode is null or p_salesdate is null then
    raise exception using errcode = '22023', message = 'Product and sales date are required.';
  end if;

  select price.unitprice
  into applicable_price
  from public.pricehist as price
  where price.prodcode = btrim(p_prodcode)
    and price.effdate <= p_salesdate
    and (price.is_deleted is null or price.is_deleted = false)
  order by price.effdate desc
  limit 1;

  if applicable_price is null then
    raise exception using errcode = 'P0002', message = 'No applicable product price exists for this sales date.';
  end if;
  return applicable_price;
end;
$$;

create or replace function public.add_erp_sales_detail(
  p_transno text,
  p_prodcode text,
  p_quantity numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  sales_date date;
  unit_price numeric;
  line_subtotal numeric;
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
      and permissions.module_key = 'salesdetail'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to add sales details.';
  end if;

  select sales.salesdate into sales_date
  from public.sales as sales
  where sales.transno = btrim(p_transno)
    and (sales.is_deleted is null or sales.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The sales transaction was not found.';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 99999999.99 then
    raise exception using errcode = '22023', message = 'Quantity must be greater than zero.';
  end if;
  if not exists (
    select 1 from public.product as product
    where product.prodcode = btrim(p_prodcode)
      and (product.is_deleted is null or product.is_deleted = false)
  ) then
    raise exception using errcode = 'P0002', message = 'A valid active product is required.';
  end if;
  if exists (
    select 1 from public.salesdetail as detail
    where detail.transno = btrim(p_transno)
      and detail.prodcode = btrim(p_prodcode)
      and (detail.is_deleted is null or detail.is_deleted = false)
  ) then
    raise exception using errcode = '23505', message = 'This product is already in the sales transaction.';
  end if;

  select price.unitprice
  into unit_price
  from public.pricehist as price
  where price.prodcode = btrim(p_prodcode)
    and price.effdate <= sales_date
    and (price.is_deleted is null or price.is_deleted = false)
  order by price.effdate desc
  limit 1;
  if unit_price is null then
    raise exception using errcode = 'P0002', message = 'No applicable product price exists for this sales date.';
  end if;

  line_subtotal := round(p_quantity * unit_price, 2);
  insert into public.salesdetail (transno, prodcode, quantity, unitprice, subtotal, is_deleted, updated_at)
  values (btrim(p_transno), btrim(p_prodcode), p_quantity, unit_price, line_subtotal, false, now());

  return jsonb_build_object('transno', btrim(p_transno), 'prodcode', btrim(p_prodcode), 'quantity', p_quantity, 'unitprice', unit_price, 'subtotal', line_subtotal);
end;
$$;

create or replace function public.update_erp_sales_detail(
  p_transno text,
  p_prodcode text,
  p_quantity numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  sales_date date;
  unit_price numeric;
  line_subtotal numeric;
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
      and permissions.module_key = 'salesdetail'
      and permissions.can_read = true
      and permissions.can_update = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to update sales details.';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 99999999.99 then
    raise exception using errcode = '22023', message = 'Quantity must be greater than zero.';
  end if;

  select sales.salesdate into sales_date
  from public.sales as sales
  where sales.transno = btrim(p_transno);
  if not found then
    raise exception using errcode = 'P0002', message = 'The sales transaction was not found.';
  end if;

  select detail.unitprice into unit_price
  from public.salesdetail as detail
  where detail.transno = btrim(p_transno)
    and detail.prodcode = btrim(p_prodcode)
    and (detail.is_deleted is null or detail.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The sales detail was not found.';
  end if;

  line_subtotal := round(p_quantity * coalesce(unit_price, 0), 2);
  update public.salesdetail as detail
  set quantity = p_quantity,
      subtotal = line_subtotal,
      updated_at = now()
  where detail.transno = btrim(p_transno)
    and detail.prodcode = btrim(p_prodcode)
    and (detail.is_deleted is null or detail.is_deleted = false);

  return jsonb_build_object('transno', btrim(p_transno), 'prodcode', btrim(p_prodcode), 'quantity', p_quantity, 'unitprice', unit_price, 'subtotal', line_subtotal);
end;
$$;

create or replace function public.delete_erp_sales_detail(p_transno text, p_prodcode text)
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
      and permissions.module_key = 'salesdetail'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to delete sales details.';
  end if;

  update public.salesdetail as detail
  set is_deleted = true,
      updated_at = now()
  where detail.transno = btrim(p_transno)
    and detail.prodcode = btrim(p_prodcode)
    and (detail.is_deleted is null or detail.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The sales detail was not found or is already removed.';
  end if;

  return jsonb_build_object('transno', btrim(p_transno), 'prodcode', btrim(p_prodcode), 'is_deleted', true);
end;
$$;

revoke all on function public.get_applicable_product_price(text, date) from public, anon;
revoke all on function public.add_erp_sales_detail(text, text, numeric) from public, anon;
revoke all on function public.update_erp_sales_detail(text, text, numeric) from public, anon;
revoke all on function public.delete_erp_sales_detail(text, text) from public, anon;
grant execute on function public.get_applicable_product_price(text, date) to authenticated;
grant execute on function public.add_erp_sales_detail(text, text, numeric) to authenticated;
grant execute on function public.update_erp_sales_detail(text, text, numeric) to authenticated;
grant execute on function public.delete_erp_sales_detail(text, text) to authenticated;
