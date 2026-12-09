


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."dashboard_summary"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'pg_temp'
    AS $$
DECLARE
  v_user_id uuid;
  v_status text;
  v_role text;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to access dashboard data.'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    u.raw_app_meta_data ->> 'status',
    u.raw_app_meta_data ->> 'role'
  INTO v_status, v_role
  FROM auth.users AS u
  WHERE u.id = v_user_id;

  IF v_status IS DISTINCT FROM 'active'
     OR v_role IS NULL
     OR v_role NOT IN ('superadmin', 'admin', 'user') THEN
    RAISE EXCEPTION 'An active ERP account is required to access dashboard data.'
      USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH customer_segments AS (
      SELECT
        CASE c.payterm
          WHEN 'COD' THEN 'Small business'
          WHEN '30D' THEN 'Enterprise'
          WHEN '45D' THEN 'Independent'
        END AS label,
        COUNT(*)::integer AS customer_count,
        CASE c.payterm
          WHEN 'COD' THEN '#74a7ff'
          WHEN '30D' THEN '#5ec5ff'
          WHEN '45D' THEN '#9fc5ff'
        END AS color,
        CASE c.payterm
          WHEN 'COD' THEN 1
          WHEN '30D' THEN 2
          WHEN '45D' THEN 3
        END AS sort_order
      FROM public.customer AS c
      GROUP BY c.payterm
    ),
    sales_revenue AS (
      SELECT
        s.transno,
        s.custno,
        s.salesdate,
        COALESCE(SUM(sd.quantity * price.unitprice), 0)::numeric AS revenue
      FROM public.sales AS s
      LEFT JOIN public.salesdetail AS sd
        ON sd.transno = s.transno
      LEFT JOIN LATERAL (
        SELECT ph.unitprice
        FROM public.pricehist AS ph
        WHERE ph.prodcode = sd.prodcode
          AND ph.effdate <= s.salesdate
        ORDER BY ph.effdate DESC
        LIMIT 1
      ) AS price ON TRUE
      GROUP BY s.transno, s.custno, s.salesdate
    ),
    monthly_revenue AS (
      SELECT
        date_trunc('month', salesdate)::date AS month_start,
        SUM(revenue)::numeric AS revenue
      FROM sales_revenue
      GROUP BY date_trunc('month', salesdate)::date
    ),
    latest_sales_day AS (
      SELECT MAX(salesdate) AS last_day
      FROM public.sales
    ),
    weekly_revenue AS (
      SELECT
        days.day::date AS sales_day,
        COALESCE(SUM(sr.revenue), 0)::numeric AS revenue
      FROM latest_sales_day AS latest
      CROSS JOIN LATERAL generate_series(
        latest.last_day - 6,
        latest.last_day,
        interval '1 day'
      ) AS days(day)
      LEFT JOIN sales_revenue AS sr
        ON sr.salesdate = days.day::date
      GROUP BY days.day
    )
    SELECT jsonb_build_object(
      'metrics', jsonb_build_object(
        'totalRevenue', COALESCE((SELECT SUM(revenue) FROM sales_revenue), 0),
        'activeCustomers', (
          SELECT COUNT(DISTINCT custno)
          FROM public.sales
        ),
        'totalSalesTransactions', (
          SELECT COUNT(*)
          FROM public.sales
        ),
        'teamMembers', (
          SELECT COUNT(*)
          FROM public.employee
          WHERE sepdate IS NULL
        )
      ),
      'customerSegments', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'name', label,
            'customers', customer_count,
            'percent', ROUND(
              customer_count * 100.0
              / NULLIF((SELECT COUNT(*) FROM public.customer), 0)
            )::integer,
            'color', color
          )
          ORDER BY sort_order
        )
        FROM customer_segments
      ), '[]'::jsonb),
      'monthlyRevenue', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'label', to_char(month_start, 'Mon YY'),
            'value', revenue
          )
          ORDER BY month_start
        )
        FROM monthly_revenue
      ), '[]'::jsonb),
      'weeklyRevenue', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'label', to_char(sales_day, 'Dy'),
            'value', revenue
          )
          ORDER BY sales_day
        )
        FROM weekly_revenue
      ), '[]'::jsonb)
    )
  );
END;
$$;


