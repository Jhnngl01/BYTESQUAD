CREATE OR REPLACE FUNCTION public.hope_has_module_permission(
  p_module_key text,
  p_action text DEFAULT 'read'::text
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
DECLARE
  v_role text;
  v_can_read boolean;
  v_can_create boolean;
  v_can_update boolean;
  v_can_delete boolean;
BEGIN
  IF p_module_key IS NULL
     OR p_module_key NOT IN (
       'customers',
       'products',
       'pricing',
       'employees',
       'jobs',
       'departments',
       'jobhistory',
       'sales',
       'salesdetail',
       'payments',
       'reports',
       'report_top_customers',
       'report_product_master',
       'report_top_products',
       'report_active_employees',
       'report_all_employees',
       'report_employee_job_history',
       'report_top_sales',
       'report_payments',
       'report_sources',
       'user_management',
       'module_permissions',
       'audit_logs'
     )
     OR p_action IS NULL
     OR p_action NOT IN ('read', 'create', 'update', 'delete') THEN
    RETURN false;
  END IF;

  v_role := public.hope_current_account_role();
  IF v_role IS NULL THEN
    RETURN false;
  END IF;

  IF v_role = 'superadmin' THEN
    RETURN true;
  END IF;

  IF p_module_key IN ('audit_logs', 'module_permissions') THEN
    RETURN false;
  END IF;

  IF p_module_key = 'user_management' THEN
    RETURN v_role = 'admin' AND p_action IN ('read', 'update');
  END IF;

  IF p_module_key = 'sales' AND p_action = 'read' THEN
    RETURN true;
  END IF;

  SELECT permission.can_read,
         permission.can_create,
         permission.can_update,
         permission.can_delete
  INTO v_can_read, v_can_create, v_can_update, v_can_delete
  FROM public.erp_module_permissions AS permission
  WHERE permission.user_id = auth.uid()
    AND permission.module_key = p_module_key;

  IF p_action = 'read' THEN
    RETURN COALESCE(v_can_read, false);
  END IF;
  IF NOT COALESCE(v_can_read, false) THEN
    RETURN false;
  END IF;

  RETURN CASE p_action
    WHEN 'create' THEN COALESCE(v_can_create, false)
    WHEN 'update' THEN COALESCE(v_can_update, false)
    WHEN 'delete' THEN COALESCE(v_can_delete, false)
    ELSE false
  END;
END;
$function$;
