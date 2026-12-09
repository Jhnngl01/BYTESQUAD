create or replace function public.get_erp_product_master_report()
returns table (
  prodcode text,
  description text,
  unit text,
  unitprice numeric,
  effdate date,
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
  select users.raw_app_meta_data into caller_metadata
  from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'reports'
      and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'report_product_master'
      and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'products'
      and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id
      and permissions.module_key = 'pricing'
      and permissions.can_read = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to view the Product Master List report.';
  end if;

  return query
  select
    product.prodcode,
    product.description,
    product.unit,
    (select price.unitprice
       from public.pricehist as price
      where price.prodcode = product.prodcode
        and price.effdate <= current_date
        and (price.is_deleted is null or price.is_deleted = false)
      order by price.effdate desc
      limit 1) as unitprice,
    (select price.effdate
       from public.pricehist as price
      where price.prodcode = product.prodcode
        and price.effdate <= current_date
        and (price.is_deleted is null or price.is_deleted = false)
      order by price.effdate desc
      limit 1) as effdate,
    coalesce(product.is_deleted, false)
  from public.product as product
  where product.is_deleted is null or product.is_deleted = false
  order by product.description asc nulls last, product.prodcode asc;
end;
$$;

create or replace function public.get_erp_active_employees_report()
returns table (
  empno text,
  firstname text,
  lastname text,
  hiredate date,
  sepdate date,
  deptcode text,
  deptname text,
  jobcode text,
  jobdesc text,
  employment_status text,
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
  if caller_id is null then raise exception using errcode = '42501', message = 'Authentication is required.'; end if;
  select users.raw_app_meta_data into caller_metadata from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'reports' and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'report_active_employees' and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'employees' and permissions.can_read = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to view the Active Employees report.';
  end if;

  return query
  select employee.empno, employee.firstname, employee.lastname, employee.hiredate, employee.sepdate,
         latest.deptcode, department.deptname, latest.jobcode, job.jobdesc,
         'Active'::text, coalesce(employee.is_deleted, false)
  from public.employee as employee
  left join lateral (
    select history.jobcode, history.deptcode
    from public.jobhistory as history
    where history.empno = employee.empno
      and history.effdate <= current_date
      and (history.is_deleted is null or history.is_deleted = false)
    order by history.effdate desc
    limit 1
  ) latest on true
  left join public.department as department on department.deptcode = latest.deptcode
  left join public.job as job on job.jobcode = latest.jobcode
  where (employee.is_deleted is null or employee.is_deleted = false)
    and (employee.hiredate is null or employee.hiredate <= current_date)
    and (employee.sepdate is null or employee.sepdate > current_date)
  order by employee.lastname asc nulls last, employee.firstname asc nulls last, employee.empno asc;
end;
$$;

create or replace function public.get_erp_all_employees_report()
returns table (
  empno text,
  firstname text,
  lastname text,
  hiredate date,
  sepdate date,
  deptcode text,
  deptname text,
  jobcode text,
  jobdesc text,
  employment_status text,
  archive_status text,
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
  if caller_id is null then raise exception using errcode = '42501', message = 'Authentication is required.'; end if;
  select users.raw_app_meta_data into caller_metadata from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'reports' and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'report_all_employees' and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'employees' and permissions.can_read = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to view the All Employees report.';
  end if;

  return query
  select employee.empno, employee.firstname, employee.lastname, employee.hiredate, employee.sepdate,
         latest.deptcode, department.deptname, latest.jobcode, job.jobdesc,
         case
           when coalesce(employee.is_deleted, false) then 'Archived'
           when employee.sepdate is not null and employee.sepdate <= current_date then 'Separated'
           when employee.hiredate is not null and employee.hiredate > current_date then 'Inactive'
           else 'Active'
         end::text,
         case when coalesce(employee.is_deleted, false) then 'Archived' else 'Current' end::text,
         coalesce(employee.is_deleted, false)
  from public.employee as employee
  left join lateral (
    select history.jobcode, history.deptcode
    from public.jobhistory as history
    where history.empno = employee.empno
      and history.effdate <= current_date
      and (history.is_deleted is null or history.is_deleted = false)
    order by history.effdate desc
    limit 1
  ) latest on true
  left join public.department as department on department.deptcode = latest.deptcode
  left join public.job as job on job.jobcode = latest.jobcode
  order by employee.lastname asc nulls last, employee.firstname asc nulls last, employee.empno asc;
end;
$$;

create or replace function public.get_erp_employee_job_history_report()
returns table (
  empno text,
  firstname text,
  lastname text,
  previous_jobcode text,
  previous_jobdesc text,
  new_jobcode text,
  new_jobdesc text,
  previous_deptcode text,
  previous_deptname text,
  new_deptcode text,
  new_deptname text,
  previous_salary numeric,
  new_salary numeric,
  change_type text,
  effdate date,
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
  if caller_id is null then raise exception using errcode = '42501', message = 'Authentication is required.'; end if;
  select users.raw_app_meta_data into caller_metadata from auth.users as users where users.id = caller_id;
  if not found or caller_metadata ->> 'status' is distinct from 'active' then
    raise exception using errcode = '42501', message = 'An active account is required.';
  end if;
  if not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'reports' and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'report_employee_job_history' and permissions.can_read = true
  ) or not exists (
    select 1 from public.erp_module_permissions as permissions
    where permissions.user_id = caller_id and permissions.module_key = 'jobhistory' and permissions.can_read = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to view the Employee Job History report.';
  end if;

  return query
  select history.empno, employee.firstname, employee.lastname,
         history.previous_jobcode,
         previous_job.jobdesc,
         history.jobcode,
         new_job.jobdesc,
         history.previous_deptcode,
         previous_department.deptname,
         history.deptcode,
         new_department.deptname,
         history.previous_salary,
         history.new_salary,
         history.change_type,
         history.effdate,
         history.reason,
         coalesce(history.is_deleted, false)
  from public.jobhistory as history
  join public.employee as employee on employee.empno = history.empno
  left join public.job as previous_job on previous_job.jobcode = history.previous_jobcode
  left join public.job as new_job on new_job.jobcode = history.jobcode
  left join public.department as previous_department on previous_department.deptcode = history.previous_deptcode
  left join public.department as new_department on new_department.deptcode = history.deptcode
  where (history.is_deleted is null or history.is_deleted = false)
    and history.effdate <= current_date
  order by history.effdate desc nulls last, history.empno asc;
end;
$$;

revoke all on function public.get_erp_product_master_report() from public, anon;
revoke all on function public.get_erp_active_employees_report() from public, anon;
revoke all on function public.get_erp_all_employees_report() from public, anon;
revoke all on function public.get_erp_employee_job_history_report() from public, anon;
grant execute on function public.get_erp_product_master_report() to authenticated;
grant execute on function public.get_erp_active_employees_report() to authenticated;
grant execute on function public.get_erp_all_employees_report() to authenticated;
grant execute on function public.get_erp_employee_job_history_report() to authenticated;
