BEGIN;

SET ROLE pg_database_owner;
GRANT CREATE ON SCHEMA public TO hope_storefront_executor;
RESET ROLE;

SET ROLE hope_storefront_executor;

DO $migration$
DECLARE
  function_signature regprocedure;
  function_definition text;
  old_expression constant text := 'pg_catalog.jsonb_object_length(entry.value) <> 2';
  replacement_expression constant text := $replacement$
CASE
  WHEN pg_catalog.jsonb_typeof(entry.value) = 'object' THEN
    (SELECT pg_catalog.count(*) FROM pg_catalog.jsonb_object_keys(entry.value)) <> 2
  ELSE false
END
$replacement$;
BEGIN
  FOR function_signature IN
    SELECT target.signature
    FROM (
      VALUES
        ('public.storefront_checkout(text, text, text, jsonb, uuid, boolean)'::regprocedure),
        ('public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)'::regprocedure)
    ) AS target(signature)
  LOOP
    function_definition := pg_catalog.pg_get_functiondef(function_signature);
    IF pg_catalog.strpos(function_definition, old_expression) = 0 THEN
      RAISE EXCEPTION
        'Expected item-shape validation expression was not found in %.',
        function_signature;
    END IF;

    EXECUTE pg_catalog.replace(function_definition, old_expression, replacement_expression);
  END LOOP;
END;
$migration$;

RESET ROLE;

SET ROLE pg_database_owner;
REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;
RESET ROLE;

COMMIT;
