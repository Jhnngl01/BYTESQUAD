create or replace function public.manage_erp_module_permissions_with_audit(
  p_target_user_id uuid,
  p_actor_user_id uuid,
  p_permissions jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  supported_modules text[] := array[
    'customers', 'products', 'pricing', 'employees', 'jobs', 'departments', 'jobhistory', 'sales', 'payments', 'salesdetail',
    'reports', 'report_top_customers', 'report_product_master', 'report_top_products', 'report_active_employees',
    'report_all_employees', 'report_employee_job_history', 'report_top_sales', 'report_payments', 'report_sources'
  ];
  seen_modules text[] := array[]::text[];
  actor_metadata jsonb;
  actor_email text;
  actor_role text;
  target_metadata jsonb;
  target_role text;
  permission_entry jsonb;
  current_permission public.erp_module_permissions%rowtype;
  requested_module_key text;
  action_key text;
  old_value boolean;
  new_value boolean;
  has_current_permission boolean;
  changed_permissions integer := 0;
begin
  if p_target_user_id is null or p_actor_user_id is null then
    raise exception using errcode = '22023', message = 'A target and authenticated actor are required.';
  end if;
  if p_actor_user_id = p_target_user_id then
    raise exception using errcode = '42501', message = 'You cannot manage your own module rights.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(67283422, 1);

  select users.raw_app_meta_data, users.email
  into actor_metadata, actor_email
  from auth.users as users
  where users.id = p_actor_user_id
  for share;
  if not found then
    raise exception using errcode = '42501', message = 'The authenticated actor was not found.';
  end if;
  actor_role := actor_metadata ->> 'role';
  if actor_metadata ->> 'status' is distinct from 'active'
    or (actor_role is distinct from 'admin' and actor_role is distinct from 'superadmin') then
    raise exception using errcode = '42501', message = 'Active Admin or Super Admin access is required.';
  end if;

  select users.raw_app_meta_data
  into target_metadata
  from auth.users as users
  where users.id = p_target_user_id
  for share;
  if not found then
    raise exception using errcode = 'P0002', message = 'The requested account was not found.';
  end if;
  target_role := target_metadata ->> 'role';
  if (actor_role = 'admin' and target_role is distinct from 'user')
    or (actor_role = 'superadmin' and target_role is distinct from 'user' and target_role is distinct from 'admin') then
    raise exception using errcode = '42501', message = 'You are not authorized to manage rights for this account.';
  end if;
  if exists (
    select permissions.module_key
    from public.erp_module_permissions as permissions
    where permissions.user_id = p_target_user_id
    group by permissions.module_key
    having count(*) > 1
  ) then
    raise exception using errcode = '23514', message = 'Duplicate stored module permissions prevent a safe update.';
  end if;

  if jsonb_typeof(p_permissions) is distinct from 'array'
    or jsonb_array_length(p_permissions) <> pg_catalog.cardinality(supported_modules) then
    raise exception using errcode = '22023', message = 'Provide permissions for every supported module.';
  end if;

  for permission_entry in
    select permissions.value
    from pg_catalog.jsonb_array_elements(p_permissions) as permissions(value)
  loop
    if jsonb_typeof(permission_entry) is distinct from 'object'
      or permission_entry - array['module_key', 'can_read', 'can_create', 'can_update', 'can_delete'] <> '{}'::jsonb then
      raise exception using errcode = '22023', message = 'Each module permission must contain only supported fields.';
    end if;

    requested_module_key := permission_entry ->> 'module_key';
    if requested_module_key is null or not (requested_module_key = any(supported_modules)) or requested_module_key = any(seen_modules) then
      raise exception using errcode = '22023', message = 'A module permission key is invalid or duplicated.';
    end if;
    if jsonb_typeof(permission_entry -> 'can_read') is distinct from 'boolean'
      or jsonb_typeof(permission_entry -> 'can_create') is distinct from 'boolean'
      or jsonb_typeof(permission_entry -> 'can_update') is distinct from 'boolean'
      or jsonb_typeof(permission_entry -> 'can_delete') is distinct from 'boolean' then
      raise exception using errcode = '22023', message = 'All actions must be explicitly true or false.';
    end if;
    if ((permission_entry ->> 'can_create')::boolean
      or (permission_entry ->> 'can_update')::boolean
      or (permission_entry ->> 'can_delete')::boolean)
      and not (permission_entry ->> 'can_read')::boolean then
      raise exception using errcode = '22023', message = 'Read permission is required before write access.';
    end if;
    if (requested_module_key = 'reports' or pg_catalog.left(requested_module_key, 7) = 'report_')
      and ((permission_entry ->> 'can_create')::boolean
        or (permission_entry ->> 'can_update')::boolean
        or (permission_entry ->> 'can_delete')::boolean) then
      raise exception using errcode = '22023', message = 'Reports access is read-only.';
    end if;

    select permissions.*
    into current_permission
    from public.erp_module_permissions as permissions
    where permissions.user_id = p_target_user_id
      and permissions.module_key = requested_module_key
    for update;
    has_current_permission := found;

    foreach action_key in array array['can_read', 'can_create', 'can_update', 'can_delete']
    loop
      if has_current_permission then
        case action_key
          when 'can_read' then old_value := coalesce(current_permission.can_read, false);
          when 'can_create' then old_value := coalesce(current_permission.can_create, false);
          when 'can_update' then old_value := coalesce(current_permission.can_update, false);
          else old_value := coalesce(current_permission.can_delete, false);
        end case;
      else
        old_value := false;
      end if;
      new_value := (permission_entry ->> action_key)::boolean;

      if old_value is distinct from new_value then
        insert into public.audit_log (table_name, action, record_key, old_values, new_values, action_by)
        values (
          'erp_module_permissions',
          'EDIT',
          p_target_user_id::text,
          jsonb_build_object('target_user_id', p_target_user_id, 'module_key', requested_module_key, 'permission', action_key, 'value', old_value),
          jsonb_build_object(
            'target_user_id', p_target_user_id,
            'module_key', requested_module_key,
            'permission', action_key,
            'previous_value', old_value,
            'new_value', new_value,
            'change', case when new_value then 'granted' else 'revoked' end,
            'actor_user_id', p_actor_user_id
          ),
          pg_catalog.left(coalesce(actor_email, p_actor_user_id::text), 50)
        );
        changed_permissions := changed_permissions + 1;
      end if;
    end loop;

    if has_current_permission then
      update public.erp_module_permissions as existing
      set can_read = (permission_entry ->> 'can_read')::boolean,
          can_create = (permission_entry ->> 'can_create')::boolean,
          can_update = (permission_entry ->> 'can_update')::boolean,
          can_delete = (permission_entry ->> 'can_delete')::boolean
      where existing.user_id = p_target_user_id
        and existing.module_key = requested_module_key;
    else
      insert into public.erp_module_permissions (user_id, module_key, can_read, can_create, can_update, can_delete)
      values (
        p_target_user_id,
        requested_module_key,
        (permission_entry ->> 'can_read')::boolean,
        (permission_entry ->> 'can_create')::boolean,
        (permission_entry ->> 'can_update')::boolean,
        (permission_entry ->> 'can_delete')::boolean
      );
    end if;

    seen_modules := pg_catalog.array_append(seen_modules, requested_module_key);
  end loop;

  if pg_catalog.cardinality(seen_modules) <> pg_catalog.cardinality(supported_modules) then
    raise exception using errcode = '22023', message = 'Provide permissions for every supported module.';
  end if;

  return jsonb_build_object('permissions', p_permissions, 'changes', changed_permissions);
end;
$$;

revoke all on function public.manage_erp_module_permissions_with_audit(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.manage_erp_module_permissions_with_audit(uuid, uuid, jsonb) to service_role;
revoke insert, update, delete on table public.erp_module_permissions from public, anon, authenticated;

do $$
declare
  setter record;
begin
  for setter in
    select procedures.oid::regprocedure as signature
    from pg_catalog.pg_proc as procedures
    join pg_catalog.pg_namespace as namespaces on namespaces.oid = procedures.pronamespace
    where namespaces.nspname = 'public'
      and procedures.proname in ('set_erp_module_permissions', 'set_erp_module_permissions_batch')
  loop
    execute pg_catalog.format('revoke all on function %s from public, anon, authenticated', setter.signature);
  end loop;
end;
$$;