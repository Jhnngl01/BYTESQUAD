alter table public.customer enable row level security;

revoke all on table public.customer from anon;
revoke insert, update, delete on table public.customer from public, anon, authenticated;
grant select on table public.customer to authenticated;

drop policy if exists customer_module_select on public.customer;
create policy customer_module_select
  on public.customer
  for select
  to authenticated
  using (public.hope_has_module_permission('customers', 'read'));

drop policy if exists customer_module_select_guard on public.customer;
create policy customer_module_select_guard
  on public.customer
  as restrictive
  for select
  to authenticated
  using (public.hope_has_module_permission('customers', 'read'));
