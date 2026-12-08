create or replace function public.create_erp_sale(
  p_salesdate date,
  p_custno text,
  p_empno text,
  p_details jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  transaction_no text;
  next_number bigint;
  detail record;
  detail_product text;
  detail_quantity numeric;
  detail_unitprice numeric;
  detail_subtotal numeric;
  detail_count integer := 0;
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
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'sales'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to create sales.';
  end if;

  if p_salesdate is null then
    raise exception using errcode = '22023', message = 'A sales date is required.';
  end if;
  if p_custno is null or not exists (
    select 1 from public.customer as customer
    where customer.custno = btrim(p_custno)
      and (customer.is_deleted is null or customer.is_deleted = false)
  ) then
    raise exception using errcode = 'P0002', message = 'A valid active customer is required.';
  end if;
  if p_empno is null or not exists (
    select 1 from public.employee as employee
    where employee.empno = btrim(p_empno)
      and (employee.is_deleted is null or employee.is_deleted = false)
  ) then
    raise exception using errcode = 'P0002', message = 'A valid active salesperson is required.';
  end if;
  if jsonb_typeof(p_details) is distinct from 'array' or jsonb_array_length(p_details) < 1 then
    raise exception using errcode = '22023', message = 'At least one sales detail is required.';
  end if;

  perform pg_advisory_xact_lock(88218462, 1);
  select coalesce(max(case
    when sales.transno ~ '^TR[0-9]{5,7}$'
      then substring(sales.transno from 3)::bigint
    else 0
  end), 0) + 1
  into next_number
  from public.sales as sales;
  transaction_no := 'TR' || lpad(next_number::text, 6, '0');
  if char_length(transaction_no) > 8 then
    transaction_no := 'TR' || next_number::text;
  end if;

  insert into public.sales (transno, salesdate, custno, empno, is_deleted)
  values (transaction_no, p_salesdate, btrim(p_custno), btrim(p_empno), false);

  for detail in
    select value
    from jsonb_array_elements(p_details)
  loop
    detail_count := detail_count + 1;
    detail_product := nullif(btrim(detail.value ->> 'prodcode'), '');
    begin
      detail_quantity := (detail.value ->> 'quantity')::numeric;
    exception when invalid_text_representation then
      raise exception using errcode = '22023', message = 'A valid quantity is required.';
    end;

    if detail_product is null or not exists (
      select 1 from public.product as product
      where product.prodcode = detail_product
        and (product.is_deleted is null or product.is_deleted = false)
    ) then
      raise exception using errcode = 'P0002', message = 'A valid active product is required.';
    end if;
    if detail_quantity is null or detail_quantity <= 0 or detail_quantity > 99999999.99 then
      raise exception using errcode = '22023', message = 'Quantity must be greater than zero.';
    end if;
    if exists (
      select 1 from public.salesdetail as detail
      where detail.transno = transaction_no
        and detail.prodcode = detail_product
        and (detail.is_deleted is null or detail.is_deleted = false)
    ) then
      raise exception using errcode = '23505', message = 'A duplicate product exists in this sales transaction.';
    end if;

    select price.unitprice
    into detail_unitprice
    from public.pricehist as price
    where price.prodcode = detail_product
      and price.effdate <= p_salesdate
      and (price.is_deleted is null or price.is_deleted = false)
    order by price.effdate desc
    limit 1;
    if detail_unitprice is null then
      raise exception using errcode = 'P0002', message = 'No applicable product price exists for this sales date.';
    end if;

    detail_subtotal := round(detail_quantity * detail_unitprice, 2);
    insert into public.salesdetail (
      transno, prodcode, quantity, unitprice, subtotal, is_deleted, updated_at
    ) values (
      transaction_no, detail_product, detail_quantity, detail_unitprice,
      detail_subtotal, false, now()
    );
  end loop;

  return jsonb_build_object('transno', transaction_no, 'salesdate', p_salesdate, 'custno', btrim(p_custno), 'empno', btrim(p_empno));
end;
$$;

revoke all on function public.create_erp_sale(date, text, text, jsonb) from public, anon;
grant execute on function public.create_erp_sale(date, text, text, jsonb) to authenticated;
