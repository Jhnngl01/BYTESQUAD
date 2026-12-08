create or replace function public.get_erp_job_history(p_empno text)
returns table (
  empno text,
  jobcode text,
  effdate date,
  deptcode text,
  change_type text,
  previous_jobcode text,
  previous_deptcode text,
  previous_salary numeric,
  new_salary numeric,
  reason text,
  is_deleted boolean
)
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
      and permissions.module_key = 'jobhistory'
      and permissions.can_read = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to view job history.';
  end if;

  if p_empno is null or btrim(p_empno) = '' then
    raise exception using errcode = '22023', message = 'A valid employee ID is required.';
  end if;

  if not exists (
    select 1 from public.employee as employee
    where employee.empno = btrim(p_empno)
  ) then
    raise exception using errcode = 'P0002', message = 'The employee was not found.';
  end if;

  return query
  select
    history.empno,
    history.jobcode,
    history.effdate,
    history.deptcode,
    history.change_type,
    history.previous_jobcode,
    history.previous_deptcode,
    history.previous_salary,
    history.new_salary,
    history.reason,
    history.is_deleted
  from public.jobhistory as history
  where history.empno = btrim(p_empno)
  order by history.effdate desc nulls last, history.jobcode asc;
end;
$$;

revoke all on function public.get_erp_job_history(text) from public, anon;
grant execute on function public.get_erp_job_history(text) to authenticated;
