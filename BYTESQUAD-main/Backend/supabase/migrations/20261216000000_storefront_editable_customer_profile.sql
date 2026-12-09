BEGIN;

DO $migration$
BEGIN
  IF pg_catalog.to_regclass('public.customer') IS NULL
     OR pg_catalog.to_regclass('public.storefront_customer_identity') IS NULL
     OR pg_catalog.to_regclass('public.storefront_guest_customer_identity') IS NULL
     OR pg_catalog.to_regprocedure(
       'public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)'
     ) IS NULL THEN
    RAISE EXCEPTION 'Apply the storefront identity and guest checkout migrations before this migration.';
  END IF;
  IF pg_catalog.has_schema_privilege('hope_storefront_executor', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'hope_storefront_executor has an unexpected lingering CREATE privilege on schema public.';
  END IF;
END;
$migration$;

SET ROLE pg_database_owner;
GRANT CREATE ON SCHEMA public TO hope_storefront_executor;
RESET ROLE;

GRANT UPDATE (custname, address) ON TABLE public.customer TO hope_storefront_executor;
DROP POLICY IF EXISTS storefront_executor_customer_update_own ON public.customer;
CREATE POLICY storefront_executor_customer_update_own
  ON public.customer
  FOR UPDATE TO hope_storefront_executor
  USING (
    NOT is_deleted
    AND (
      EXISTS (
        SELECT 1
        FROM public.storefront_customer_identity AS identity
        WHERE identity.custno = customer.custno
          AND identity.auth_user_id = public.storefront_current_user_id()
      )
      OR EXISTS (
        SELECT 1
        FROM public.storefront_guest_customer_identity AS identity
        WHERE identity.custno = customer.custno
          AND identity.auth_user_id = public.storefront_current_user_id()
      )
    )
  )
  WITH CHECK (
    NOT is_deleted
    AND (
      EXISTS (
        SELECT 1
        FROM public.storefront_customer_identity AS identity
        WHERE identity.custno = customer.custno
          AND identity.auth_user_id = public.storefront_current_user_id()
      )
      OR EXISTS (
        SELECT 1
        FROM public.storefront_guest_customer_identity AS identity
        WHERE identity.custno = customer.custno
          AND identity.auth_user_id = public.storefront_current_user_id()
      )
    )
  );

SET ROLE hope_storefront_executor;

DO $migration$
DECLARE
  function_signature regprocedure :=
    'public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)'::regprocedure;
  function_definition text;
  old_declaration constant text := $old_decl$  customer_address text;$old_decl$;
  new_declaration constant text := $new_decl$  customer_address text;
  saved_customer_address text;$new_decl$;
  old_lookup constant text := $old_lookup$
  INTO customer_no, item_name, customer_address, customer_payterm
$old_lookup$;
  new_lookup constant text := $new_lookup$
  INTO customer_no, item_name, saved_customer_address, customer_payterm
$new_lookup$;
  old_existing_customer constant text := $old_customer$
  IF FOUND THEN
    IF pg_catalog.lower(pg_catalog.btrim(COALESCE(item_name, ''))) <> customer_name
       OR pg_catalog.btrim(COALESCE(customer_address, '')) <> pg_catalog.btrim(COALESCE(p_address, '')) THEN
      RAISE EXCEPTION 'Your saved customer details changed. Refresh the form before placing the order.'
        USING ERRCODE = '22023';
    END IF;
    IF customer_payterm IS DISTINCT FROM p_payterm THEN
      RAISE EXCEPTION 'Your saved payment terms changed. Refresh the form before placing the order.'
        USING ERRCODE = '22023';
    END IF;
    UPDATE public.storefront_guest_customer_identity
    SET updated_at = pg_catalog.now()
    WHERE auth_user_id = user_id;
$old_customer$;
  new_existing_customer constant text := $new_customer$
  IF FOUND THEN
    IF customer_payterm IS DISTINCT FROM p_payterm THEN
      RAISE EXCEPTION 'Your saved payment terms changed. Refresh the form before placing the order.'
        USING ERRCODE = '22023';
    END IF;
    UPDATE public.customer
    SET custname = customer_name,
        address = customer_address
    WHERE custno = customer_no
      AND NOT is_deleted;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The customer profile could not be saved.'
        USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.storefront_customer_identity
    SET updated_at = pg_catalog.now()
    WHERE auth_user_id = user_id;
    UPDATE public.storefront_guest_customer_identity
    SET updated_at = pg_catalog.now()
    WHERE auth_user_id = user_id;
$new_customer$;
BEGIN
  function_definition := pg_catalog.pg_get_functiondef(function_signature);
  IF pg_catalog.strpos(function_definition, old_declaration) = 0
     OR pg_catalog.strpos(function_definition, old_lookup) = 0
     OR pg_catalog.strpos(function_definition, old_existing_customer) = 0 THEN
    RAISE EXCEPTION 'Expected saved-customer checkout logic was not found in %.', function_signature;
  END IF;

  function_definition := pg_catalog.replace(function_definition, old_declaration, new_declaration);
  function_definition := pg_catalog.replace(function_definition, old_lookup, new_lookup);
  function_definition := pg_catalog.replace(function_definition, old_existing_customer, new_existing_customer);
  EXECUTE function_definition;
END;
$migration$;

RESET ROLE;

SET ROLE pg_database_owner;
REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;
RESET ROLE;

COMMIT;
