alter table public.profiles
  add column if not exists role text,
  add column if not exists username text,
  add column if not exists account_status text;

update public.profiles
set role = 'user'
where role is null;

update public.profiles
set account_status = 'active'
where account_status is null;

alter table public.profiles
  alter column role set default 'user',
  alter column role set not null,
  alter column account_status set default 'active',
  alter column account_status set not null,
  alter column username drop not null;

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('superadmin', 'admin', 'user'));

alter table public.profiles drop constraint if exists profiles_account_status_check;
alter table public.profiles
  add constraint profiles_account_status_check
  check (account_status in ('active', 'blocked'));

create unique index if not exists profiles_username_unique
  on public.profiles (lower(username))
  where username is not null;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    user_id,
    full_name,
    status,
    role,
    username,
    account_status
  )
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), ''),
    'pending',
    'user',
    nullif(btrim(new.raw_user_meta_data ->> 'username'), ''),
    'active'
  )
  on conflict (user_id) do update
  set
    full_name = excluded.full_name,
    username = excluded.username;

  return new;
end;
$$;

revoke all on function public.create_profile_for_new_user() from public, anon, authenticated;