ALTER FUNCTION "public"."dashboard_summary"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."hope_audit_erp_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_old_values jsonb;
  v_new_values jsonb;
  v_record jsonb;
  v_record_key text;
  v_action text;
  v_actor text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_old_values := to_jsonb(OLD);
    v_record := v_old_values;
    v_action := 'DELETE';
  ELSIF TG_OP = 'INSERT' THEN
    v_new_values := to_jsonb(NEW);
    v_record := v_new_values;
    v_action := 'ADD';
  ELSE
    v_old_values := to_jsonb(OLD);
    v_new_values := to_jsonb(NEW);
    IF v_old_values = v_new_values THEN
      RETURN NEW;
    END IF;
    v_record := v_new_values;
    v_action := 'EDIT';
  END IF;

  SELECT string_agg(v_record ->> key_column, '|' ORDER BY ordinal)
  INTO v_record_key
  FROM unnest(TG_ARGV) WITH ORDINALITY AS key_columns(key_column, ordinal);

  v_actor := left(
    coalesce(auth.jwt() ->> 'email', auth.uid()::text, session_user::text),
    50
  );

  INSERT INTO public.audit_log (
    table_name,
    action,
    record_key,
    old_values,
    new_values,
    action_by
  )
  VALUES (
    TG_TABLE_NAME,
    v_action,
    v_record_key,
    v_old_values,
    v_new_values,
    v_actor
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."hope_audit_erp_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."hope_current_account_role"() RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'auth'
    AS $$
  SELECT CASE
    WHEN u.raw_app_meta_data ->> 'status' = 'active'
      AND u.raw_app_meta_data ->> 'role' IN ('superadmin', 'admin', 'user')
    THEN u.raw_app_meta_data ->> 'role'
    ELSE NULL
  END
  FROM auth.users AS u
  WHERE u.id = auth.uid()
$$;


ALTER FUNCTION "public"."hope_current_account_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."hope_has_module_permission"("p_module_key" "text", "p_action" "text" DEFAULT 'read'::"text") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'auth'
    AS $$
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
$$;


ALTER FUNCTION "public"."hope_has_module_permission"("p_module_key" "text", "p_action" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_erp_module_permissions"("p_user_id" "uuid", "p_module_key" "text", "p_can_read" boolean, "p_can_create" boolean, "p_can_update" boolean, "p_can_delete" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_target_role text;
  v_old_permissions jsonb;
  v_new_permissions jsonb;
  v_action text;
BEGIN
  IF public.hope_current_account_role() IS DISTINCT FROM 'superadmin' THEN
    RAISE EXCEPTION 'Super Admin access is required to manage module permissions.'
      USING ERRCODE = '42501';
  END IF;

  SELECT u.raw_app_meta_data ->> 'role'
  INTO v_target_role
  FROM auth.users AS u
  WHERE u.id = p_user_id;

  IF NOT FOUND OR v_target_role IS NULL OR v_target_role NOT IN ('admin', 'user') THEN
    RAISE EXCEPTION 'Permissions can only be assigned to existing Admin or User accounts.'
      USING ERRCODE = '42501';
  END IF;

  IF p_module_key IS NULL OR p_module_key NOT IN (
    'customers', 'products', 'pricing', 'employees', 'jobs', 'departments',
    'jobhistory', 'sales', 'salesdetail', 'payments', 'reports',
    'report_top_customers', 'report_product_master', 'report_top_products',
    'report_active_employees', 'report_all_employees', 'report_employee_job_history',
    'report_top_sales', 'report_payments', 'report_sources'
  ) THEN
    RAISE EXCEPTION 'Unknown ERP permission key.'
      USING ERRCODE = '22023';
  END IF;

  IF p_can_read IS NULL OR p_can_create IS NULL OR p_can_update IS NULL OR p_can_delete IS NULL THEN
    RAISE EXCEPTION 'All permission actions must be explicitly true or false.'
      USING ERRCODE = '22023';
  END IF;
  IF (p_can_create OR p_can_update OR p_can_delete) AND NOT p_can_read THEN
    RAISE EXCEPTION 'Read permission is required before create, update, or delete access.'
      USING ERRCODE = '22023';
  END IF;
  IF (p_module_key = 'reports' OR left(p_module_key, 7) = 'report_')
     AND (p_can_create OR p_can_update OR p_can_delete) THEN
    RAISE EXCEPTION 'Reports permissions are read-only.'
      USING ERRCODE = '22023';
  END IF;

  SELECT to_jsonb(permission)
  INTO v_old_permissions
  FROM public.erp_module_permissions AS permission
  WHERE permission.user_id = p_user_id
    AND permission.module_key = p_module_key;

  IF v_old_permissions IS NOT NULL
     AND v_old_permissions -> 'can_read' = to_jsonb(p_can_read)
     AND v_old_permissions -> 'can_create' = to_jsonb(p_can_create)
     AND v_old_permissions -> 'can_update' = to_jsonb(p_can_update)
     AND v_old_permissions -> 'can_delete' = to_jsonb(p_can_delete) THEN
    RETURN;
  END IF;

  IF NOT (p_can_read OR p_can_create OR p_can_update OR p_can_delete) THEN
    DELETE FROM public.erp_module_permissions
    WHERE user_id = p_user_id AND module_key = p_module_key;
    IF v_old_permissions IS NULL THEN
      RETURN;
    END IF;
    v_action := 'DELETE';
  ELSE
    INSERT INTO public.erp_module_permissions (
      user_id, module_key, can_read, can_create, can_update, can_delete, assigned_by, assigned_at
    )
    VALUES (p_user_id, p_module_key, p_can_read, p_can_create, p_can_update, p_can_delete, auth.uid(), now())
    ON CONFLICT (user_id, module_key) DO UPDATE
    SET can_read = EXCLUDED.can_read,
        can_create = EXCLUDED.can_create,
        can_update = EXCLUDED.can_update,
        can_delete = EXCLUDED.can_delete,
        assigned_by = EXCLUDED.assigned_by,
        assigned_at = EXCLUDED.assigned_at;

    SELECT to_jsonb(permission)
    INTO v_new_permissions
    FROM public.erp_module_permissions AS permission
    WHERE permission.user_id = p_user_id
      AND permission.module_key = p_module_key;
    v_action := CASE WHEN v_old_permissions IS NULL THEN 'ADD' ELSE 'EDIT' END;
  END IF;

  INSERT INTO public.audit_log (
    table_name, action, record_key, old_values, new_values, action_by
  )
  VALUES (
    'erp_module_permissions',
    v_action,
    p_user_id::text || '|' || p_module_key,
    v_old_permissions,
    v_new_permissions,
    left(coalesce(auth.jwt() ->> 'email', auth.uid()::text), 50)
  );
END;
$$;


ALTER FUNCTION "public"."set_erp_module_permissions"("p_user_id" "uuid", "p_module_key" "text", "p_can_read" boolean, "p_can_create" boolean, "p_can_update" boolean, "p_can_delete" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_erp_module_permissions_batch"("p_user_id" "uuid", "p_permissions" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog', 'public', 'auth'
    AS $$
DECLARE
  v_target_role text;
  v_supported_keys text[] := ARRAY[
    'customers', 'products', 'pricing', 'employees', 'jobs', 'departments',
    'jobhistory', 'sales', 'salesdetail', 'payments', 'reports',
    'report_top_customers', 'report_product_master', 'report_top_products',
    'report_active_employees', 'report_all_employees', 'report_employee_job_history',
    'report_top_sales', 'report_payments', 'report_sources'
  ];
  v_entry jsonb;
  v_module_key text;
  v_old_permissions jsonb;
  v_new_permissions jsonb;
  v_action text;
  v_can_read boolean;
  v_can_create boolean;
  v_can_update boolean;
  v_can_delete boolean;
BEGIN
  IF public.hope_current_account_role() IS DISTINCT FROM 'superadmin' THEN
    RAISE EXCEPTION 'Super Admin access is required to manage module permissions.'
      USING ERRCODE = '42501';
  END IF;

  SELECT u.raw_app_meta_data ->> 'role'
  INTO v_target_role
  FROM auth.users AS u
  WHERE u.id = p_user_id;

  IF NOT FOUND OR v_target_role IS NULL OR v_target_role NOT IN ('admin', 'user') THEN
    RAISE EXCEPTION 'Permissions can only be assigned to existing Admin or User accounts.'
      USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_permissions) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_permissions) <> cardinality(v_supported_keys)
     OR (
       SELECT count(DISTINCT entry.value ->> 'module_key')
       FROM jsonb_array_elements(p_permissions) AS entry(value)
     ) <> cardinality(v_supported_keys) THEN
    RAISE EXCEPTION 'A complete, duplicate-free permission set is required.'
      USING ERRCODE = '22023';
  END IF;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_permissions)
  LOOP
    v_module_key := v_entry ->> 'module_key';
    IF v_module_key IS NULL OR NOT v_module_key = ANY(v_supported_keys) THEN
      RAISE EXCEPTION 'Unknown ERP permission key.'
        USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_entry -> 'can_read') IS DISTINCT FROM 'boolean'
       OR jsonb_typeof(v_entry -> 'can_create') IS DISTINCT FROM 'boolean'
       OR jsonb_typeof(v_entry -> 'can_update') IS DISTINCT FROM 'boolean'
       OR jsonb_typeof(v_entry -> 'can_delete') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'All permission actions must be explicitly true or false.'
        USING ERRCODE = '22023';
    END IF;
    IF (
      (v_entry ->> 'can_create')::boolean
      OR (v_entry ->> 'can_update')::boolean
      OR (v_entry ->> 'can_delete')::boolean
    ) AND NOT (v_entry ->> 'can_read')::boolean THEN
      RAISE EXCEPTION 'Read permission is required before create, update, or delete access.'
        USING ERRCODE = '22023';
    END IF;
    IF (v_module_key = 'reports' OR left(v_module_key, 7) = 'report_')
       AND (
         (v_entry ->> 'can_create')::boolean
         OR (v_entry ->> 'can_update')::boolean
         OR (v_entry ->> 'can_delete')::boolean
       ) THEN
      RAISE EXCEPTION 'Reports permissions are read-only.'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;

  FOR v_entry IN SELECT value FROM jsonb_array_elements(p_permissions)
  LOOP
    v_module_key := v_entry ->> 'module_key';
    v_can_read := (v_entry ->> 'can_read')::boolean;
    v_can_create := (v_entry ->> 'can_create')::boolean;
    v_can_update := (v_entry ->> 'can_update')::boolean;
    v_can_delete := (v_entry ->> 'can_delete')::boolean;

    SELECT to_jsonb(permission)
    INTO v_old_permissions
    FROM public.erp_module_permissions AS permission
    WHERE permission.user_id = p_user_id
      AND permission.module_key = v_module_key;

    IF v_old_permissions IS NOT NULL
       AND v_old_permissions -> 'can_read' = to_jsonb(v_can_read)
       AND v_old_permissions -> 'can_create' = to_jsonb(v_can_create)
       AND v_old_permissions -> 'can_update' = to_jsonb(v_can_update)
       AND v_old_permissions -> 'can_delete' = to_jsonb(v_can_delete) THEN
      CONTINUE;
    END IF;

    v_new_permissions := NULL;
    IF NOT (v_can_read OR v_can_create OR v_can_update OR v_can_delete) THEN
      DELETE FROM public.erp_module_permissions
      WHERE user_id = p_user_id AND module_key = v_module_key;
      IF v_old_permissions IS NULL THEN
        CONTINUE;
      END IF;
      v_action := 'DELETE';
    ELSE
      INSERT INTO public.erp_module_permissions (
        user_id, module_key, can_read, can_create, can_update, can_delete, assigned_by, assigned_at
      )
      VALUES (
        p_user_id, v_module_key, v_can_read, v_can_create, v_can_update, v_can_delete, auth.uid(), now()
      )
      ON CONFLICT (user_id, module_key) DO UPDATE
      SET can_read = EXCLUDED.can_read,
          can_create = EXCLUDED.can_create,
          can_update = EXCLUDED.can_update,
          can_delete = EXCLUDED.can_delete,
          assigned_by = EXCLUDED.assigned_by,
          assigned_at = EXCLUDED.assigned_at;

      SELECT to_jsonb(permission)
      INTO v_new_permissions
      FROM public.erp_module_permissions AS permission
      WHERE permission.user_id = p_user_id
        AND permission.module_key = v_module_key;
      v_action := CASE WHEN v_old_permissions IS NULL THEN 'ADD' ELSE 'EDIT' END;
    END IF;

    INSERT INTO public.audit_log (
      table_name, action, record_key, old_values, new_values, action_by
    )
    VALUES (
      'erp_module_permissions',
      v_action,
      p_user_id::text || '|' || v_module_key,
      v_old_permissions,
      v_new_permissions,
      left(coalesce(auth.jwt() ->> 'email', auth.uid()::text), 50)
    );
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."set_erp_module_permissions_batch"("p_user_id" "uuid", "p_permissions" "jsonb") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."audit_log" (
    "audit_id" bigint NOT NULL,
    "table_name" character varying(30) NOT NULL,
    "action" character varying(7) NOT NULL,
    "record_key" character varying(60),
    "old_values" "jsonb",
    "new_values" "jsonb",
    "action_by" character varying(50) NOT NULL,
    "action_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "audit_log_action_check" CHECK ((("action")::"text" = ANY ((ARRAY['ADD'::character varying, 'EDIT'::character varying, 'DELETE'::character varying, 'RESTORE'::character varying])::"text"[])))
);


