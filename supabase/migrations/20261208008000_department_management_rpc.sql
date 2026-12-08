create or replace function public.create_erp_department(p_deptcode text, p_deptname text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  department_code text;
  department_name text;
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
      and permissions.module_key = 'departments'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to add departments.';
  end if;

  department_code := nullif(btrim(p_deptcode), '');
  department_name := nullif(btrim(p_deptname), '');
  if department_code is null or char_length(department_code) > 3 then
    raise exception using errcode = '22023', message = 'Department code is required and must be 3 characters or fewer.';
  end if;
  if department_name is null or char_length(department_name) > 20 then
    raise exception using errcode = '22023', message = 'Department name is required and must be 20 characters or fewer.';
  end if;
  if exists (select 1 from public.department where deptcode = department_code) then
    raise exception using errcode = '23505', message = 'A department with this code already exists.';
  end if;
  if exists (
    select 1 from public.department
    where lower(btrim(deptname)) = lower(department_name)
  ) then
    raise exception using errcode = '23505', message = 'A department with this name already exists.';
  end if;

  insert into public.department (deptcode, deptname, is_deleted)
  values (department_code, department_name, false);
  return jsonb_build_object('deptcode', department_code, 'deptname', department_name);
end;
$$;

create or replace function public.update_erp_department(p_deptcode text, p_deptname text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  department_code text;
  department_name text;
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
      and permissions.module_key = 'departments'
      and permissions.can_read = true
      and permissions.can_update = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to edit departments.';
  end if;

  department_code := nullif(btrim(p_deptcode), '');
  department_name := nullif(btrim(p_deptname), '');
  if department_code is null or department_name is null or char_length(department_name) > 20 then
    raise exception using errcode = '22023', message = 'A valid department code and name are required.';
  end if;
  if exists (
    select 1 from public.department
    where lower(btrim(deptname)) = lower(department_name)
      and deptcode is distinct from department_code
  ) then
    raise exception using errcode = '23505', message = 'A department with this name already exists.';
  end if;

  update public.department as existing
  set deptname = department_name
  where existing.deptcode = department_code
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The department was not found or is inactive.';
  end if;

  return jsonb_build_object('deptcode', department_code, 'deptname', department_name);
end;
$$;

create or replace function public.soft_delete_erp_department(p_deptcode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  department_code text;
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
      and permissions.module_key = 'departments'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to remove departments.';
  end if;

  department_code := nullif(btrim(p_deptcode), '');
  if department_code is null then
    raise exception using errcode = '22023', message = 'A valid department code is required.';
  end if;
  if exists (
    select 1 from public.jobhistory as history
    where history.deptcode = department_code
      and (history.is_deleted is null or history.is_deleted = false)
  ) then
    raise exception using errcode = '23000', message = 'This department cannot be removed because it is linked to employee job history.';
  end if;

  update public.department as existing
  set is_deleted = true
  where existing.deptcode = department_code
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The department was not found or is already inactive.';
  end if;
  return jsonb_build_object('deptcode', department_code, 'is_deleted', true);
end;
$$;

create or replace function public.restore_erp_department(p_deptcode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  department_code text;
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
      and permissions.module_key = 'departments'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to restore departments.';
  end if;

  department_code := nullif(btrim(p_deptcode), '');
  if department_code is null then
    raise exception using errcode = '22023', message = 'A valid department code is required.';
  end if;
  update public.department as existing
  set is_deleted = false
  where existing.deptcode = department_code
    and existing.is_deleted = true;
  if not found then
    raise exception using errcode = 'P0002', message = 'The department was not found or is already active.';
  end if;
  return jsonb_build_object('deptcode', department_code, 'is_deleted', false);
end;
$$;

revoke all on function public.create_erp_department(text, text) from public, anon;
revoke all on function public.update_erp_department(text, text) from public, anon;
revoke all on function public.soft_delete_erp_department(text) from public, anon;
revoke all on function public.restore_erp_department(text) from public, anon;
grant execute on function public.create_erp_department(text, text) to authenticated;
grant execute on function public.update_erp_department(text, text) to authenticated;
grant execute on function public.soft_delete_erp_department(text) to authenticated;
grant execute on function public.restore_erp_department(text) to authenticated;

revoke insert, update, delete on table public.department from public, anon, authenticated;
grant select on table public.department to authenticated;
