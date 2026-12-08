alter table public.jobhistory
  add column if not exists change_type text,
  add column if not exists previous_jobcode text,
  add column if not exists previous_deptcode text,
  add column if not exists previous_salary numeric(12,2),
  add column if not exists new_salary numeric(12,2),
  add column if not exists reason text,
  add column if not exists updated_at timestamptz;

alter table public.jobhistory
  add constraint if not exists jobhistory_change_type_check
  check (change_type is null or change_type in ('Promotion','Department Transfer','Position Change','Salary Adjustment','Other'));

alter table public.jobhistory
  add constraint if not exists jobhistory_salary_check
  check ((previous_salary is null or previous_salary >= 0) and (new_salary is null or new_salary >= 0));

create or replace function public.create_erp_job_history(
  p_empno text,
  p_jobcode text,
  p_effdate date,
  p_deptcode text,
  p_change_type text,
  p_previous_jobcode text,
  p_previous_deptcode text,
  p_previous_salary numeric,
  p_new_salary numeric,
  p_reason text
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
  actor_email text;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  select users.raw_app_meta_data, users.email
  into caller_metadata, actor_email
  from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'jobhistory'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to add job history.';
  end if;

  employee_id := nullif(btrim(p_empno), '');
  if employee_id is null or not exists (
    select 1 from public.employee as employee
    where employee.empno = employee_id
      and (employee.is_deleted is null or employee.is_deleted = false)
  ) then
    raise exception using errcode = 'P0002', message = 'The employee was not found or is inactive.';
  end if;
  if p_jobcode is null or not exists (
    select 1 from public.job as job
    where job.jobcode = p_jobcode
      and (job.is_deleted is null or job.is_deleted = false)
  ) then
    raise exception using errcode = 'P0002', message = 'A valid job position is required.';
  end if;
  if p_deptcode is not null and not exists (
    select 1 from public.department as department
    where department.deptcode = p_deptcode
      and (department.is_deleted is null or department.is_deleted = false)
  ) then
    raise exception using errcode = 'P0002', message = 'A valid department is required.';
  end if;
  if p_effdate is null then
    raise exception using errcode = '22023', message = 'An effective date is required.';
  end if;
  if p_change_type is not null and p_change_type not in ('Promotion','Department Transfer','Position Change','Salary Adjustment','Other') then
    raise exception using errcode = '22023', message = 'The employment change type is invalid.';
  end if;
  if p_previous_salary is not null and p_previous_salary < 0 then
    raise exception using errcode = '22023', message = 'Previous salary cannot be negative.';
  end if;
  if p_new_salary is not null and p_new_salary < 0 then
    raise exception using errcode = '22023', message = 'New salary cannot be negative.';
  end if;
  if p_reason is not null and char_length(btrim(p_reason)) > 500 then
    raise exception using errcode = '22023', message = 'Reason must be 500 characters or fewer.';
  end if;
  if exists (
    select 1 from public.jobhistory as history
    where history.empno = employee_id
      and history.effdate = p_effdate
      and (history.is_deleted is null or history.is_deleted = false)
  ) then
    raise exception using errcode = '23505', message = 'A job history entry already exists for this employee and effective date.';
  end if;

  insert into public.jobhistory (
    empno, jobcode, effdate, deptcode, is_deleted, change_type,
    previous_jobcode, previous_deptcode, previous_salary, new_salary, reason, updated_at
  ) values (
    employee_id, p_jobcode, p_effdate, p_deptcode, false, p_change_type,
    p_previous_jobcode, p_previous_deptcode, p_previous_salary, p_new_salary,
    nullif(btrim(p_reason), ''), now()
  );

  insert into public.audit_log (table_name, action, record_key, old_values, new_values, action_by)
  values (
    'jobhistory', 'CREATE', employee_id,
    '{}'::jsonb,
    jsonb_build_object('empno', employee_id, 'effdate', p_effdate, 'change_type', p_change_type),
    pg_catalog.left(coalesce(actor_email, caller_id::text), 50)
  );

  return jsonb_build_object('empno', employee_id, 'effdate', p_effdate);
end;
$$;

create or replace function public.update_erp_job_history(
  p_empno text,
  p_old_effdate date,
  p_jobcode text,
  p_effdate date,
  p_deptcode text,
  p_change_type text,
  p_previous_jobcode text,
  p_previous_deptcode text,
  p_previous_salary numeric,
  p_new_salary numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  actor_email text;
begin
  if caller_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  select users.raw_app_meta_data, users.email
  into caller_metadata, actor_email
  from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'jobhistory'
      and permissions.can_read = true
      and permissions.can_update = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to edit job history.';
  end if;
  if p_effdate is null then
    raise exception using errcode = '22023', message = 'An effective date is required.';
  end if;
  if p_change_type is not null and p_change_type not in ('Promotion','Department Transfer','Position Change','Salary Adjustment','Other') then
    raise exception using errcode = '22023', message = 'The employment change type is invalid.';
  end if;
  if p_reason is not null and char_length(btrim(p_reason)) > 500 then
    raise exception using errcode = '22023', message = 'Reason must be 500 characters or fewer.';
  end if;
  if p_previous_salary is not null and p_previous_salary < 0 then
    raise exception using errcode = '22023', message = 'Previous salary cannot be negative.';
  end if;
  if p_new_salary is not null and p_new_salary < 0 then
    raise exception using errcode = '22023', message = 'New salary cannot be negative.';
  end if;
  if exists (
    select 1 from public.jobhistory as history
    where history.empno = p_empno
      and history.effdate = p_effdate
      and history.effdate is distinct from p_old_effdate
      and (history.is_deleted is null or history.is_deleted = false)
  ) then
    raise exception using errcode = '23505', message = 'A job history entry already exists for this employee and effective date.';
  end if;

  update public.jobhistory as history
  set jobcode = p_jobcode,
      effdate = p_effdate,
      deptcode = p_deptcode,
      change_type = p_change_type,
      previous_jobcode = p_previous_jobcode,
      previous_deptcode = p_previous_deptcode,
      previous_salary = p_previous_salary,
      new_salary = p_new_salary,
      reason = nullif(btrim(p_reason), ''),
      updated_at = now()
  where history.empno = p_empno
    and history.effdate = p_old_effdate
    and (history.is_deleted is null or history.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The job history entry was not found or is inactive.';
  end if;

  insert into public.audit_log (table_name, action, record_key, old_values, new_values, action_by)
  values (
    'jobhistory', 'EDIT', p_empno,
    jsonb_build_object('empno', p_empno, 'effdate', p_old_effdate),
    jsonb_build_object('empno', p_empno, 'effdate', p_effdate, 'change_type', p_change_type),
    pg_catalog.left(coalesce(actor_email, caller_id::text), 50)
  );

  return jsonb_build_object('empno', p_empno, 'effdate', p_effdate);
end;
$$;

revoke all on function public.create_erp_job_history(text, text, date, text, text, text, text, numeric, numeric, text) from public, anon;
revoke all on function public.update_erp_job_history(text, date, text, date, text, text, text, text, numeric, numeric, text) from public, anon;
grant execute on function public.create_erp_job_history(text, text, date, text, text, text, text, numeric, numeric, text) to authenticated;
grant execute on function public.update_erp_job_history(text, date, text, date, text, text, text, text, numeric, numeric, text) to authenticated;

revoke insert, update, delete on table public.jobhistory from public, anon, authenticated;
grant select on table public.jobhistory to authenticated;
