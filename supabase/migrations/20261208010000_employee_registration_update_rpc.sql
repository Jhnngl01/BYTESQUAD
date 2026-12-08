create or replace function public.create_erp_employee(
  p_empno text,
  p_firstname text,
  p_lastname text,
  p_hiredate date,
  p_sepdate date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  employee_id text;
  first_name text;
  last_name text;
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
      and permissions.module_key = 'employees'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to register employees.';
  end if;

  employee_id := nullif(btrim(p_empno), '');
  first_name := nullif(btrim(p_firstname), '');
  last_name := nullif(btrim(p_lastname), '');
  if employee_id is null or char_length(employee_id) > 5 then
    raise exception using errcode = '22023', message = 'Employee ID is required and must be 5 characters or fewer.';
  end if;
  if first_name is null or char_length(first_name) > 15 then
    raise exception using errcode = '22023', message = 'First name is required and must be 15 characters or fewer.';
  end if;
  if last_name is null or char_length(last_name) > 15 then
    raise exception using errcode = '22023', message = 'Last name is required and must be 15 characters or fewer.';
  end if;
  if p_hiredate is not null and p_sepdate is not null and p_sepdate < p_hiredate then
    raise exception using errcode = '22023', message = 'Separation date cannot be earlier than hire date.';
  end if;
  if exists (select 1 from public.employee where empno = employee_id) then
    raise exception using errcode = '23505', message = 'An employee with this ID already exists.';
  end if;

  insert into public.employee (empno, firstname, lastname, hiredate, sepdate, is_deleted)
  values (employee_id, first_name, last_name, p_hiredate, p_sepdate, false);
  return jsonb_build_object('empno', employee_id);
end;
$$;

create or replace function public.update_erp_employee(
  p_empno text,
  p_firstname text,
  p_lastname text,
  p_hiredate date,
  p_sepdate date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  employee_id text;
  first_name text;
  last_name text;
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
      and permissions.module_key = 'employees'
      and permissions.can_read = true
      and permissions.can_update = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to update employees.';
  end if;

  employee_id := nullif(btrim(p_empno), '');
  first_name := nullif(btrim(p_firstname), '');
  last_name := nullif(btrim(p_lastname), '');
  if employee_id is null or char_length(employee_id) > 5 then
    raise exception using errcode = '22023', message = 'A valid employee ID is required.';
  end if;
  if first_name is null or char_length(first_name) > 15 then
    raise exception using errcode = '22023', message = 'First name is required and must be 15 characters or fewer.';
  end if;
  if last_name is null or char_length(last_name) > 15 then
    raise exception using errcode = '22023', message = 'Last name is required and must be 15 characters or fewer.';
  end if;
  if p_hiredate is not null and p_sepdate is not null and p_sepdate < p_hiredate then
    raise exception using errcode = '22023', message = 'Separation date cannot be earlier than hire date.';
  end if;

  update public.employee as existing
  set firstname = first_name,
      lastname = last_name,
      hiredate = p_hiredate,
      sepdate = p_sepdate
  where existing.empno = employee_id
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The employee was not found or is inactive.';
  end if;

  return jsonb_build_object('empno', employee_id);
end;
$$;

revoke all on function public.create_erp_employee(text, text, text, date, date) from public, anon;
revoke all on function public.update_erp_employee(text, text, text, date, date) from public, anon;
grant execute on function public.create_erp_employee(text, text, text, date, date) to authenticated;
grant execute on function public.update_erp_employee(text, text, text, date, date) to authenticated;

revoke insert, update, delete on table public.employee from public, anon, authenticated;
grant select on table public.employee to authenticated;