ALTER TABLE "public"."audit_log" OWNER TO "postgres";


ALTER TABLE "public"."audit_log" ALTER COLUMN "audit_id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."audit_log_audit_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."customer" (
    "custno" character varying(5) NOT NULL,
    "custname" character varying(20),
    "address" character varying(50),
    "payterm" character varying(3),
    "is_deleted" boolean DEFAULT false NOT NULL,
    CONSTRAINT "pay_ck" CHECK ((("payterm")::"text" = ANY ((ARRAY['COD'::character varying, '30D'::character varying, '45D'::character varying])::"text"[])))
);


ALTER TABLE "public"."customer" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."department" (
    "deptcode" character varying(3) NOT NULL,
    "deptname" character varying(20),
    "is_deleted" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."department" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."employee" (
    "empno" character varying(5) NOT NULL,
    "lastname" character varying(15),
    "firstname" character varying(15),
    "gender" character(1),
    "birthdate" "date",
    "hiredate" "date",
    "sepdate" "date",
    "is_deleted" boolean DEFAULT false NOT NULL,
    CONSTRAINT "gender_ck" CHECK (("gender" = ANY (ARRAY['M'::"bpchar", 'F'::"bpchar"])))
);


ALTER TABLE "public"."employee" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."erp_module_permissions" (
    "permission_id" bigint NOT NULL,
    "user_id" "uuid" NOT NULL,
    "module_key" "text" NOT NULL,
    "can_read" boolean DEFAULT false NOT NULL,
    "can_create" boolean DEFAULT false NOT NULL,
    "can_update" boolean DEFAULT false NOT NULL,
    "can_delete" boolean DEFAULT false NOT NULL,
    "assigned_by" "uuid",
    "assigned_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "erp_module_permissions_module_key_check" CHECK (("module_key" = ANY (ARRAY['customers'::"text", 'products'::"text", 'pricing'::"text", 'employees'::"text", 'jobs'::"text", 'departments'::"text", 'jobhistory'::"text", 'sales'::"text", 'salesdetail'::"text", 'payments'::"text", 'reports'::"text", 'report_top_customers'::"text", 'report_product_master'::"text", 'report_top_products'::"text", 'report_active_employees'::"text", 'report_all_employees'::"text", 'report_employee_job_history'::"text", 'report_top_sales'::"text", 'report_payments'::"text", 'report_sources'::"text"])))
);


ALTER TABLE "public"."erp_module_permissions" OWNER TO "postgres";


ALTER TABLE "public"."erp_module_permissions" ALTER COLUMN "permission_id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."erp_module_permissions_permission_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."job" (
    "jobcode" character varying(4) NOT NULL,
    "jobdesc" character varying(20),
    "is_deleted" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."job" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."jobhistory" (
    "empno" character varying(5) NOT NULL,
    "jobcode" character varying(4) NOT NULL,
    "effdate" "date" NOT NULL,
    "salary" numeric(10,2),
    "deptcode" character varying(4),
    "is_deleted" boolean DEFAULT false NOT NULL,
    CONSTRAINT "salary_ck" CHECK (("salary" >= 0.0))
);


ALTER TABLE "public"."jobhistory" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment" (
    "orno" character varying(8) NOT NULL,
    "paydate" "date",
    "amount" numeric(10,2),
    "transno" character varying(8),
    "is_deleted" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."payment" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."pricehist" (
    "effdate" "date" NOT NULL,
    "prodcode" character varying(6) NOT NULL,
    "unitprice" numeric(10,2),
    "is_deleted" boolean DEFAULT false NOT NULL,
    CONSTRAINT "unitp_ck" CHECK (("unitprice" > (0)::numeric))
);


ALTER TABLE "public"."pricehist" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product" (
    "prodcode" character varying(6) NOT NULL,
    "description" character varying(30),
    "unit" character varying(3),
    "is_deleted" boolean DEFAULT false NOT NULL,
    CONSTRAINT "unit_ck" CHECK ((("unit")::"text" = ANY ((ARRAY['pc'::character varying, 'ea'::character varying, 'mtr'::character varying, 'pkg'::character varying, 'ltr'::character varying])::"text"[])))
);


ALTER TABLE "public"."product" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."sales" (
    "transno" character varying(8) NOT NULL,
    "salesdate" "date",
    "custno" character varying(5),
    "empno" character varying(5),
    "is_deleted" boolean DEFAULT false NOT NULL
);


ALTER TABLE "public"."sales" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."salesdetail" (
    "transno" character varying(8) NOT NULL,
    "prodcode" character varying(6) NOT NULL,
    "quantity" numeric(10,2),
    "is_deleted" boolean DEFAULT false NOT NULL,
    CONSTRAINT "quantity_ck" CHECK (("quantity" >= 0.0))
);


ALTER TABLE "public"."salesdetail" OWNER TO "postgres";


ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_pkey" PRIMARY KEY ("audit_id");



ALTER TABLE ONLY "public"."customer"
    ADD CONSTRAINT "customer_pkey" PRIMARY KEY ("custno");



ALTER TABLE ONLY "public"."department"
    ADD CONSTRAINT "department_pkey" PRIMARY KEY ("deptcode");



ALTER TABLE ONLY "public"."employee"
    ADD CONSTRAINT "employee_pkey" PRIMARY KEY ("empno");



ALTER TABLE ONLY "public"."erp_module_permissions"
    ADD CONSTRAINT "erp_module_permissions_pkey" PRIMARY KEY ("permission_id");



ALTER TABLE ONLY "public"."erp_module_permissions"
    ADD CONSTRAINT "erp_module_permissions_user_id_module_key_key" UNIQUE ("user_id", "module_key");



ALTER TABLE ONLY "public"."job"
    ADD CONSTRAINT "job_pkey" PRIMARY KEY ("jobcode");



ALTER TABLE ONLY "public"."jobhistory"
    ADD CONSTRAINT "jobhistory_pkey" PRIMARY KEY ("empno", "jobcode", "effdate");



ALTER TABLE ONLY "public"."payment"
    ADD CONSTRAINT "payment_pkey" PRIMARY KEY ("orno");



ALTER TABLE ONLY "public"."pricehist"
    ADD CONSTRAINT "pricehist_pkey" PRIMARY KEY ("effdate", "prodcode");



ALTER TABLE ONLY "public"."product"
    ADD CONSTRAINT "product_pkey" PRIMARY KEY ("prodcode");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_pkey" PRIMARY KEY ("transno");



ALTER TABLE ONLY "public"."salesdetail"
    ADD CONSTRAINT "salesdetail_pkey" PRIMARY KEY ("transno", "prodcode");



CREATE OR REPLACE TRIGGER "hope_audit_customer" AFTER INSERT OR DELETE OR UPDATE ON "public"."customer" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('custno');



CREATE OR REPLACE TRIGGER "hope_audit_department" AFTER INSERT OR DELETE OR UPDATE ON "public"."department" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('deptcode');



CREATE OR REPLACE TRIGGER "hope_audit_employee" AFTER INSERT OR DELETE OR UPDATE ON "public"."employee" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('empno');



CREATE OR REPLACE TRIGGER "hope_audit_job" AFTER INSERT OR DELETE OR UPDATE ON "public"."job" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('jobcode');



CREATE OR REPLACE TRIGGER "hope_audit_jobhistory" AFTER INSERT OR DELETE OR UPDATE ON "public"."jobhistory" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('empno', 'jobcode', 'effdate');



CREATE OR REPLACE TRIGGER "hope_audit_payment" AFTER INSERT OR DELETE OR UPDATE ON "public"."payment" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('orno');



CREATE OR REPLACE TRIGGER "hope_audit_pricehist" AFTER INSERT OR DELETE OR UPDATE ON "public"."pricehist" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('effdate', 'prodcode');



CREATE OR REPLACE TRIGGER "hope_audit_product" AFTER INSERT OR DELETE OR UPDATE ON "public"."product" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('prodcode');



CREATE OR REPLACE TRIGGER "hope_audit_sales" AFTER INSERT OR DELETE OR UPDATE ON "public"."sales" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('transno');



CREATE OR REPLACE TRIGGER "hope_audit_salesdetail" AFTER INSERT OR DELETE OR UPDATE ON "public"."salesdetail" FOR EACH ROW EXECUTE FUNCTION "public"."hope_audit_erp_change"('transno', 'prodcode');



ALTER TABLE ONLY "public"."erp_module_permissions"
    ADD CONSTRAINT "erp_module_permissions_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."erp_module_permissions"
    ADD CONSTRAINT "erp_module_permissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."jobhistory"
    ADD CONSTRAINT "jobhistory_deptcode_fkey" FOREIGN KEY ("deptcode") REFERENCES "public"."department"("deptcode");



ALTER TABLE ONLY "public"."jobhistory"
    ADD CONSTRAINT "jobhistory_empno_fkey" FOREIGN KEY ("empno") REFERENCES "public"."employee"("empno");



ALTER TABLE ONLY "public"."jobhistory"
    ADD CONSTRAINT "jobhistory_jobcode_fkey" FOREIGN KEY ("jobcode") REFERENCES "public"."job"("jobcode");



ALTER TABLE ONLY "public"."payment"
    ADD CONSTRAINT "payment_transno_fkey" FOREIGN KEY ("transno") REFERENCES "public"."sales"("transno");



ALTER TABLE ONLY "public"."pricehist"
    ADD CONSTRAINT "pricehist_prodcode_fkey" FOREIGN KEY ("prodcode") REFERENCES "public"."product"("prodcode");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_custno_fkey" FOREIGN KEY ("custno") REFERENCES "public"."customer"("custno");



ALTER TABLE ONLY "public"."sales"
    ADD CONSTRAINT "sales_empno_fkey" FOREIGN KEY ("empno") REFERENCES "public"."employee"("empno");



ALTER TABLE ONLY "public"."salesdetail"
    ADD CONSTRAINT "salesdetail_prodcode_fkey" FOREIGN KEY ("prodcode") REFERENCES "public"."product"("prodcode");



ALTER TABLE ONLY "public"."salesdetail"
    ADD CONSTRAINT "salesdetail_transno_fkey" FOREIGN KEY ("transno") REFERENCES "public"."sales"("transno");



ALTER TABLE "public"."audit_log" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_log_superadmin_read" ON "public"."audit_log" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('audit_logs'::"text", 'read'::"text"));



CREATE POLICY "audit_log_superadmin_read_guard" ON "public"."audit_log" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('audit_logs'::"text", 'read'::"text"));



