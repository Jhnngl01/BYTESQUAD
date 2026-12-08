alter table public.payment
  add column if not exists method text,
  add column if not exists reference text,
  add column if not exists remarks text,
  add column if not exists status text,
  add column if not exists updated_at timestamptz;

alter table public.payment
  add constraint if not exists payment_amount_check
  check (amount is null or amount > 0);

alter table public.payment
  add constraint if not exists payment_status_check
  check (status is null or status in ('Unpaid', 'Partially Paid', 'Fully Paid', 'Overpaid'));

create or replace function public.record_erp_payment(
  p_transno text,
  p_paydate date,
  p_amount numeric,
  p_method text,
  p_reference text,
  p_remarks text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  receipt_no text;
  next_number bigint;
  transaction_total numeric(14,2);
  paid_total numeric(14,2);
  outstanding numeric(14,2);
  payment_status text;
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
      and permissions.module_key = 'payments'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to record payments.';
  end if;

  if p_paydate is null then
    raise exception using errcode = '22023', message = 'A payment date is required.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception using errcode = '22023', message = 'Payment amount must be greater than zero.';
  end if;
  if round(p_amount, 2) <> p_amount then
    raise exception using errcode = '22023', message = 'Payment amount supports up to 2 decimal places.';
  end if;
  if p_method is null or btrim(p_method) = '' then
    raise exception using errcode = '22023', message = 'A payment method is required.';
  end if;

  if not exists (
    select 1 from public.sales as sales
    where sales.transno = btrim(p_transno)
      and (sales.is_deleted is null or sales.is_deleted = false)
  ) then
    raise exception using errcode = 'P0002', message = 'The sales transaction was not found.';
  end if;

  perform pg_advisory_xact_lock(88218463, 1);
  select coalesce(max(case
    when payment.orno ~ '^OR[0-9]{5,7}$'
      then substring(payment.orno from 3)::bigint
    else 0
  end), 0) + 1
  into next_number
  from public.payment as payment;
  receipt_no := 'OR' || lpad(next_number::text, 6, '0');

  select coalesce(sum(detail.subtotal), 0)
  into transaction_total
  from public.salesdetail as detail
  where detail.transno = btrim(p_transno)
    and (detail.is_deleted is null or detail.is_deleted = false);

  select coalesce(sum(payment.amount), 0)
  into paid_total
  from public.payment as payment
  where payment.transno = btrim(p_transno)
    and (payment.is_deleted is null or payment.is_deleted = false);

  outstanding := transaction_total - paid_total;
  if outstanding <= 0 then
    raise exception using errcode = 'P0002', message = 'This sales transaction is already fully paid.';
  end if;
  if p_amount > outstanding then
    raise exception using errcode = '22023', message = 'Payment amount exceeds the outstanding balance.';
  end if;

  if p_amount = outstanding then
    payment_status := 'Fully Paid';
  elsif paid_total + p_amount > transaction_total then
    payment_status := 'Overpaid';
  else
    payment_status := 'Partially Paid';
  end if;

  insert into public.payment (
    orno, paydate, amount, transno, method, reference, remarks, status, is_deleted, updated_at
  ) values (
    receipt_no, p_paydate, p_amount, btrim(p_transno), btrim(p_method),
    nullif(btrim(p_reference), ''), nullif(btrim(p_remarks), ''),
    payment_status, false, now()
  );

  return jsonb_build_object(
    'orno', receipt_no,
    'transno', btrim(p_transno),
    'amount', p_amount,
    'status', payment_status,
    'transaction_total', transaction_total,
    'paid_total', paid_total + p_amount,
    'outstanding_balance', outstanding - p_amount
  );
end;
$$;

revoke all on function public.record_erp_payment(text, date, numeric, text, text, text) from public, anon;
grant execute on function public.record_erp_payment(text, date, numeric, text, text, text) to authenticated;
