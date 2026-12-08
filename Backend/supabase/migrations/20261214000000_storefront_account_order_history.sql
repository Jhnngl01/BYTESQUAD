BEGIN;

DO $migration$
BEGIN
  IF pg_catalog.to_regclass('public.storefront_guest_customer_identity') IS NULL
     OR pg_catalog.to_regclass('public.storefront_guest_checkout_requests') IS NULL
     OR pg_catalog.to_regprocedure('public.storefront_order_data(character varying)') IS NULL
     OR pg_catalog.to_regprocedure('public.storefront_guest_order_data(character varying)') IS NULL
     OR pg_catalog.to_regprocedure('public.storefront_order_history(integer, integer)') IS NULL THEN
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

CREATE OR REPLACE FUNCTION public.storefront_order_history(
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = on
AS $function$
DECLARE
  verified_email text;
  result_orders jsonb;
  has_more boolean;
BEGIN
  verified_email := public.storefront_current_verified_email();
  IF verified_email IS NULL THEN
    RAISE EXCEPTION 'Verify your email before accessing order history.'
      USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 50
     OR p_offset IS NULL OR p_offset < 0 OR p_offset > 1000000 THEN
    RAISE EXCEPTION 'The order-history page is invalid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      CASE
        WHEN EXISTS (
          SELECT 1
          FROM public.storefront_guest_checkout_requests AS request
          WHERE request.transno = page.transno
            AND request.auth_user_id = public.storefront_current_user_id()
        ) THEN public.storefront_guest_order_data(page.transno)
        ELSE public.storefront_order_data(page.transno)
      END
      ORDER BY page.salesdate DESC, page.transno DESC
    ),
    '[]'::jsonb
  )
  INTO result_orders
  FROM (
    SELECT sale.transno, sale.salesdate
    FROM public.sales AS sale
    JOIN (
      SELECT identity.custno
      FROM public.storefront_customer_identity AS identity
      WHERE identity.auth_user_id = public.storefront_current_user_id()
      UNION
      SELECT identity.custno
      FROM public.storefront_guest_customer_identity AS identity
      WHERE identity.auth_user_id = public.storefront_current_user_id()
    ) AS identity
      ON identity.custno = sale.custno
    WHERE NOT sale.is_deleted
    ORDER BY sale.salesdate DESC, sale.transno DESC
    LIMIT p_limit + 1
    OFFSET p_offset
  ) AS page;

  has_more := pg_catalog.jsonb_array_length(result_orders) > p_limit;
  IF has_more THEN
    SELECT COALESCE(pg_catalog.jsonb_agg(item.value ORDER BY item.ordinality), '[]'::jsonb)
    INTO result_orders
    FROM pg_catalog.jsonb_array_elements(result_orders) WITH ORDINALITY AS item(value, ordinality)
    WHERE item.ordinality <= p_limit;
  END IF;
  RETURN pg_catalog.jsonb_build_object('orders', result_orders, 'hasMore', has_more);
END;
$function$;

REVOKE ALL ON FUNCTION public.storefront_order_history(integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_order_history(integer, integer)
  TO authenticated;

RESET ROLE;

SET ROLE pg_database_owner;
REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;
RESET ROLE;

COMMIT;
