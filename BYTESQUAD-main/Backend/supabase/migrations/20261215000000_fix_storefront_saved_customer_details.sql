BEGIN;

DO $migration$
BEGIN
  IF pg_catalog.to_regclass('public.storefront_guest_customer_identity') IS NULL
     OR pg_catalog.to_regprocedure('public.storefront_customer_profile()') IS NULL
     OR pg_catalog.to_regprocedure(
       'public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)'
     ) IS NULL THEN
    RAISE EXCEPTION 'Apply the base storefront and guest order migrations before this migration.';
  END IF;
  IF pg_catalog.has_schema_privilege('hope_storefront_executor', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'hope_storefront_executor has an unexpected lingering CREATE privilege on schema public.';
  END IF;
END;
$migration$;

SET ROLE pg_database_owner;
GRANT CREATE ON SCHEMA public TO hope_storefront_executor;
RESET ROLE;

SET ROLE hope_storefront_executor;

CREATE OR REPLACE FUNCTION public.storefront_customer_profile()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = on
AS $function$
DECLARE
  verified_email text;
  profile jsonb;
BEGIN
  verified_email := public.storefront_current_verified_email();
  IF verified_email IS NULL THEN
    RAISE EXCEPTION 'Verify your email before accessing customer details.'
      USING ERRCODE = '42501';
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'customerNo', customer.custno,
    'name', customer.custname,
    'address', customer.address,
    'paymentTerm', customer.payterm,
    'email', verified_email
  )
  INTO profile
  FROM (
    SELECT identity.custno, 0 AS priority
    FROM public.storefront_customer_identity AS identity
    WHERE identity.auth_user_id = public.storefront_current_user_id()
    UNION ALL
    SELECT identity.custno, 1 AS priority
    FROM public.storefront_guest_customer_identity AS identity
    WHERE identity.auth_user_id = public.storefront_current_user_id()
  ) AS identity
  JOIN public.customer AS customer ON customer.custno = identity.custno
  ORDER BY identity.priority
  LIMIT 1;

  RETURN profile;
END;
$function$;

REVOKE ALL ON FUNCTION public.storefront_customer_profile()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_customer_profile()
  TO authenticated;

DO $migration$
DECLARE
  function_signature regprocedure :=
    'public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)'::regprocedure;
  function_definition text;
  old_expression constant text := $old$
  FROM (
    SELECT identity.custno
    FROM public.storefront_guest_customer_identity AS identity
    WHERE identity.auth_user_id = user_id
    UNION
    SELECT identity.custno
    FROM public.storefront_customer_identity AS identity
    WHERE identity.auth_user_id = user_id
  ) AS identity
  JOIN public.customer AS customer ON customer.custno = identity.custno
  LIMIT 1;
$old$;
  replacement_expression constant text := $replacement$
  FROM (
    SELECT identity.custno, 0 AS priority
    FROM public.storefront_customer_identity AS identity
    WHERE identity.auth_user_id = user_id
    UNION ALL
    SELECT identity.custno, 1 AS priority
    FROM public.storefront_guest_customer_identity AS identity
    WHERE identity.auth_user_id = user_id
  ) AS identity
  JOIN public.customer AS customer ON customer.custno = identity.custno
  ORDER BY identity.priority
  LIMIT 1;
$replacement$;
BEGIN
  function_definition := pg_catalog.pg_get_functiondef(function_signature);
  IF pg_catalog.strpos(function_definition, old_expression) = 0 THEN
    RAISE EXCEPTION 'Expected saved-customer lookup was not found in %.', function_signature;
  END IF;

  EXECUTE pg_catalog.replace(function_definition, old_expression, replacement_expression);
END;
$migration$;

RESET ROLE;

SET ROLE pg_database_owner;
REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;
RESET ROLE;

COMMIT;