ALTER TABLE "public"."customer" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "customer_module_delete" ON "public"."customer" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('customers'::"text", 'delete'::"text"));



CREATE POLICY "customer_module_delete_guard" ON "public"."customer" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('customers'::"text", 'delete'::"text"));



CREATE POLICY "customer_module_insert" ON "public"."customer" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('customers'::"text", 'create'::"text"));



CREATE POLICY "customer_module_insert_guard" ON "public"."customer" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('customers'::"text", 'create'::"text"));



CREATE POLICY "customer_module_select" ON "public"."customer" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('customers'::"text", 'read'::"text"));



CREATE POLICY "customer_module_select_guard" ON "public"."customer" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('customers'::"text", 'read'::"text"));



CREATE POLICY "customer_module_update" ON "public"."customer" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('customers'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('customers'::"text", 'update'::"text"));



CREATE POLICY "customer_module_update_guard" ON "public"."customer" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('customers'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('customers'::"text", 'update'::"text"));



ALTER TABLE "public"."department" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "department_module_delete" ON "public"."department" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('departments'::"text", 'delete'::"text"));



CREATE POLICY "department_module_delete_guard" ON "public"."department" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('departments'::"text", 'delete'::"text"));



CREATE POLICY "department_module_insert" ON "public"."department" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('departments'::"text", 'create'::"text"));



