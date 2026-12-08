create or replace function public.create_erp_job(p_jobcode text, p_jobdesc text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  job_code text;
  job_description text;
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
      and permissions.module_key = 'jobs'
      and permissions.can_read = true
      and permissions.can_create = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to add jobs.';
  end if;

  job_code := nullif(btrim(p_jobcode), '');
  job_description := nullif(btrim(p_jobdesc), '');
  if job_code is null or char_length(job_code) > 4 then
    raise exception using errcode = '22023', message = 'Job code is required and must be 4 characters or fewer.';
  end if;
  if job_description is null or char_length(job_description) > 20 then
    raise exception using errcode = '22023', message = 'Job title is required and must be 20 characters or fewer.';
  end if;
  if exists (select 1 from public.job where jobcode = job_code) then
    raise exception using errcode = '23505', message = 'A job with this code already exists.';
  end if;
  if exists (
    select 1 from public.job
    where lower(btrim(jobdesc)) = lower(job_description)
  ) then
    raise exception using errcode = '23505', message = 'A job with this title already exists.';
  end if;

  insert into public.job (jobcode, jobdesc, is_deleted)
  values (job_code, job_description, false);
  return jsonb_build_object('jobcode', job_code, 'jobdesc', job_description);
end;
$$;

create or replace function public.update_erp_job(p_jobcode text, p_jobdesc text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  job_code text;
  job_description text;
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
      and permissions.module_key = 'jobs'
      and permissions.can_read = true
      and permissions.can_update = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to edit jobs.';
  end if;

  job_code := nullif(btrim(p_jobcode), '');
  job_description := nullif(btrim(p_jobdesc), '');
  if job_code is null or job_description is null or char_length(job_description) > 20 then
    raise exception using errcode = '22023', message = 'A valid job code and title are required.';
  end if;
  if exists (
    select 1 from public.job
    where lower(btrim(jobdesc)) = lower(job_description)
      and jobcode is distinct from job_code
  ) then
    raise exception using errcode = '23505', message = 'A job with this title already exists.';
  end if;

  update public.job as existing
  set jobdesc = job_description
  where existing.jobcode = job_code
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The job was not found or is inactive.';
  end if;
  return jsonb_build_object('jobcode', job_code, 'jobdesc', job_description);
end;
$$;

create or replace function public.soft_delete_erp_job(p_jobcode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  job_code text;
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
      and permissions.module_key = 'jobs'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to remove jobs.';
  end if;

  job_code := nullif(btrim(p_jobcode), '');
  if job_code is null then
    raise exception using errcode = '22023', message = 'A valid job code is required.';
  end if;
  if exists (
    select 1 from public.jobhistory as history
    where history.jobcode = job_code
      and (history.is_deleted is null or history.is_deleted = false)
  ) then
    raise exception using errcode = '23000', message = 'This job cannot be removed because it is linked to employee job history.';
  end if;

  update public.job as existing
  set is_deleted = true
  where existing.jobcode = job_code
    and (existing.is_deleted is null or existing.is_deleted = false);
  if not found then
    raise exception using errcode = 'P0002', message = 'The job was not found or is already inactive.';
  end if;
  return jsonb_build_object('jobcode', job_code, 'is_deleted', true);
end;
$$;

create or replace function public.restore_erp_job(p_jobcode text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := auth.uid();
  caller_metadata jsonb;
  job_code text;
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
      and permissions.module_key = 'jobs'
      and permissions.can_read = true
      and permissions.can_delete = true
  ) then
    raise exception using errcode = '42501', message = 'You do not have permission to restore jobs.';
  end if;

  job_code := nullif(btrim(p_jobcode), '');
  if job_code is null then
    raise exception using errcode = '22023', message = 'A valid job code is required.';
  end if;
  update public.job as existing
  set is_deleted = false
  where existing.jobcode = job_code
    and existing.is_deleted = true;
  if not found then
    raise exception using errcode = 'P0002', message = 'The job was not found or is already active.';
  end if;
  return jsonb_build_object('jobcode', job_code, 'is_deleted', false);
end;
$$;

revoke all on function public.create_erp_job(text, text) from public, anon;
revoke all on function public.update_erp_job(text, text) from public, anon;
revoke all on function public.soft_delete_erp_job(text) from public, anon;
revoke all on function public.restore_erp_job(text) from public, anon;
grant execute on function public.create_erp_job(text, text) to authenticated;
grant execute on function public.update_erp_job(text, text) to authenticated;
grant execute on function public.soft_delete_erp_job(text) to authenticated;
grant execute on function public.restore_erp_job(text) to authenticated;

revoke insert, update, delete on table public.job from public, anon, authenticated;
grant select on table public.job to authenticated;
