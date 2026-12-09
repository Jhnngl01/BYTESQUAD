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

create or replace function public.get_erp_employee_profile(p_empno text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  employee_id text;
  employee_record record;
  latest_history record;
  can_view_history boolean := false;
  can_view_salary boolean := false;
  history_rows jsonb := '[]'::jsonb;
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
      and permissions.module_key = 'employees'
      and permissions.can_read = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to view employees.';
  end if;

  employee_id := nullif(btrim(p_empno), '');
  if employee_id is null then
    raise exception using errcode = '22023', message = 'A valid employee ID is required.';
  end if;

  select employee.empno, employee.firstname, employee.lastname,
         employee.hiredate, employee.sepdate, employee.is_deleted
  into employee_record
  from public.employee as employee
  where employee.empno = employee_id;

  if not found then
    raise exception using errcode = 'P0002', message = 'The employee was not found.';
  end if;

  select history.jobcode, history.deptcode, job.jobdesc, department.deptname
  into latest_history
  from public.jobhistory as history
  left join public.job as job on job.jobcode = history.jobcode
  left join public.department as department on department.deptcode = history.deptcode
  where history.empno = employee_id
    and history.effdate <= current_date
    and (history.is_deleted is null or history.is_deleted = false)
  order by history.effdate desc nulls last, history.jobcode asc
  limit 1;

  select exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'jobhistory'
      and permissions.can_read = true
  ) into can_view_history;

  select exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'pricing'
      and permissions.can_read = true
  ) into can_view_salary;

  if can_view_history then
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'effdate', history.effdate,
        'change_type', history.change_type,
        'previous_jobcode', history.previous_jobcode,
        'new_jobcode', history.jobcode,
        'previous_jobdesc', previous_job.jobdesc,
        'new_jobdesc', new_job.jobdesc,
        'previous_deptcode', history.previous_deptcode,
        'new_deptcode', history.deptcode,
        'previous_deptname', previous_department.deptname,
        'new_deptname', new_department.deptname,
        'previous_salary', case when can_view_salary then history.previous_salary else null end,
        'new_salary', case when can_view_salary then history.new_salary else null end,
        'reason', history.reason
      ) order by history.effdate desc nulls last, history.jobcode asc
    ), '[]'::jsonb)
    into history_rows
    from public.jobhistory as history
    left join public.job as previous_job on previous_job.jobcode = history.previous_jobcode
    left join public.job as new_job on new_job.jobcode = history.jobcode
    left join public.department as previous_department on previous_department.deptcode = history.previous_deptcode
    left join public.department as new_department on new_department.deptcode = history.deptcode
    where history.empno = employee_id
      and history.effdate <= current_date
      and (history.is_deleted is null or history.is_deleted = false);
  end if;

  return jsonb_build_object(
    'empno', employee_record.empno,
    'firstname', employee_record.firstname,
    'lastname', employee_record.lastname,
    'hiredate', employee_record.hiredate,
    'sepdate', employee_record.sepdate,
    'is_deleted', coalesce(employee_record.is_deleted, false),
    'employment_status', case
      when coalesce(employee_record.is_deleted, false) then 'Archived'
      when employee_record.sepdate is not null and employee_record.sepdate <= current_date then 'Separated'
      when employee_record.hiredate is not null and employee_record.hiredate > current_date then 'Inactive'
      else 'Active'
    end,
    'current_jobcode', latest_history.jobcode,
    'current_jobdesc', latest_history.jobdesc,
    'current_deptcode', latest_history.deptcode,
    'current_deptname', latest_history.deptname,
    'job_history', history_rows,
    'job_history_visible', can_view_history
  );
end;
$$;

revoke all on function public.get_erp_employee_profile(text) from public, anon;
grant execute on function public.get_erp_employee_profile(text) to authenticated;