CREATE POLICY "department_module_insert_guard" ON "public"."department" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('departments'::"text", 'create'::"text"));



CREATE POLICY "department_module_select" ON "public"."department" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('departments'::"text", 'read'::"text"));



CREATE POLICY "department_module_select_guard" ON "public"."department" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('departments'::"text", 'read'::"text"));



CREATE POLICY "department_module_update" ON "public"."department" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('departments'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('departments'::"text", 'update'::"text"));



CREATE POLICY "department_module_update_guard" ON "public"."department" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('departments'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('departments'::"text", 'update'::"text"));



ALTER TABLE "public"."employee" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "employee_module_delete" ON "public"."employee" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('employees'::"text", 'delete'::"text"));



CREATE POLICY "employee_module_delete_guard" ON "public"."employee" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('employees'::"text", 'delete'::"text"));



CREATE POLICY "employee_module_insert" ON "public"."employee" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('employees'::"text", 'create'::"text"));



CREATE POLICY "employee_module_insert_guard" ON "public"."employee" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('employees'::"text", 'create'::"text"));



CREATE POLICY "employee_module_select" ON "public"."employee" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('employees'::"text", 'read'::"text"));



CREATE POLICY "employee_module_select_guard" ON "public"."employee" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('employees'::"text", 'read'::"text"));



