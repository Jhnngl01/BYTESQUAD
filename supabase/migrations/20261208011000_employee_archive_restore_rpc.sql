create or replace function public.archive_erp_employee(p_empno text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  actor_email text;
  employee_id text;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  select users.raw_app_meta_data, users.email
  into caller_metadata, actor_email
  from auth.users as users
  where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'employees'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to archive employees.';
  end if;

  employee_id := nullif(btrim(p_empno), '');
  if employee_id is null or char_length(employee_id) > 5 then
    raise exception using errcode = '22023', message = 'A valid employee ID is required.';
  end if;

  update public.employee as existing
  set is_deleted = true
  where existing.empno = employee_id
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The employee was not found or is already archived.';
  end if;

  insert into public.audit_log (table_name, action, record_key, old_values, new_values, action_by)
  values (
    'employee', 'EDIT', employee_id,
    jsonb_build_object('empno', employee_id, 'is_deleted', false),
    jsonb_build_object('empno', employee_id, 'is_deleted', true, 'actor_user_id', caller_id),
    pg_catalog.left(coalesce(actor_email, caller_id::text), 50)
  );

  return jsonb_build_object('empno', employee_id, 'is_deleted', true);
end;
$$;

create or replace function public.restore_erp_employee(p_empno text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  actor_email text;
  employee_id text;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  select users.raw_app_meta_data, users.email
  into caller_metadata, actor_email
  from auth.users as users
  where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'employees'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to restore employees.';
  end if;

  employee_id := nullif(btrim(p_empno), '');
  if employee_id is null or char_length(employee_id) > 5 then
    raise exception using errcode = '22023', message = 'A valid employee ID is required.';
  end if;

  update public.employee as existing
  set is_deleted = false
  where existing.empno = employee_id
    and existing.is_deleted = true;
  if not found then
    raise exception using errcode = 'P0002', message = 'The employee was not found or is already active.';
  end if;

  insert into public.audit_log (table_name, action, record_key, old_values, new_values, action_by)
  values (
    'employee', 'EDIT', employee_id,
    jsonb_build_object('empno', employee_id, 'is_deleted', true),
    jsonb_build_object('empno', employee_id, 'is_deleted', false, 'actor_user_id', caller_id),
    pg_catalog.left(coalesce(actor_email, caller_id::text), 50)
  );

  return jsonb_build_object('empno', employee_id, 'is_deleted', false);
end;
$$;

revoke all on function public.archive_erp_employee(text) from public, anon;
revoke all on function public.restore_erp_employee(text) from public, anon;
grant execute on function public.archive_erp_employee(text) to authenticated;
grant execute on function public.restore_erp_employee(text) to authenticated;
