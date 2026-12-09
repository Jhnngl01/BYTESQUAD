BEGIN;

CREATE OR REPLACE FUNCTION public.link_storefront_customer_account(
  p_user_id uuid,
  p_customer_no text,
  p_action_by text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  target_email text;
  existing_customer_no character varying(5);
  existing_email character varying(254);
  normalized_actor text;
BEGIN
  IF p_user_id IS NULL
     OR p_customer_no IS NULL
     OR p_customer_no !~ '^[A-Z0-9]{1,5}$'
     OR p_action_by IS NULL
     OR pg_catalog.btrim(p_action_by) = '' THEN
    RAISE EXCEPTION 'A valid account, customer number, and administrator are required.'
      USING ERRCODE = '22023';
  END IF;

  normalized_actor := pg_catalog.left(pg_catalog.btrim(p_action_by), 50);
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );

  SELECT pg_catalog.lower(pg_catalog.btrim(users.email))
  INTO target_email
  FROM auth.users AS users
  WHERE users.id = p_user_id
    AND users.raw_app_meta_data ->> 'role' = 'user'
    AND users.raw_app_meta_data ->> 'status' = 'active'
    AND users.email_confirmed_at IS NOT NULL
    AND users.email IS NOT NULL
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only active, verified User accounts can be linked.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM 1
  FROM public.customer AS customer
  WHERE customer.custno = p_customer_no
    AND NOT customer.is_deleted
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'The ERP customer number is invalid, inactive, or unavailable.'
      USING ERRCODE = '22023';
  END IF;

  SELECT identity.custno, identity.email
  INTO existing_customer_no, existing_email
  FROM public.storefront_customer_identity AS identity
  WHERE identity.auth_user_id = p_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF existing_customer_no <> p_customer_no THEN
      RAISE EXCEPTION 'This account is already linked to another ERP customer.'
        USING ERRCODE = '23505';
    END IF;

    IF existing_email <> target_email THEN
      IF EXISTS (
        SELECT 1
        FROM public.storefront_customer_identity AS identity
        WHERE identity.email = target_email
          AND identity.auth_user_id <> p_user_id
      ) THEN
        RAISE EXCEPTION 'This verified email is already linked to another account.'
          USING ERRCODE = '23505';
      END IF;

      UPDATE public.storefront_customer_identity
      SET email = target_email,
          updated_at = pg_catalog.clock_timestamp()
      WHERE auth_user_id = p_user_id;

      INSERT INTO public.audit_log (
        table_name, action, record_key, old_values, new_values, action_by
      )
      VALUES (
        'storefront_customer_identity',
        'EDIT',
        p_user_id::text || ':' || p_customer_no,
        pg_catalog.jsonb_build_object('custno', p_customer_no),
        pg_catalog.jsonb_build_object('custno', p_customer_no),
        normalized_actor
      );
    END IF;

    RETURN pg_catalog.jsonb_build_object(
      'linked', true,
      'alreadyLinked', true,
      'customerNo', p_customer_no
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.storefront_customer_identity AS identity
    WHERE identity.custno = p_customer_no
       OR identity.email = target_email
  ) THEN
    RAISE EXCEPTION 'This ERP customer or verified email is already linked to another account.'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.storefront_customer_identity (auth_user_id, custno, email)
  VALUES (p_user_id, p_customer_no, target_email);

  INSERT INTO public.audit_log (
    table_name, action, record_key, old_values, new_values, action_by
  )
  VALUES (
    'storefront_customer_identity',
    'ADD',
    p_user_id::text || ':' || p_customer_no,
    NULL,
    pg_catalog.jsonb_build_object('auth_user_id', p_user_id, 'custno', p_customer_no),
    normalized_actor
  );

  RETURN pg_catalog.jsonb_build_object(
    'linked', true,
    'alreadyLinked', false,
    'customerNo', p_customer_no
  );
END;
$function$;

ALTER FUNCTION public.link_storefront_customer_account(uuid, text, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.link_storefront_customer_account(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.link_storefront_customer_account(uuid, text, text)
  TO service_role;

COMMIT;