CREATE POLICY "employee_module_update" ON "public"."employee" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('employees'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('employees'::"text", 'update'::"text"));



CREATE POLICY "employee_module_update_guard" ON "public"."employee" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('employees'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('employees'::"text", 'update'::"text"));



ALTER TABLE "public"."erp_module_permissions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "erp_module_permissions_read_guard" ON "public"."erp_module_permissions" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR ("public"."hope_current_account_role"() = 'superadmin'::"text")));



CREATE POLICY "erp_module_permissions_read_own_or_superadmin" ON "public"."erp_module_permissions" FOR SELECT TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR ("public"."hope_current_account_role"() = 'superadmin'::"text")));



ALTER TABLE "public"."job" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "job_module_delete" ON "public"."job" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('jobs'::"text", 'delete'::"text"));



CREATE POLICY "job_module_delete_guard" ON "public"."job" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('jobs'::"text", 'delete'::"text"));



CREATE POLICY "job_module_insert" ON "public"."job" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('jobs'::"text", 'create'::"text"));



CREATE POLICY "job_module_insert_guard" ON "public"."job" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('jobs'::"text", 'create'::"text"));



CREATE POLICY "job_module_select" ON "public"."job" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('jobs'::"text", 'read'::"text"));



CREATE POLICY "job_module_select_guard" ON "public"."job" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('jobs'::"text", 'read'::"text"));



CREATE POLICY "job_module_update" ON "public"."job" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('jobs'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('jobs'::"text", 'update'::"text"));



CREATE POLICY "job_module_update_guard" ON "public"."job" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('jobs'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('jobs'::"text", 'update'::"text"));



ALTER TABLE "public"."jobhistory" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "jobhistory_module_delete" ON "public"."jobhistory" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('jobhistory'::"text", 'delete'::"text"));



CREATE POLICY "jobhistory_module_delete_guard" ON "public"."jobhistory" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('jobhistory'::"text", 'delete'::"text"));



CREATE POLICY "jobhistory_module_insert" ON "public"."jobhistory" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('jobhistory'::"text", 'create'::"text"));



CREATE POLICY "jobhistory_module_insert_guard" ON "public"."jobhistory" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('jobhistory'::"text", 'create'::"text"));



CREATE POLICY "jobhistory_module_select" ON "public"."jobhistory" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('jobhistory'::"text", 'read'::"text"));



CREATE POLICY "jobhistory_module_select_guard" ON "public"."jobhistory" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('jobhistory'::"text", 'read'::"text"));



CREATE POLICY "jobhistory_module_update" ON "public"."jobhistory" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('jobhistory'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('jobhistory'::"text", 'update'::"text"));



CREATE POLICY "jobhistory_module_update_guard" ON "public"."jobhistory" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('jobhistory'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('jobhistory'::"text", 'update'::"text"));



ALTER TABLE "public"."payment" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "payment_module_delete" ON "public"."payment" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('payments'::"text", 'delete'::"text"));



CREATE POLICY "payment_module_delete_guard" ON "public"."payment" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('payments'::"text", 'delete'::"text"));



CREATE POLICY "payment_module_insert" ON "public"."payment" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('payments'::"text", 'create'::"text"));



CREATE POLICY "payment_module_insert_guard" ON "public"."payment" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('payments'::"text", 'create'::"text"));



CREATE POLICY "payment_module_select" ON "public"."payment" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('payments'::"text", 'read'::"text"));



CREATE POLICY "payment_module_select_guard" ON "public"."payment" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('payments'::"text", 'read'::"text"));



CREATE POLICY "payment_module_update" ON "public"."payment" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('payments'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('payments'::"text", 'update'::"text"));



CREATE POLICY "payment_module_update_guard" ON "public"."payment" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('payments'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('payments'::"text", 'update'::"text"));



ALTER TABLE "public"."pricehist" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "pricehist_module_delete" ON "public"."pricehist" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('pricing'::"text", 'delete'::"text"));



CREATE POLICY "pricehist_module_delete_guard" ON "public"."pricehist" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('pricing'::"text", 'delete'::"text"));



CREATE POLICY "pricehist_module_insert" ON "public"."pricehist" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('pricing'::"text", 'create'::"text"));



CREATE POLICY "pricehist_module_insert_guard" ON "public"."pricehist" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('pricing'::"text", 'create'::"text"));



CREATE POLICY "pricehist_module_select" ON "public"."pricehist" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('pricing'::"text", 'read'::"text"));



CREATE POLICY "pricehist_module_select_guard" ON "public"."pricehist" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('pricing'::"text", 'read'::"text"));



CREATE POLICY "pricehist_module_update" ON "public"."pricehist" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('pricing'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('pricing'::"text", 'update'::"text"));



CREATE POLICY "pricehist_module_update_guard" ON "public"."pricehist" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('pricing'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('pricing'::"text", 'update'::"text"));



ALTER TABLE "public"."product" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_module_delete" ON "public"."product" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('products'::"text", 'delete'::"text"));



CREATE POLICY "product_module_delete_guard" ON "public"."product" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('products'::"text", 'delete'::"text"));



CREATE POLICY "product_module_insert" ON "public"."product" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('products'::"text", 'create'::"text"));



CREATE POLICY "product_module_insert_guard" ON "public"."product" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('products'::"text", 'create'::"text"));



CREATE POLICY "product_module_select" ON "public"."product" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('products'::"text", 'read'::"text"));



CREATE POLICY "product_module_select_guard" ON "public"."product" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('products'::"text", 'read'::"text"));



CREATE POLICY "product_module_update" ON "public"."product" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('products'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('products'::"text", 'update'::"text"));



CREATE POLICY "product_module_update_guard" ON "public"."product" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('products'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('products'::"text", 'update'::"text"));



ALTER TABLE "public"."sales" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "sales_module_delete" ON "public"."sales" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('sales'::"text", 'delete'::"text"));



CREATE POLICY "sales_module_delete_guard" ON "public"."sales" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('sales'::"text", 'delete'::"text"));



CREATE POLICY "sales_module_insert" ON "public"."sales" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('sales'::"text", 'create'::"text"));



CREATE POLICY "sales_module_insert_guard" ON "public"."sales" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('sales'::"text", 'create'::"text"));



CREATE POLICY "sales_module_select" ON "public"."sales" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('sales'::"text", 'read'::"text"));



CREATE POLICY "sales_module_select_guard" ON "public"."sales" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('sales'::"text", 'read'::"text"));



CREATE POLICY "sales_module_update" ON "public"."sales" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('sales'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('sales'::"text", 'update'::"text"));



CREATE POLICY "sales_module_update_guard" ON "public"."sales" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('sales'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('sales'::"text", 'update'::"text"));



ALTER TABLE "public"."salesdetail" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "salesdetail_module_delete" ON "public"."salesdetail" FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('salesdetail'::"text", 'delete'::"text"));



CREATE POLICY "salesdetail_module_delete_guard" ON "public"."salesdetail" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ("public"."hope_has_module_permission"('salesdetail'::"text", 'delete'::"text"));



CREATE POLICY "salesdetail_module_insert" ON "public"."salesdetail" FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('salesdetail'::"text", 'create'::"text"));



CREATE POLICY "salesdetail_module_insert_guard" ON "public"."salesdetail" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ("public"."hope_has_module_permission"('salesdetail'::"text", 'create'::"text"));



CREATE POLICY "salesdetail_module_select" ON "public"."salesdetail" FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('salesdetail'::"text", 'read'::"text"));



CREATE POLICY "salesdetail_module_select_guard" ON "public"."salesdetail" AS RESTRICTIVE FOR SELECT TO "authenticated" USING ("public"."hope_has_module_permission"('salesdetail'::"text", 'read'::"text"));



CREATE POLICY "salesdetail_module_update" ON "public"."salesdetail" FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('salesdetail'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('salesdetail'::"text", 'update'::"text"));



CREATE POLICY "salesdetail_module_update_guard" ON "public"."salesdetail" AS RESTRICTIVE FOR UPDATE TO "authenticated" USING ("public"."hope_has_module_permission"('salesdetail'::"text", 'update'::"text")) WITH CHECK ("public"."hope_has_module_permission"('salesdetail'::"text", 'update'::"text"));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































REVOKE ALL ON FUNCTION "public"."dashboard_summary"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."dashboard_summary"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."hope_audit_erp_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."hope_audit_erp_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."hope_current_account_role"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."hope_current_account_role"() TO "service_role";
GRANT ALL ON FUNCTION "public"."hope_current_account_role"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."hope_has_module_permission"("p_module_key" "text", "p_action" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."hope_has_module_permission"("p_module_key" "text", "p_action" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."hope_has_module_permission"("p_module_key" "text", "p_action" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."set_erp_module_permissions"("p_user_id" "uuid", "p_module_key" "text", "p_can_read" boolean, "p_can_create" boolean, "p_can_update" boolean, "p_can_delete" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_erp_module_permissions"("p_user_id" "uuid", "p_module_key" "text", "p_can_read" boolean, "p_can_create" boolean, "p_can_update" boolean, "p_can_delete" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."set_erp_module_permissions"("p_user_id" "uuid", "p_module_key" "text", "p_can_read" boolean, "p_can_create" boolean, "p_can_update" boolean, "p_can_delete" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."set_erp_module_permissions_batch"("p_user_id" "uuid", "p_permissions" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_erp_module_permissions_batch"("p_user_id" "uuid", "p_permissions" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."set_erp_module_permissions_batch"("p_user_id" "uuid", "p_permissions" "jsonb") TO "authenticated";


















GRANT ALL ON TABLE "public"."audit_log" TO "service_role";
GRANT SELECT ON TABLE "public"."audit_log" TO "authenticated";



GRANT ALL ON SEQUENCE "public"."audit_log_audit_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."audit_log_audit_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."audit_log_audit_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."customer" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."customer" TO "authenticated";



GRANT ALL ON TABLE "public"."department" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."department" TO "authenticated";



GRANT ALL ON TABLE "public"."employee" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."employee" TO "authenticated";



GRANT ALL ON TABLE "public"."erp_module_permissions" TO "service_role";
GRANT SELECT ON TABLE "public"."erp_module_permissions" TO "authenticated";



GRANT ALL ON SEQUENCE "public"."erp_module_permissions_permission_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."erp_module_permissions_permission_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."erp_module_permissions_permission_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."job" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."job" TO "authenticated";



GRANT ALL ON TABLE "public"."jobhistory" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."jobhistory" TO "authenticated";



GRANT ALL ON TABLE "public"."payment" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."payment" TO "authenticated";



GRANT ALL ON TABLE "public"."pricehist" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."pricehist" TO "authenticated";



GRANT ALL ON TABLE "public"."product" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."product" TO "authenticated";



GRANT ALL ON TABLE "public"."sales" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."sales" TO "authenticated";



GRANT ALL ON TABLE "public"."salesdetail" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."salesdetail" TO "authenticated";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































