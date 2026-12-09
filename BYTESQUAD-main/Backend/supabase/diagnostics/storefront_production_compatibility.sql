-- One read-only Supabase SQL Editor diagnostic for both storefront migrations.
-- This file contains one SELECT statement. It does not execute migrations, DDL,
-- role changes, settings changes, or data modifications.
-- Output is one row per check plus one final readiness row per migration.
-- Status meanings: PASS = compatible or safely created by the migration;
-- FAIL = blocker/incompatible existing object; REVIEW = inspect the reported detail.

WITH RECURSIVE
expected_objects(migration, schema_name, object_name, expected_kind, may_be_absent) AS (
  VALUES
    ('Base', 'auth', 'users', 'table', false),
    ('Base', 'public', 'customer', 'table', false),
    ('Base', 'public', 'sales', 'table', false),
    ('Base', 'public', 'salesdetail', 'table', false),
    ('Base', 'public', 'product', 'table', false),
    ('Base', 'public', 'pricehist', 'table', false),
    ('Base', 'public', 'payment', 'table', false),
    ('Base', 'public', 'storefront_customer_identity', 'table', true),
    ('Base', 'public', 'storefront_checkout_requests', 'table', true),
    ('Base', 'public', 'storefront_customer_number_seq', 'sequence', true),
    ('Base', 'public', 'storefront_transaction_number_seq', 'sequence', true),
    ('Guest', 'public', 'storefront_guest_customer_identity', 'table', true),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'table', true),
    ('Guest', 'public', 'storefront_guest_order_lookup_limits', 'table', true)
),
object_facts AS (
  SELECT
    expected.*,
    relation.oid AS object_oid,
    relation.relkind AS actual_relkind,
    CASE
      WHEN relation.relkind IN ('r', 'p') THEN 'table'
      WHEN relation.relkind = 'S' THEN 'sequence'
      ELSE relation.relkind::text
    END AS actual_kind,
    CASE WHEN relation.oid IS NULL THEN false ELSE true END AS present,
    CASE
      WHEN relation.oid IS NULL THEN NULL
      ELSE pg_catalog.pg_get_userbyid(relation.relowner)
    END AS owner_name,
    relation.relrowsecurity AS rls_enabled,
    relation.relforcerowsecurity AS rls_forced
  FROM expected_objects AS expected
  LEFT JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.nspname = expected.schema_name
  LEFT JOIN pg_catalog.pg_class AS relation
    ON relation.relnamespace = namespace.oid
   AND relation.relname = expected.object_name
  WHERE relation.oid IS NULL OR namespace.oid IS NOT NULL
),
object_checks AS (
  SELECT
    migration,
    'Objects'::text AS category,
    schema_name || '.' || object_name AS requirement,
    CASE
      WHEN NOT present AND may_be_absent THEN 'PASS'
      WHEN NOT present THEN 'FAIL'
      WHEN actual_kind <> expected_kind THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    expected_kind || CASE WHEN may_be_absent THEN ' (created if absent)' ELSE ' (required prerequisite)' END AS expected,
    CASE
      WHEN NOT present THEN 'absent'
      ELSE actual_kind || '; owner=' || COALESCE(owner_name, '<unknown>')
        || CASE
          WHEN expected_kind = 'table'
          THEN '; rls=' || COALESCE(rls_enabled::text, 'false')
            || '; force_rls=' || COALESCE(rls_forced::text, 'false')
          ELSE ''
        END
    END AS actual
  FROM object_facts
),
expected_columns(
  migration, schema_name, table_name, column_name, expected_data_type,
  expected_udt_name, expected_char_length, expected_numeric_precision,
  expected_numeric_scale, table_created_by_migration, column_added_by_migration
) AS (
  VALUES
    ('Base', 'auth', 'users', 'id', 'uuid', 'uuid', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'auth', 'users', 'email', 'character varying', 'varchar', 255, NULL::integer, NULL::integer, false, false),
    ('Base', 'auth', 'users', 'email_confirmed_at', 'timestamp with time zone', 'timestamptz', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'customer', 'custno', 'character varying', 'varchar', 5, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'customer', 'custname', 'character varying', 'varchar', 20, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'customer', 'address', 'character varying', 'varchar', 50, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'customer', 'payterm', 'character varying', 'varchar', 3, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'customer', 'is_deleted', 'boolean', 'bool', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'sales', 'transno', 'character varying', 'varchar', 8, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'sales', 'salesdate', 'date', 'date', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'sales', 'custno', 'character varying', 'varchar', 5, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'sales', 'empno', 'character varying', 'varchar', 5, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'sales', 'is_deleted', 'boolean', 'bool', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'sales', 'payterm', 'character varying', 'varchar', 3, NULL::integer, NULL::integer, false, true),
    ('Base', 'public', 'salesdetail', 'transno', 'character varying', 'varchar', 8, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'salesdetail', 'prodcode', 'character varying', 'varchar', 6, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'salesdetail', 'quantity', 'numeric', 'numeric', NULL::integer, 10, 2, false, false),
    ('Base', 'public', 'salesdetail', 'is_deleted', 'boolean', 'bool', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'salesdetail', 'unitprice', 'numeric', 'numeric', NULL::integer, 10, 2, false, true),
    ('Base', 'public', 'product', 'prodcode', 'character varying', 'varchar', 6, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'product', 'description', 'character varying', 'varchar', 30, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'product', 'unit', 'character varying', 'varchar', 3, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'product', 'is_deleted', 'boolean', 'bool', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'pricehist', 'effdate', 'date', 'date', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'pricehist', 'prodcode', 'character varying', 'varchar', 6, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'pricehist', 'unitprice', 'numeric', 'numeric', NULL::integer, 10, 2, false, false),
    ('Base', 'public', 'pricehist', 'is_deleted', 'boolean', 'bool', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'payment', 'orno', 'character varying', 'varchar', 8, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'payment', 'transno', 'character varying', 'varchar', 8, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'payment', 'amount', 'numeric', 'numeric', NULL::integer, 10, 2, false, false),
    ('Base', 'public', 'payment', 'is_deleted', 'boolean', 'bool', NULL::integer, NULL::integer, NULL::integer, false, false),
    ('Base', 'public', 'storefront_customer_identity', 'auth_user_id', 'uuid', 'uuid', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_customer_identity', 'custno', 'character varying', 'varchar', 5, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_customer_identity', 'email', 'character varying', 'varchar', 254, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_customer_identity', 'created_at', 'timestamp with time zone', 'timestamptz', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_customer_identity', 'updated_at', 'timestamp with time zone', 'timestamptz', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_checkout_requests', 'auth_user_id', 'uuid', 'uuid', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_checkout_requests', 'idempotency_key', 'uuid', 'uuid', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_checkout_requests', 'payload_hash', 'character', 'bpchar', 64, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_checkout_requests', 'transno', 'character varying', 'varchar', 8, NULL::integer, NULL::integer, true, false),
    ('Base', 'public', 'storefront_checkout_requests', 'created_at', 'timestamp with time zone', 'timestamptz', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_customer_identity', 'auth_user_id', 'uuid', 'uuid', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_customer_identity', 'custno', 'character varying', 'varchar', 5, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_customer_identity', 'created_at', 'timestamp with time zone', 'timestamptz', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_customer_identity', 'updated_at', 'timestamp with time zone', 'timestamptz', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'auth_user_id', 'uuid', 'uuid', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'idempotency_key', 'uuid', 'uuid', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'payload_hash', 'character', 'bpchar', 64, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'access_code_hash', 'character', 'bpchar', 64, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'transno', 'character varying', 'varchar', 8, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'custno', 'character varying', 'varchar', 5, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'contact_email', 'character varying', 'varchar', 254, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_checkout_requests', 'created_at', 'timestamp with time zone', 'timestamptz', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_order_lookup_limits', 'bucket_key', 'text', 'text', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_order_lookup_limits', 'window_started_at', 'timestamp with time zone', 'timestamptz', NULL::integer, NULL::integer, NULL::integer, true, false),
    ('Guest', 'public', 'storefront_guest_order_lookup_limits', 'attempt_count', 'integer', 'int4', NULL::integer, 32, 0, true, false)
),
column_facts AS (
  SELECT
    expected.*,
    relation.oid IS NOT NULL AS table_present,
    actual.column_name IS NOT NULL AS column_present,
    actual.data_type AS actual_data_type,
    actual.udt_name AS actual_udt_name,
    actual.character_maximum_length AS actual_char_length,
    actual.numeric_precision AS actual_numeric_precision,
    actual.numeric_scale AS actual_numeric_scale,
    (
      actual.column_name IS NOT NULL
      AND actual.data_type = expected.expected_data_type
      AND actual.udt_name = expected.expected_udt_name
      AND actual.character_maximum_length IS NOT DISTINCT FROM expected.expected_char_length
      AND actual.numeric_precision IS NOT DISTINCT FROM expected.expected_numeric_precision
      AND actual.numeric_scale IS NOT DISTINCT FROM expected.expected_numeric_scale
    ) AS type_matches
  FROM expected_columns AS expected
  LEFT JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.nspname = expected.schema_name
  LEFT JOIN pg_catalog.pg_class AS relation
    ON relation.relnamespace = namespace.oid
   AND relation.relname = expected.table_name
  LEFT JOIN information_schema.columns AS actual
    ON actual.table_schema = expected.schema_name
   AND actual.table_name = expected.table_name
   AND actual.column_name = expected.column_name
  WHERE relation.oid IS NULL OR namespace.oid IS NOT NULL
),
column_checks AS (
  SELECT
    migration,
    'Columns'::text AS category,
    schema_name || '.' || table_name || '.' || column_name AS requirement,
    CASE
      WHEN NOT table_present AND table_created_by_migration THEN 'PASS'
      WHEN NOT table_present THEN 'FAIL'
      WHEN NOT column_present AND column_added_by_migration THEN 'PASS'
      WHEN type_matches THEN 'PASS'
      ELSE 'FAIL'
    END AS status,
    expected_data_type
      || CASE
        WHEN expected_char_length IS NOT NULL THEN '(' || expected_char_length::text || ')'
        WHEN expected_numeric_precision IS NOT NULL THEN
          '(' || expected_numeric_precision::text || ',' || expected_numeric_scale::text || ')'
        ELSE ''
      END AS expected,
    CASE
      WHEN NOT table_present THEN 'table absent'
      WHEN NOT column_present AND column_added_by_migration THEN 'column absent; migration adds it'
      WHEN NOT column_present THEN 'column absent'
      ELSE actual_data_type
        || CASE
          WHEN actual_char_length IS NOT NULL THEN '(' || actual_char_length::text || ')'
          WHEN actual_numeric_precision IS NOT NULL THEN
            '(' || actual_numeric_precision::text || ',' || actual_numeric_scale::text || ')'
          ELSE ''
        END
        || '; udt=' || actual_udt_name
    END AS actual
  FROM column_facts
),
extra_required_columns AS (
  SELECT
    actual.table_schema,
    actual.table_name,
    actual.column_name,
    actual.data_type,
    actual.is_nullable,
    actual.column_default,
    actual.is_identity,
    actual.is_generated
  FROM information_schema.columns AS actual
  WHERE actual.table_schema = 'public'
    AND actual.table_name IN (
      'storefront_customer_identity', 'storefront_checkout_requests',
      'storefront_guest_customer_identity', 'storefront_guest_checkout_requests',
      'storefront_guest_order_lookup_limits'
    )
    AND actual.is_nullable = 'NO'
    AND actual.column_default IS NULL
    AND actual.is_identity = 'NO'
    AND actual.is_generated = 'NEVER'
    AND NOT EXISTS (
      SELECT 1
      FROM expected_columns AS expected
      WHERE expected.schema_name = actual.table_schema
        AND expected.table_name = actual.table_name
        AND expected.column_name = actual.column_name
    )
),
extra_column_check AS (
  SELECT
    'Base'::text AS migration,
    'Existing object drift'::text AS category,
    'Extra required columns on IF NOT EXISTS tables'::text AS requirement,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS status,
    'No extra NOT NULL columns lacking defaults or identity generation'::text AS expected,
    COALESCE(
      string_agg(
        table_name || '.' || column_name || ' ' || data_type,
        '; ' ORDER BY table_name, column_name
      ),
      'none'
    ) AS actual
  FROM extra_required_columns
),
expected_sequences(migration, sequence_name) AS (
  VALUES
    ('Base', 'storefront_customer_number_seq'),
    ('Base', 'storefront_transaction_number_seq')
),
sequence_facts AS (
  SELECT
    expected.migration,
    expected.sequence_name,
    actual.sequencename IS NOT NULL AS present,
    pg_catalog.format_type(actual.data_type, NULL) AS actual_type,
    actual.start_value,
    actual.min_value,
    actual.max_value,
    actual.increment_by,
    actual.cycle,
    actual.cache_size,
    actual.last_value,
    actual.sequenceowner,
    (
      pg_catalog.format_type(actual.data_type, NULL) = 'bigint'
      AND actual.start_value = 1
      AND actual.min_value = 1
      AND actual.max_value = 9223372036854775807
      AND actual.increment_by = 1
      AND actual.cycle = false
      AND actual.cache_size = 1
    ) AS definition_matches
  FROM expected_sequences AS expected
  LEFT JOIN pg_catalog.pg_sequences AS actual
    ON actual.schemaname = 'public'
   AND actual.sequencename = expected.sequence_name
),
sequence_checks AS (
  SELECT
    migration,
    'Sequences'::text AS category,
    'public.' || sequence_name AS requirement,
    CASE
      WHEN NOT present THEN 'PASS'
      WHEN definition_matches THEN 'PASS'
      ELSE 'FAIL'
    END AS status,
    'bigint; start=1; min=1; max=9223372036854775807; increment=1; cycle=false; cache=1'::text AS expected,
    CASE
      WHEN NOT present THEN 'absent; base migration creates it'
      ELSE 'type=' || COALESCE(actual_type, '<not visible>')
        || '; start=' || COALESCE(start_value::text, 'NULL')
        || '; min=' || COALESCE(min_value::text, 'NULL')
        || '; max=' || COALESCE(max_value::text, 'NULL')
        || '; increment=' || COALESCE(increment_by::text, 'NULL')
        || '; cycle=' || COALESCE(cycle::text, 'NULL')
        || '; cache=' || COALESCE(cache_size::text, 'NULL')
        || '; last_value=' || COALESCE(last_value::text, 'NULL')
        || '; owner=' || COALESCE(sequenceowner, '<unknown>')
    END AS actual
  FROM sequence_facts
),
expected_keys(migration, schema_name, table_name, column_names, may_be_created, required) AS (
  VALUES
    ('Base', 'auth', 'users', ARRAY['id']::text[], false, true),
    ('Base', 'public', 'customer', ARRAY['custno']::text[], false, true),
    ('Base', 'public', 'sales', ARRAY['transno']::text[], false, true),
    ('Base', 'public', 'product', ARRAY['prodcode']::text[], false, true),
    ('Base', 'public', 'salesdetail', ARRAY['transno', 'prodcode']::text[], false, false),
    ('Base', 'public', 'pricehist', ARRAY['effdate', 'prodcode']::text[], false, false),
    ('Base', 'public', 'payment', ARRAY['orno']::text[], false, false),
    ('Base', 'public', 'storefront_customer_identity', ARRAY['auth_user_id']::text[], true, true),
    ('Base', 'public', 'storefront_customer_identity', ARRAY['custno']::text[], true, true),
    ('Base', 'public', 'storefront_customer_identity', ARRAY['email']::text[], true, true),
    ('Base', 'public', 'storefront_checkout_requests', ARRAY['auth_user_id', 'idempotency_key']::text[], true, true),
    ('Base', 'public', 'storefront_checkout_requests', ARRAY['transno']::text[], true, true),
    ('Guest', 'public', 'storefront_guest_customer_identity', ARRAY['auth_user_id']::text[], true, true),
    ('Guest', 'public', 'storefront_guest_customer_identity', ARRAY['custno']::text[], true, true),
    ('Guest', 'public', 'storefront_guest_checkout_requests', ARRAY['auth_user_id', 'idempotency_key']::text[], true, true),
    ('Guest', 'public', 'storefront_guest_checkout_requests', ARRAY['transno']::text[], true, true),
    ('Guest', 'public', 'storefront_guest_order_lookup_limits', ARRAY['bucket_key']::text[], true, true)
),
key_facts AS (
  SELECT
    expected.*,
    relation.oid IS NOT NULL AS table_present,
    actual.constraint_name,
    actual.constraint_type
  FROM expected_keys AS expected
  LEFT JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.nspname = expected.schema_name
  LEFT JOIN pg_catalog.pg_class AS relation
    ON relation.relnamespace = namespace.oid
   AND relation.relname = expected.table_name
  LEFT JOIN LATERAL (
    SELECT con.conname AS constraint_name, con.contype AS constraint_type
    FROM pg_catalog.pg_constraint AS con
    JOIN pg_catalog.pg_index AS index_info
      ON index_info.indexrelid = con.conindid
    WHERE con.conrelid = relation.oid
      AND con.contype IN ('p', 'u')
      AND con.convalidated
      AND NOT con.condeferrable
      AND index_info.indisvalid
      AND index_info.indisready
      AND ARRAY(
        SELECT attribute.attname::text
        FROM unnest(con.conkey) WITH ORDINALITY AS key_column(attnum, ordinal)
        JOIN pg_catalog.pg_attribute AS attribute
          ON attribute.attrelid = con.conrelid
         AND attribute.attnum = key_column.attnum
        ORDER BY key_column.ordinal
      ) = expected.column_names
    ORDER BY con.conname
    LIMIT 1
  ) AS actual ON true
  WHERE relation.oid IS NULL OR namespace.oid IS NOT NULL
),
key_checks AS (
  SELECT
    migration,
    'Unique keys and backing indexes'::text AS category,
    schema_name || '.' || table_name || '(' || array_to_string(column_names, ',') || ')' AS requirement,
    CASE
      WHEN constraint_name IS NOT NULL THEN 'PASS'
      WHEN NOT table_present AND may_be_created THEN 'PASS'
      WHEN NOT required THEN 'REVIEW'
      ELSE 'FAIL'
    END AS status,
    'validated primary/unique constraint with a valid, ready unique index'::text AS expected,
    CASE
      WHEN constraint_name IS NOT NULL THEN constraint_type::text || ' ' || constraint_name
      WHEN NOT table_present AND may_be_created THEN 'table absent; created by migration'
      WHEN NOT table_present THEN 'table absent'
      ELSE 'no matching validated unique key'
    END AS actual
  FROM key_facts
),
expected_foreign_keys(
  migration, table_name, local_columns, referenced_schema, referenced_table,
  referenced_columns, may_be_created
) AS (
  VALUES
    ('Base', 'storefront_customer_identity', ARRAY['auth_user_id']::text[], 'auth', 'users', ARRAY['id']::text[], true),
    ('Base', 'storefront_customer_identity', ARRAY['custno']::text[], 'public', 'customer', ARRAY['custno']::text[], true),
    ('Base', 'storefront_checkout_requests', ARRAY['auth_user_id']::text[], 'auth', 'users', ARRAY['id']::text[], true),
    ('Base', 'storefront_checkout_requests', ARRAY['transno']::text[], 'public', 'sales', ARRAY['transno']::text[], true),
    ('Guest', 'storefront_guest_customer_identity', ARRAY['auth_user_id']::text[], 'auth', 'users', ARRAY['id']::text[], true),
    ('Guest', 'storefront_guest_customer_identity', ARRAY['custno']::text[], 'public', 'customer', ARRAY['custno']::text[], true),
    ('Guest', 'storefront_guest_checkout_requests', ARRAY['auth_user_id']::text[], 'auth', 'users', ARRAY['id']::text[], true),
    ('Guest', 'storefront_guest_checkout_requests', ARRAY['transno']::text[], 'public', 'sales', ARRAY['transno']::text[], true),
    ('Guest', 'storefront_guest_checkout_requests', ARRAY['custno']::text[], 'public', 'customer', ARRAY['custno']::text[], true)
),
foreign_key_facts AS (
  SELECT
    expected.*,
    relation.oid IS NOT NULL AS table_present,
    actual.constraint_name,
    actual.actual_definition
  FROM expected_foreign_keys AS expected
  LEFT JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.nspname = 'public'
  LEFT JOIN pg_catalog.pg_class AS relation
    ON relation.relnamespace = namespace.oid
   AND relation.relname = expected.table_name
  LEFT JOIN LATERAL (
    SELECT
      con.conname AS constraint_name,
      pg_catalog.pg_get_constraintdef(con.oid, true) AS actual_definition
    FROM pg_catalog.pg_constraint AS con
    WHERE con.conrelid = relation.oid
      AND con.contype = 'f'
      AND con.convalidated
      AND NOT con.condeferrable
      AND con.confdeltype = 'r'
      AND con.confupdtype = 'a'
      AND con.confrelid = pg_catalog.to_regclass(
        pg_catalog.format('%I.%I', expected.referenced_schema, expected.referenced_table)
      )
      AND ARRAY(
        SELECT attribute.attname::text
        FROM unnest(con.conkey) WITH ORDINALITY AS key_column(attnum, ordinal)
        JOIN pg_catalog.pg_attribute AS attribute
          ON attribute.attrelid = con.conrelid
         AND attribute.attnum = key_column.attnum
        ORDER BY key_column.ordinal
      ) = expected.local_columns
      AND ARRAY(
        SELECT attribute.attname::text
        FROM unnest(con.confkey) WITH ORDINALITY AS key_column(attnum, ordinal)
        JOIN pg_catalog.pg_attribute AS attribute
          ON attribute.attrelid = con.confrelid
         AND attribute.attnum = key_column.attnum
        ORDER BY key_column.ordinal
      ) = expected.referenced_columns
    ORDER BY con.conname
    LIMIT 1
  ) AS actual ON true
  WHERE relation.oid IS NULL OR namespace.oid IS NOT NULL
),
foreign_key_checks AS (
  SELECT
    migration,
    'Foreign keys'::text AS category,
    'public.' || table_name || '(' || array_to_string(local_columns, ',') || ') -> '
      || referenced_schema || '.' || referenced_table || '('
      || array_to_string(referenced_columns, ',') || ')' AS requirement,
    CASE
      WHEN constraint_name IS NOT NULL THEN 'PASS'
      WHEN NOT table_present AND may_be_created THEN 'PASS'
      ELSE 'FAIL'
    END AS status,
    'validated, non-deferrable FK; ON DELETE RESTRICT; ON UPDATE NO ACTION'::text AS expected,
    COALESCE(actual_definition, CASE
      WHEN NOT table_present THEN 'table absent; created by migration'
      ELSE 'no matching foreign key'
    END) AS actual
  FROM foreign_key_facts
),
expected_named_checks(migration, table_name, constraint_name, create_if_absent, markers) AS (
  VALUES
    ('Base', 'sales', 'sales_storefront_payterm_ck', true, ARRAY['paytermisnull', '''cod''', '''30d''', '''45d''']::text[]),
    ('Base', 'salesdetail', 'salesdetail_unitprice_ck', true, ARRAY['unitpriceisnull', 'unitprice>', '0']::text[]),
    ('Base', 'storefront_customer_identity', 'storefront_customer_identity_email_ck', false, ARRAY['email::text=', 'lower(', 'btrim(']::text[]),
    ('Guest', 'storefront_guest_checkout_requests', 'storefront_guest_checkout_hashes_ck', false, ARRAY['payload_hash~', 'access_code_hash~', '[0-9a-f]{64}']::text[]),
    ('Guest', 'storefront_guest_checkout_requests', 'storefront_guest_checkout_email_ck', false, ARRAY['contact_email::text=', 'lower(', 'btrim(', 'char_length(contact_email::text)<=254', '@']::text[]),
    ('Guest', 'storefront_guest_order_lookup_limits', 'storefront_guest_order_lookup_limits_bucket_key_check', false, ARRAY['bucket_key~', '[0-9a-f]{64}']::text[]),
    ('Guest', 'storefront_guest_order_lookup_limits', 'storefront_guest_order_lookup_limits_attempt_count_check', false, ARRAY['attempt_count>=1', 'attempt_count<=20']::text[])
),
named_check_facts AS (
  SELECT
    expected.*,
    relation.oid IS NOT NULL AS table_present,
    con.oid IS NOT NULL AS constraint_present,
    con.contype,
    con.convalidated,
    pg_catalog.pg_get_constraintdef(con.oid, true) AS definition,
    pg_catalog.regexp_replace(
      pg_catalog.lower(pg_catalog.pg_get_constraintdef(con.oid, true)),
      '[[:space:]]',
      '',
      'g'
    ) AS normalized_definition
  FROM expected_named_checks AS expected
  LEFT JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.nspname = 'public'
  LEFT JOIN pg_catalog.pg_class AS relation
    ON relation.relnamespace = namespace.oid
   AND relation.relname = expected.table_name
  LEFT JOIN pg_catalog.pg_constraint AS con
    ON con.conrelid = relation.oid
   AND con.conname = expected.constraint_name
  WHERE relation.oid IS NULL OR namespace.oid IS NOT NULL
),
named_check_checks AS (
  SELECT
    migration,
    'Check constraints'::text AS category,
    'public.' || table_name || '.' || constraint_name AS requirement,
    CASE
      WHEN NOT table_present AND table_name LIKE 'storefront\_%' ESCAPE '\' THEN 'PASS'
      WHEN NOT constraint_present AND create_if_absent THEN 'PASS'
      WHEN NOT constraint_present THEN 'FAIL'
      WHEN contype <> 'c' OR NOT convalidated THEN 'FAIL'
      WHEN EXISTS (
        SELECT 1
        FROM unnest(markers) AS marker(value)
        WHERE pg_catalog.strpos(normalized_definition, marker.value) = 0
      ) THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    'validated CHECK constraint with the required expression'::text AS expected,
    CASE
      WHEN NOT table_present THEN 'table absent; created by migration'
      WHEN NOT constraint_present AND create_if_absent THEN 'constraint absent; migration adds it'
      WHEN NOT constraint_present THEN 'constraint absent on existing IF NOT EXISTS table'
      ELSE COALESCE(definition, '<no definition>')
    END AS actual
  FROM named_check_facts
),
expected_functions(
  migration, function_name, signature, return_type, security_definer,
  volatility, expected_owner, row_security_required
) AS (
  VALUES
    ('Base', 'storefront_current_user_id', 'public.storefront_current_user_id()', 'uuid', true, 's', 'postgres', false),
    ('Base', 'storefront_current_verified_email', 'public.storefront_current_verified_email()', 'text', true, 's', 'postgres', false),
    ('Base', 'storefront_order_data', 'public.storefront_order_data(character varying)', 'jsonb', false, 's', 'hope_storefront_executor', true),
    ('Base', 'storefront_customer_profile', 'public.storefront_customer_profile()', 'jsonb', true, 's', 'hope_storefront_executor', true),
    ('Base', 'storefront_order_history', 'public.storefront_order_history(integer, integer)', 'jsonb', true, 's', 'hope_storefront_executor', true),
    ('Base', 'storefront_checkout', 'public.storefront_checkout(text, text, text, jsonb, uuid, boolean)', 'jsonb', true, 'v', 'hope_storefront_executor', true),
    ('Guest', 'storefront_guest_order_data', 'public.storefront_guest_order_data(character varying)', 'jsonb', false, 's', 'hope_storefront_executor', true),
    ('Guest', 'storefront_guest_checkout', 'public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)', 'jsonb', true, 'v', 'hope_storefront_executor', true),
    ('Guest', 'storefront_consume_guest_order_lookup_attempt', 'public.storefront_consume_guest_order_lookup_attempt(text, text)', 'boolean', true, 'v', 'hope_storefront_executor', true),
    ('Guest', 'storefront_order_lookup', 'public.storefront_order_lookup(text, text)', 'jsonb', true, 'v', 'hope_storefront_executor', true)
),
function_facts AS (
  SELECT
    expected.*,
    proc.oid IS NOT NULL AS present,
    proc.prokind,
    pg_catalog.pg_get_function_result(proc.oid) AS actual_return_type,
    proc.prosecdef AS actual_security_definer,
    proc.provolatile AS actual_volatility,
    pg_catalog.pg_get_userbyid(proc.proowner) AS actual_owner,
    proc.proconfig AS actual_configuration,
    (
      COALESCE(proc.proconfig, ARRAY[]::text[]) @> ARRAY['search_path=""']::text[]
      AND (
        NOT expected.row_security_required
        OR COALESCE(proc.proconfig, ARRAY[]::text[]) @> ARRAY['row_security=on']::text[]
      )
    ) AS configuration_matches
  FROM expected_functions AS expected
  LEFT JOIN pg_catalog.pg_proc AS proc
    ON proc.oid = pg_catalog.to_regprocedure(expected.signature)
),
function_checks AS (
  SELECT
    migration,
    'RPC signatures and security'::text AS category,
    signature AS requirement,
    CASE
      WHEN NOT present THEN 'PASS'
      WHEN prokind <> 'f' THEN 'FAIL'
      WHEN actual_return_type <> return_type THEN 'FAIL'
      WHEN actual_security_definer IS DISTINCT FROM security_definer THEN 'REVIEW'
      WHEN actual_volatility IS DISTINCT FROM volatility THEN 'REVIEW'
      WHEN NOT configuration_matches THEN 'REVIEW'
      WHEN actual_owner IS DISTINCT FROM expected_owner THEN 'REVIEW'
      ELSE 'PASS'
    END AS status,
    'returns ' || return_type || '; SECURITY '
      || CASE WHEN security_definer THEN 'DEFINER' ELSE 'INVOKER' END
      || '; volatility=' || volatility || '; search_path empty'
      || CASE WHEN row_security_required THEN '; row_security=on' ELSE '' END
      || '; owner=' || expected_owner AS expected,
    CASE
      WHEN NOT present THEN 'absent; created by migration'
      ELSE 'returns ' || COALESCE(actual_return_type, '<unknown>')
        || '; SECURITY ' || CASE WHEN actual_security_definer THEN 'DEFINER' ELSE 'INVOKER' END
        || '; volatility=' || COALESCE(actual_volatility::text, '<unknown>')
        || '; config=' || COALESCE(actual_configuration::text, '{}')
        || '; owner=' || COALESCE(actual_owner, '<unknown>')
    END AS actual
  FROM function_facts
),
extra_function_overloads AS (
  SELECT
    proc.oid::regprocedure::text AS signature
  FROM pg_catalog.pg_proc AS proc
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = proc.pronamespace
  WHERE namespace.nspname = 'public'
    AND pg_catalog.left(proc.proname, 11) = 'storefront_'
    AND NOT EXISTS (
      SELECT 1
      FROM expected_functions AS expected
      WHERE proc.oid = pg_catalog.to_regprocedure(expected.signature)
    )
),
extra_function_check AS (
  SELECT
    'Base'::text AS migration,
    'Existing object drift'::text AS category,
    'Unexpected public storefront function overloads'::text AS requirement,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'REVIEW' END AS status,
    'No unexpected overloads that could confuse RPC resolution'::text AS expected,
    COALESCE(string_agg(signature, '; ' ORDER BY signature), 'none') AS actual
  FROM extra_function_overloads
),
expected_policies(migration, table_name, policy_name, command, target_role) AS (
  VALUES
    ('Base', 'storefront_customer_identity', 'storefront_identity_select_own', 'r', 'hope_storefront_executor'),
    ('Base', 'storefront_customer_identity', 'storefront_identity_insert_own', 'a', 'hope_storefront_executor'),
    ('Base', 'storefront_customer_identity', 'storefront_identity_update_own', 'w', 'hope_storefront_executor'),
    ('Base', 'storefront_checkout_requests', 'storefront_checkout_request_select_own', 'r', 'hope_storefront_executor'),
    ('Base', 'storefront_checkout_requests', 'storefront_checkout_request_insert_own', 'a', 'hope_storefront_executor'),
    ('Base', 'product', 'storefront_executor_product_read', 'r', 'hope_storefront_executor'),
    ('Base', 'pricehist', 'storefront_executor_pricehist_read', 'r', 'hope_storefront_executor'),
    ('Base', 'product', 'storefront_public_product_read', 'r', 'anon'),
    ('Base', 'pricehist', 'storefront_public_pricehist_read', 'r', 'anon'),
    ('Base', 'customer', 'storefront_executor_customer_select', 'r', 'hope_storefront_executor'),
    ('Base', 'customer', 'storefront_executor_customer_insert', 'a', 'hope_storefront_executor'),
    ('Base', 'sales', 'storefront_executor_sales_select', 'r', 'hope_storefront_executor'),
    ('Base', 'sales', 'storefront_executor_sales_insert', 'a', 'hope_storefront_executor'),
    ('Base', 'salesdetail', 'storefront_executor_salesdetail_select', 'r', 'hope_storefront_executor'),
    ('Base', 'salesdetail', 'storefront_executor_salesdetail_insert', 'a', 'hope_storefront_executor'),
    ('Base', 'payment', 'storefront_executor_payment_select', 'r', 'hope_storefront_executor'),
    ('Guest', 'storefront_guest_customer_identity', 'storefront_guest_customer_identity_select_own', 'r', 'hope_storefront_executor'),
    ('Guest', 'storefront_guest_customer_identity', 'storefront_guest_customer_identity_insert_own', 'a', 'hope_storefront_executor'),
    ('Guest', 'storefront_guest_customer_identity', 'storefront_guest_customer_identity_update_own', 'w', 'hope_storefront_executor'),
    ('Guest', 'storefront_guest_checkout_requests', 'storefront_guest_checkout_select_own', 'r', 'hope_storefront_executor'),
    ('Guest', 'storefront_guest_checkout_requests', 'storefront_guest_checkout_insert_own', 'a', 'hope_storefront_executor'),
    ('Guest', 'storefront_guest_order_lookup_limits', 'storefront_guest_order_lookup_limits_executor', '*', 'hope_storefront_executor'),
    ('Guest', 'customer', 'storefront_executor_guest_customer_select', 'r', 'hope_storefront_executor'),
    ('Guest', 'customer', 'storefront_executor_guest_customer_insert', 'a', 'hope_storefront_executor'),
    ('Guest', 'sales', 'storefront_executor_guest_sales_select', 'r', 'hope_storefront_executor'),
    ('Guest', 'sales', 'storefront_executor_guest_sales_insert', 'a', 'hope_storefront_executor')
),
policy_facts AS (
  SELECT
    expected.*,
    relation.oid IS NOT NULL AS table_present,
    policy.polname IS NOT NULL AS policy_present,
    policy.polcmd,
    policy.polpermissive,
    ARRAY(
      SELECT CASE
        WHEN policy_role.role_oid = 0 THEN 'PUBLIC'
        ELSE role.rolname
      END
      FROM unnest(policy.polroles) AS policy_role(role_oid)
      LEFT JOIN pg_catalog.pg_roles AS role ON role.oid = policy_role.role_oid
    ) AS policy_roles
  FROM expected_policies AS expected
  LEFT JOIN pg_catalog.pg_namespace AS namespace
    ON namespace.nspname = 'public'
  LEFT JOIN pg_catalog.pg_class AS relation
    ON relation.relnamespace = namespace.oid
   AND relation.relname = expected.table_name
  LEFT JOIN pg_catalog.pg_policy AS policy
    ON policy.polrelid = relation.oid
   AND policy.polname = expected.policy_name
  WHERE relation.oid IS NULL OR namespace.oid IS NOT NULL
),
policy_checks AS (
  SELECT
    migration,
    'RLS policies'::text AS category,
    'public.' || table_name || '.' || policy_name AS requirement,
    CASE
      WHEN NOT table_present OR NOT policy_present THEN 'PASS'
      WHEN polcmd = command
       AND polpermissive
       AND cardinality(policy_roles) = 1
       AND target_role = ANY(policy_roles) THEN 'PASS'
      ELSE 'REVIEW'
    END AS status,
    'policy created/replaced for role ' || target_role || ' and command=' || command AS expected,
    CASE
      WHEN NOT table_present THEN 'table absent; created by migration'
      WHEN NOT policy_present THEN 'absent; migration creates it'
      ELSE 'command=' || polcmd::text || '; permissive=' || polpermissive
        || '; roles=' || array_to_string(policy_roles, ',')
        || '; migration drops/recreates this named policy'
    END AS actual
  FROM policy_facts
),
policy_inventory AS (
  SELECT
    namespace.nspname AS schema_name,
    relation.relname AS table_name,
    policy.polname AS policy_name,
    policy.polcmd,
    policy.polpermissive,
    ARRAY(
      SELECT CASE
        WHEN policy_role.role_oid = 0 THEN 'PUBLIC'
        ELSE role.rolname
      END
      FROM unnest(policy.polroles) AS policy_role(role_oid)
      LEFT JOIN pg_catalog.pg_roles AS role ON role.oid = policy_role.role_oid
    ) AS roles,
    pg_catalog.pg_get_expr(policy.polqual, policy.polrelid) AS using_expression,
    pg_catalog.pg_get_expr(policy.polwithcheck, policy.polrelid) AS with_check_expression
  FROM pg_catalog.pg_policy AS policy
  JOIN pg_catalog.pg_class AS relation ON relation.oid = policy.polrelid
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
  WHERE (namespace.nspname = 'public' AND relation.relname IN (
      'customer', 'sales', 'salesdetail', 'product', 'pricehist', 'payment',
      'storefront_customer_identity', 'storefront_checkout_requests',
      'storefront_guest_customer_identity', 'storefront_guest_checkout_requests',
      'storefront_guest_order_lookup_limits'
    ))
),
policy_inventory_check AS (
  SELECT
    'Base'::text AS migration,
    'Existing RLS policy review'::text AS category,
    'All existing policies on affected tables'::text AS requirement,
    CASE WHEN count(*) = 0 THEN 'PASS' ELSE 'REVIEW' END AS status,
    'No unexpected permissive policies for PUBLIC/anon/executor; inspect all current policy expressions'::text AS expected,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'table', schema_name || '.' || table_name,
          'policy', policy_name,
          'command', polcmd,
          'permissive', polpermissive,
          'roles', roles,
          'using', using_expression,
          'with_check', with_check_expression
        )
        ORDER BY schema_name, table_name, policy_name
      )::text,
      'none'
    ) AS actual
  FROM policy_inventory
),
rls_checks AS (
  SELECT
    migration,
    'RLS state'::text AS category,
    schema_name || '.' || object_name AS requirement,
    CASE
      WHEN NOT present AND may_be_absent THEN 'PASS'
      WHEN NOT present THEN 'FAIL'
      WHEN rls_enabled THEN
        CASE WHEN rls_forced THEN 'REVIEW' ELSE 'PASS' END
      ELSE 'REVIEW'
    END AS status,
    'RLS enabled; FORCE RLS not required by these migrations'::text AS expected,
    CASE
      WHEN NOT present THEN 'absent; migration creates table and enables RLS'
      ELSE 'rls=' || COALESCE(rls_enabled::text, 'false')
        || '; force_rls=' || COALESCE(rls_forced::text, 'false')
    END AS actual
  FROM object_facts
  WHERE expected_kind = 'table'
),
expected_roles(role_name, missing_is_safe) AS (
  VALUES
    ('hope_storefront_executor', true),
    ('anon', false),
    ('authenticated', false)
),
role_facts AS (
  SELECT
    expected.role_name,
    expected.missing_is_safe,
    role.oid IS NOT NULL AS present,
    role.rolsuper,
    role.rolbypassrls,
    role.rolcanlogin,
    role.rolinherit,
    role.rolconfig
  FROM expected_roles AS expected
  LEFT JOIN pg_catalog.pg_roles AS role ON role.rolname = expected.role_name
),
role_checks AS (
  SELECT
    'Base'::text AS migration,
    'Roles'::text AS category,
    role_name || ' security attributes' AS requirement,
    CASE
      WHEN NOT present AND missing_is_safe THEN 'PASS'
      WHEN NOT present THEN 'FAIL'
      WHEN role_name <> 'hope_storefront_executor' THEN 'PASS'
      WHEN rolsuper OR rolbypassrls OR rolcanlogin OR rolinherit THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    CASE
      WHEN role_name = 'hope_storefront_executor'
        THEN 'rolsuper=false; rolbypassrls=false; rolcanlogin=false; rolinherit=false'
      ELSE 'role exists'
    END AS expected,
    CASE
      WHEN NOT present AND missing_is_safe THEN 'absent; base migration creates a safe NOLOGIN role'
      WHEN NOT present THEN 'role missing'
      ELSE 'rolsuper=' || rolsuper::text
        || '; rolbypassrls=' || rolbypassrls::text
        || '; rolcanlogin=' || rolcanlogin::text
        || '; rolinherit=' || rolinherit::text
        || '; rolconfig=' || COALESCE(rolconfig::text, '{}')
    END AS actual
  FROM role_facts
),
role_membership_closure(member_oid, role_oid, can_set, can_inherit) AS (
  SELECT membership.member, membership.roleid, membership.set_option, membership.inherit_option
  FROM pg_catalog.pg_auth_members AS membership
  UNION
  SELECT
    closure.member_oid,
    membership.roleid,
    closure.can_set AND membership.set_option,
    closure.can_inherit AND membership.inherit_option
  FROM role_membership_closure AS closure
  JOIN pg_catalog.pg_auth_members AS membership
    ON membership.member = closure.role_oid
),
executor_membership_facts(membership_path, safe) AS (
  SELECT
    'Direct member ' || member.rolname || ' (admin=' || membership.admin_option::text
      || ', inherit=' || membership.inherit_option::text
      || ', set=' || membership.set_option::text || ')',
    member.rolname = 'postgres'
      AND (membership.admin_option OR membership.set_option)
      AND (member.rolsuper OR (member.rolcreaterole AND member.rolbypassrls))
  FROM pg_catalog.pg_auth_members AS membership
  JOIN pg_catalog.pg_roles AS executor ON executor.oid = membership.roleid
  JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
  WHERE executor.rolname = 'hope_storefront_executor'
  UNION ALL
  SELECT
    'Executor is a member of ' || granted.rolname,
    false
  FROM pg_catalog.pg_auth_members AS membership
  JOIN pg_catalog.pg_roles AS executor ON executor.oid = membership.member
  JOIN pg_catalog.pg_roles AS granted ON granted.oid = membership.roleid
  WHERE executor.rolname = 'hope_storefront_executor'
  UNION ALL
  SELECT
    'Effective member ' || member.rolname
      || CASE
        WHEN closure.can_set AND closure.can_inherit THEN ' (SET ROLE and inherited privileges)'
        WHEN closure.can_set THEN ' (SET ROLE)'
        WHEN closure.can_inherit THEN ' (inherited privileges)'
        ELSE ' (membership only)'
      END,
    member.oid = current_role_row.oid
      OR EXISTS (
        SELECT 1
        FROM role_membership_closure AS admin_path
        WHERE admin_path.member_oid = member.oid
          AND admin_path.role_oid = current_role_row.oid
          AND (admin_path.can_set OR admin_path.can_inherit)
      )
  FROM role_membership_closure AS closure
  JOIN pg_catalog.pg_roles AS member ON member.oid = closure.member_oid
  JOIN pg_catalog.pg_roles AS executor ON executor.oid = closure.role_oid
  JOIN pg_catalog.pg_roles AS current_role_row ON current_role_row.rolname = 'postgres'
  WHERE executor.rolname = 'hope_storefront_executor'
    AND (closure.can_set OR closure.can_inherit)
),
executor_membership_check AS (
  SELECT
    'Base'::text AS migration,
    'Role memberships'::text AS category,
    'hope_storefront_executor direct and inherited memberships'::text AS requirement,
    CASE
      WHEN NOT EXISTS (SELECT 1 FROM role_facts WHERE role_name = 'hope_storefront_executor' AND present)
        THEN 'PASS'
      WHEN count(*) FILTER (WHERE NOT safe) = 0
        AND EXISTS (
          SELECT 1
          FROM pg_catalog.pg_auth_members AS membership
          JOIN pg_catalog.pg_roles AS executor ON executor.oid = membership.roleid
          JOIN pg_catalog.pg_roles AS member ON member.oid = membership.member
          WHERE executor.rolname = 'hope_storefront_executor'
            AND member.rolname = 'postgres'
            AND membership.set_option
            AND (member.rolsuper OR (member.rolcreaterole AND member.rolbypassrls))
        )
        THEN 'PASS'
      ELSE 'FAIL'
    END AS status,
    'Only trusted role-creator membership with SET ROLE and its existing admin chain; executor is not a member of another role'::text AS expected,
    COALESCE(
      string_agg(
        membership_path || CASE WHEN safe THEN ' [trusted admin path]' ELSE ' [UNSAFE]' END,
        '; ' ORDER BY membership_path
      ),
      'none'
    ) AS actual
  FROM executor_membership_facts
),
expected_checks(migration, category, requirement, status, expected, actual) AS (
  SELECT
    'Guest',
    'Auth configuration',
    'Supabase anonymous sign-in enabled',
    'REVIEW',
    'Anonymous auth provider enabled for signInAnonymously()',
    'Auth provider configuration is not exposed by these database catalogs'
),
extension_facts AS (
  SELECT
    extension.extname,
    extension.extversion,
    namespace.nspname AS extension_schema
  FROM pg_catalog.pg_extension AS extension
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = extension.extnamespace
  WHERE extension.extname = 'pgcrypto'
),
extension_checks AS (
  SELECT
    'Base'::text AS migration,
    'Dependencies'::text AS category,
    'pgcrypto extension'::text AS requirement,
    CASE
      WHEN count(*) = 1 AND bool_and(extension_schema = 'extensions') THEN 'PASS'
      ELSE 'FAIL'
    END AS status,
    'pgcrypto installed in schema extensions'::text AS expected,
    COALESCE(string_agg(extension_schema || ' version ' || extversion, ', '), 'not installed') AS actual
  FROM extension_facts
),
dependency_checks AS (
  SELECT
    'Base'::text AS migration,
    'Dependencies'::text AS category,
    'auth.uid()'::text AS requirement,
    CASE
      WHEN pg_catalog.to_regprocedure('auth.uid()') IS NULL THEN 'FAIL'
      WHEN pg_catalog.pg_get_function_result(pg_catalog.to_regprocedure('auth.uid()')) <> 'uuid' THEN 'FAIL'
      WHEN NOT pg_catalog.has_schema_privilege('postgres', 'auth', 'USAGE') THEN 'FAIL'
      WHEN pg_catalog.has_function_privilege(
        'postgres',
        pg_catalog.to_regprocedure('auth.uid()'),
        'EXECUTE'
      ) THEN 'PASS'
      ELSE 'FAIL'
    END AS status,
    'auth.uid() returns uuid and is executable by the postgres-owned identity helpers'::text AS expected,
    CASE
      WHEN pg_catalog.to_regprocedure('auth.uid()') IS NULL THEN 'missing'
      WHEN pg_catalog.pg_get_function_result(pg_catalog.to_regprocedure('auth.uid()')) <> 'uuid'
        THEN 'present with unexpected return type '
          || pg_catalog.pg_get_function_result(pg_catalog.to_regprocedure('auth.uid()'))
      WHEN NOT pg_catalog.has_schema_privilege('postgres', 'auth', 'USAGE')
        THEN 'postgres lacks USAGE on schema auth'
      WHEN pg_catalog.has_function_privilege(
        'postgres',
        pg_catalog.to_regprocedure('auth.uid()'),
        'EXECUTE'
      ) THEN 'present and executable by postgres'
      ELSE 'present but postgres lacks EXECUTE'
    END AS actual
  UNION ALL
  SELECT
    'Base',
    'Dependencies',
    'temporary public-schema ownership transfer',
    CASE
      WHEN pg_catalog.pg_get_userbyid(namespace.nspowner) <> 'pg_database_owner' THEN 'FAIL'
      WHEN pg_catalog.pg_has_role('postgres', 'pg_database_owner', 'SET') THEN 'PASS'
      ELSE 'FAIL'
    END,
    'Migration role postgres can SET ROLE pg_database_owner; public is owned by pg_database_owner',
    'public owner=' || pg_catalog.pg_get_userbyid(namespace.nspowner)
      || '; can_set_role='
      || pg_catalog.pg_has_role('postgres', 'pg_database_owner', 'SET')::text
  FROM pg_catalog.pg_namespace AS namespace
  WHERE namespace.nspname = 'public'
  UNION ALL
  SELECT
    'Base',
    'Dependencies',
    'hope_storefront_executor public CREATE privilege',
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'hope_storefront_executor'
      ) THEN 'PASS'
      WHEN pg_catalog.has_schema_privilege('hope_storefront_executor', 'public', 'CREATE') THEN 'FAIL'
      ELSE 'PASS'
    END,
    'Executor has no persistent CREATE privilege on public; migration grants it only during ownership transfer',
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'hope_storefront_executor'
      ) THEN 'executor absent; created safely by base migration'
      WHEN pg_catalog.has_schema_privilege('hope_storefront_executor', 'public', 'CREATE')
        THEN 'executor has CREATE on public'
      ELSE 'executor lacks CREATE on public'
    END
  UNION ALL
  SELECT
    'Base',
    'Dependencies',
    'public.storefront_current_user_id() execution grant',
    CASE
      WHEN pg_catalog.to_regprocedure('public.storefront_current_user_id()') IS NULL THEN 'PASS'
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'hope_storefront_executor'
      ) THEN 'PASS'
      WHEN pg_catalog.has_function_privilege(
        'hope_storefront_executor',
        pg_catalog.to_regprocedure('public.storefront_current_user_id()'),
        'EXECUTE'
      ) THEN 'PASS'
      ELSE 'REVIEW'
    END,
    'Helper is created by the base migration and executable by hope_storefront_executor',
    CASE
      WHEN pg_catalog.to_regprocedure('public.storefront_current_user_id()') IS NULL
        THEN 'absent; base migration creates and grants it'
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'hope_storefront_executor'
      ) THEN 'present; executor role absent and will be created'
      WHEN pg_catalog.has_function_privilege(
        'hope_storefront_executor',
        pg_catalog.to_regprocedure('public.storefront_current_user_id()'),
        'EXECUTE'
      ) THEN 'present and executable by executor'
      ELSE 'present but executor lacks EXECUTE'
    END AS actual
  UNION ALL
  SELECT
    'Base',
    'Dependencies',
    'extensions.digest(bytea, text)',
    CASE
      WHEN pg_catalog.to_regprocedure('extensions.digest(bytea, text)') IS NULL THEN 'FAIL'
      WHEN pg_catalog.pg_get_function_result(
        pg_catalog.to_regprocedure('extensions.digest(bytea, text)')
      ) <> 'bytea' THEN 'FAIL'
      WHEN NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'hope_storefront_executor') THEN 'PASS'
      WHEN pg_catalog.has_function_privilege(
        'hope_storefront_executor',
        pg_catalog.to_regprocedure('extensions.digest(bytea, text)'),
        'EXECUTE'
      ) THEN 'PASS'
      ELSE 'REVIEW'
    END,
    'digest(bytea,text) returns bytea; executor has EXECUTE after base migration',
    CASE
      WHEN pg_catalog.to_regprocedure('extensions.digest(bytea, text)') IS NULL THEN 'missing'
      WHEN pg_catalog.pg_get_function_result(
        pg_catalog.to_regprocedure('extensions.digest(bytea, text)')
      ) <> 'bytea' THEN 'present with unexpected return type '
        || pg_catalog.pg_get_function_result(pg_catalog.to_regprocedure('extensions.digest(bytea, text)'))
      WHEN NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'hope_storefront_executor')
        THEN 'present; executor role absent and will be created/granted'
      WHEN pg_catalog.has_function_privilege(
        'hope_storefront_executor',
        pg_catalog.to_regprocedure('extensions.digest(bytea, text)'),
        'EXECUTE'
      ) THEN 'present and executable by executor'
      ELSE 'present but executor currently lacks EXECUTE'
    END
),
rls_inventory AS (
  SELECT
    namespace.nspname AS schema_name,
    relation.relname AS table_name,
    relation.relrowsecurity AS rls_enabled,
    relation.relforcerowsecurity AS rls_forced,
    pg_catalog.pg_get_userbyid(relation.relowner) AS owner_name
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
  WHERE relation.relkind IN ('r', 'p')
    AND namespace.nspname = 'public'
    AND relation.relname IN (
      'customer', 'sales', 'salesdetail', 'product', 'pricehist', 'payment',
      'storefront_customer_identity', 'storefront_checkout_requests',
      'storefront_guest_customer_identity', 'storefront_guest_checkout_requests',
      'storefront_guest_order_lookup_limits'
    )
),
constraint_inventory AS (
  SELECT
    namespace.nspname AS schema_name,
    relation.relname AS table_name,
    con.conname AS constraint_name,
    con.contype,
    con.convalidated,
    pg_catalog.pg_get_constraintdef(con.oid, true) AS definition
  FROM pg_catalog.pg_constraint AS con
  JOIN pg_catalog.pg_class AS relation ON relation.oid = con.conrelid
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
      'customer', 'sales', 'salesdetail', 'product', 'pricehist', 'payment',
      'storefront_customer_identity', 'storefront_checkout_requests',
      'storefront_guest_customer_identity', 'storefront_guest_checkout_requests',
      'storefront_guest_order_lookup_limits'
    )
),
constraint_inventory_check AS (
  SELECT
    'Base'::text AS migration,
    'Constraint inventory'::text AS category,
    'All existing constraints on affected tables'::text AS requirement,
    'REVIEW'::text AS status,
    'Primary/unique keys, storefront FKs, and named CHECK constraints match migration definitions'::text AS expected,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'table', schema_name || '.' || table_name,
          'name', constraint_name,
          'type', contype,
          'validated', convalidated,
          'definition', definition
        )
        ORDER BY schema_name, table_name, constraint_name
      )::text,
      'none'
    ) AS actual
  FROM constraint_inventory
),
index_inventory AS (
  SELECT
    namespace.nspname AS schema_name,
    relation.relname AS table_name,
    index_relation.relname AS index_name,
    index_info.indisunique,
    index_info.indisvalid,
    index_info.indisready,
    pg_catalog.pg_get_indexdef(index_relation.oid) AS definition
  FROM pg_catalog.pg_index AS index_info
  JOIN pg_catalog.pg_class AS relation ON relation.oid = index_info.indrelid
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
  JOIN pg_catalog.pg_class AS index_relation ON index_relation.oid = index_info.indexrelid
  WHERE namespace.nspname = 'public'
    AND relation.relname IN (
      'customer', 'sales', 'salesdetail', 'product', 'pricehist', 'payment',
      'storefront_customer_identity', 'storefront_checkout_requests',
      'storefront_guest_customer_identity', 'storefront_guest_checkout_requests',
      'storefront_guest_order_lookup_limits'
    )
),
index_inventory_check AS (
  SELECT
    'Base'::text AS migration,
    'Index inventory'::text AS category,
    'Indexes on affected tables'::text AS requirement,
    CASE
      WHEN bool_or(NOT indisvalid OR NOT indisready) THEN 'FAIL'
      WHEN count(*) = 0 THEN 'REVIEW'
      ELSE 'PASS'
    END AS status,
    'Primary/unique constraints have valid backing indexes; inspect all listed indexes for conflicts'::text AS expected,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'table', schema_name || '.' || table_name,
          'name', index_name,
          'unique', indisunique,
          'valid', indisvalid,
          'ready', indisready,
          'definition', definition
        )
        ORDER BY schema_name, table_name, index_name
      )::text,
      'none'
    ) AS actual
  FROM index_inventory
),
expected_indexes(migration, schema_name, table_name, index_name, column_names) AS (
  VALUES
    ('Guest', 'public', 'storefront_guest_order_lookup_limits',
      'storefront_guest_order_lookup_limits_window_idx', ARRAY['window_started_at']::text[])
),
required_index_facts AS (
  SELECT
    expected.*,
    table_relation.oid IS NOT NULL AS table_present,
    index_relation.oid IS NOT NULL AS index_present,
    index_relation.relkind AS index_relkind,
    index_info.indrelid = table_relation.oid AS attached_to_expected_table,
    index_info.indisvalid,
    index_info.indisready,
    index_info.indisunique,
    access_method.amname AS access_method,
    ARRAY(
      SELECT attribute.attname::text
      FROM unnest(index_info.indkey) WITH ORDINALITY AS index_column(attnum, ordinal)
      JOIN pg_catalog.pg_attribute AS attribute
        ON attribute.attrelid = index_info.indrelid
       AND attribute.attnum = index_column.attnum
      WHERE index_column.ordinal <= index_info.indnkeyatts
      ORDER BY index_column.ordinal
    ) AS actual_column_names
  FROM expected_indexes AS expected
  LEFT JOIN pg_catalog.pg_class AS table_relation
    ON table_relation.oid = pg_catalog.to_regclass(
      pg_catalog.format('%I.%I', expected.schema_name, expected.table_name)
    )
  LEFT JOIN pg_catalog.pg_class AS index_relation
    ON index_relation.relnamespace = pg_catalog.to_regnamespace(expected.schema_name)
   AND index_relation.relname = expected.index_name
  LEFT JOIN pg_catalog.pg_index AS index_info
    ON index_info.indexrelid = index_relation.oid
  LEFT JOIN pg_catalog.pg_am AS access_method
    ON access_method.oid = index_relation.relam
),
required_index_checks AS (
  SELECT
    migration,
    'Required indexes'::text AS category,
    schema_name || '.' || index_name AS requirement,
    CASE
      WHEN NOT table_present THEN 'PASS'
      WHEN NOT index_present THEN 'PASS'
      WHEN index_relkind IS DISTINCT FROM 'i'
        OR attached_to_expected_table IS DISTINCT FROM true
        OR NOT indisvalid
        OR NOT indisready
        OR indisunique
        OR access_method <> 'btree'
        OR actual_column_names IS DISTINCT FROM column_names THEN 'FAIL'
      ELSE 'PASS'
    END AS status,
    'B-tree index on ' || schema_name || '.' || table_name || '('
      || array_to_string(column_names, ',') || '); created if absent' AS expected,
    CASE
      WHEN NOT table_present THEN 'table absent; created by migration'
      WHEN NOT index_present THEN 'index absent; migration creates it'
      WHEN index_relkind IS DISTINCT FROM 'i' THEN 'name occupied by a non-index object'
      ELSE 'attached=' || COALESCE(attached_to_expected_table::text, 'false')
        || '; valid=' || COALESCE(indisvalid::text, 'false')
        || '; ready=' || COALESCE(indisready::text, 'false')
        || '; unique=' || COALESCE(indisunique::text, 'false')
        || '; access_method=' || COALESCE(access_method, '<unknown>')
        || '; columns=' || COALESCE(array_to_string(actual_column_names, ','), '<unknown>')
    END AS actual
  FROM required_index_facts
),
acl_inventory AS (
  SELECT
    'table'::text AS object_kind,
    namespace.nspname AS object_schema,
    relation.relname AS object_name,
    CASE WHEN privilege.grantee = 0 THEN 'PUBLIC'
      ELSE pg_catalog.pg_get_userbyid(privilege.grantee) END AS grantee,
    privilege.privilege_type,
    privilege.is_grantable
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
  CROSS JOIN LATERAL pg_catalog.aclexplode(
    COALESCE(relation.relacl, pg_catalog.acldefault('r', relation.relowner))
  ) AS privilege
  WHERE relation.relkind IN ('r', 'p')
    AND namespace.nspname = 'public'
    AND relation.relname IN (
      'customer', 'sales', 'salesdetail', 'product', 'pricehist', 'payment',
      'storefront_customer_identity', 'storefront_checkout_requests',
      'storefront_guest_customer_identity', 'storefront_guest_checkout_requests',
      'storefront_guest_order_lookup_limits'
    )
  UNION ALL
  SELECT
    'column',
    table_schema,
    table_name || '.' || column_name,
    grantee,
    privilege_type,
    is_grantable = 'YES' AS is_grantable
  FROM information_schema.column_privileges
  WHERE table_schema = 'public'
    AND table_name IN (
      'customer', 'sales', 'salesdetail', 'product', 'pricehist', 'payment',
      'storefront_customer_identity', 'storefront_checkout_requests',
      'storefront_guest_customer_identity', 'storefront_guest_checkout_requests',
      'storefront_guest_order_lookup_limits'
    )
  UNION ALL
  SELECT
    'sequence',
    namespace.nspname,
    relation.relname,
    CASE WHEN privilege.grantee = 0 THEN 'PUBLIC'
      ELSE pg_catalog.pg_get_userbyid(privilege.grantee) END,
    privilege.privilege_type,
    privilege.is_grantable
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
  CROSS JOIN LATERAL pg_catalog.aclexplode(
    COALESCE(relation.relacl, pg_catalog.acldefault('S', relation.relowner))
  ) AS privilege
  WHERE relation.relkind = 'S'
    AND namespace.nspname = 'public'
    AND relation.relname IN ('storefront_customer_number_seq', 'storefront_transaction_number_seq')
  UNION ALL
  SELECT
    'function',
    namespace.nspname,
    proc.oid::regprocedure::text,
    CASE WHEN privilege.grantee = 0 THEN 'PUBLIC'
      ELSE pg_catalog.pg_get_userbyid(privilege.grantee) END,
    privilege.privilege_type,
    privilege.is_grantable
  FROM pg_catalog.pg_proc AS proc
  JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = proc.pronamespace
  CROSS JOIN LATERAL pg_catalog.aclexplode(
    COALESCE(proc.proacl, pg_catalog.acldefault('f', proc.proowner))
  ) AS privilege
  WHERE (namespace.nspname = 'public' AND pg_catalog.left(proc.proname, 11) = 'storefront_')
     OR (namespace.nspname = 'auth' AND proc.oid = pg_catalog.to_regprocedure('auth.uid()'))
     OR (
       namespace.nspname = 'extensions'
       AND proc.proname = 'digest'
       AND pg_catalog.pg_get_function_identity_arguments(proc.oid) = 'bytea, text'
     )
  UNION ALL
  SELECT
    'schema',
    namespace.nspname,
    namespace.nspname,
    CASE WHEN privilege.grantee = 0 THEN 'PUBLIC'
      ELSE pg_catalog.pg_get_userbyid(privilege.grantee) END,
    privilege.privilege_type,
    privilege.is_grantable
  FROM pg_catalog.pg_namespace AS namespace
  CROSS JOIN LATERAL pg_catalog.aclexplode(
    COALESCE(namespace.nspacl, pg_catalog.acldefault('n', namespace.nspowner))
  ) AS privilege
  WHERE namespace.nspname IN ('public', 'auth', 'extensions')
),
acl_inventory_check AS (
  SELECT
    'Base'::text AS migration,
    'Grants and privileges'::text AS category,
    'Table, column, sequence, function, and schema ACLs'::text AS requirement,
    'REVIEW'::text AS status,
    'Private tables: executor only; public product/price columns only; RPC grants match intended roles'::text AS expected,
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'kind', object_kind,
          'schema', object_schema,
          'object', object_name,
          'grantee', grantee,
          'privilege', privilege_type,
          'grantable', is_grantable
        )
        ORDER BY object_kind, object_schema, object_name, grantee, privilege_type
      )::text,
      'none'
    ) AS actual
  FROM acl_inventory
),
history_table AS (
  SELECT
    pg_catalog.to_regclass('supabase_migrations.schema_migrations') IS NOT NULL AS present,
    CASE
      WHEN pg_catalog.to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL::xml
      ELSE pg_catalog.query_to_xml(
        'SELECT to_jsonb(m)->>''version'' AS version, '
        || 'to_jsonb(m)->>''name'' AS name '
        || 'FROM supabase_migrations.schema_migrations AS m '
        || 'WHERE to_jsonb(m)->>''version'' IN '
        || '(''20261208000000'', ''20261209000000'') '
        || 'ORDER BY to_jsonb(m)->>''version''',
        true,
        false,
        ''
      )
    END AS history_xml
),
history_versions AS (
  SELECT version_node::text AS version
  FROM history_table
  CROSS JOIN LATERAL unnest(
    pg_catalog.xpath('//*[local-name()="version"]/text()', history_xml)
  ) AS parsed(version_node)
),
history_checks AS (
  SELECT
    migration.migration,
    'Migration history'::text AS category,
    migration.version || ' ledger entry' AS requirement,
    CASE
      WHEN NOT history_table.present THEN 'REVIEW'
      WHEN EXISTS (SELECT 1 FROM history_versions WHERE version = migration.version) THEN 'PASS'
      ELSE 'REVIEW'
    END AS status,
    'Version is recorded if already applied; otherwise target objects must be absent and application must follow base-before-guest order'::text AS expected,
    CASE
      WHEN NOT history_table.present THEN 'standard migration history table absent or not visible'
      WHEN EXISTS (SELECT 1 FROM history_versions WHERE version = migration.version) THEN 'recorded as applied'
      ELSE 'not recorded as applied'
    END AS actual
  FROM (VALUES
    ('Base'::text, '20261208000000'::text),
    ('Guest'::text, '20261209000000'::text)
  ) AS migration(migration, version)
  CROSS JOIN history_table
),
base_prerequisite_check AS (
  SELECT
    'Guest'::text AS migration,
    'Migration order'::text AS category,
    'Base storefront migration prerequisites'::text AS requirement,
    CASE WHEN
      EXISTS (
        SELECT 1 FROM role_facts
        WHERE role_name = 'hope_storefront_executor'
          AND present AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcanlogin AND NOT rolinherit
      )
      AND (SELECT count(*) FROM object_facts
        WHERE migration = 'Base'
          AND object_name IN (
            'storefront_customer_identity', 'storefront_checkout_requests',
            'storefront_customer_number_seq', 'storefront_transaction_number_seq'
          )
          AND present AND actual_kind = expected_kind) = 4
      AND (SELECT count(*) FROM function_facts
        WHERE migration = 'Base'
          AND function_name IN ('storefront_current_verified_email', 'storefront_order_data')
          AND present AND actual_return_type = return_type) = 2
      AND (SELECT count(*) FROM column_facts
        WHERE migration = 'Base'
          AND ((table_name = 'sales' AND column_name = 'payterm')
            OR (table_name = 'salesdetail' AND column_name = 'unitprice'))
          AND type_matches) = 2
      THEN 'PASS' ELSE 'FAIL'
    END AS status,
    'Apply and verify the base migration before the guest migration'::text AS expected,
    CASE WHEN
      EXISTS (
        SELECT 1 FROM role_facts
        WHERE role_name = 'hope_storefront_executor'
          AND present AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcanlogin AND NOT rolinherit
      )
      AND (SELECT count(*) FROM object_facts
        WHERE migration = 'Base'
          AND object_name IN (
            'storefront_customer_identity', 'storefront_checkout_requests',
            'storefront_customer_number_seq', 'storefront_transaction_number_seq'
          )
          AND present AND actual_kind = expected_kind) = 4
      AND (SELECT count(*) FROM function_facts
        WHERE migration = 'Base'
          AND function_name IN ('storefront_current_verified_email', 'storefront_order_data')
          AND present AND actual_return_type = return_type) = 2
      AND (SELECT count(*) FROM column_facts
        WHERE migration = 'Base'
          AND ((table_name = 'sales' AND column_name = 'payterm')
            OR (table_name = 'salesdetail' AND column_name = 'unitprice'))
          AND type_matches) = 2
      THEN 'base prerequisites present' ELSE 'base role/table/sequence/function/column prerequisites are missing or incompatible' END AS actual
),
static_checks AS (
  SELECT * FROM expected_checks
  UNION ALL
  SELECT * FROM extension_checks
  UNION ALL
  SELECT * FROM dependency_checks
),
checks AS (
  SELECT * FROM object_checks
  UNION ALL SELECT * FROM column_checks
  UNION ALL SELECT * FROM extra_column_check
  UNION ALL SELECT * FROM sequence_checks
  UNION ALL SELECT * FROM key_checks
  UNION ALL SELECT * FROM foreign_key_checks
  UNION ALL SELECT * FROM named_check_checks
  UNION ALL SELECT * FROM function_checks
  UNION ALL SELECT * FROM extra_function_check
  UNION ALL SELECT * FROM policy_checks
  UNION ALL SELECT * FROM policy_inventory_check
  UNION ALL SELECT * FROM rls_checks
  UNION ALL SELECT * FROM role_checks
  UNION ALL SELECT * FROM executor_membership_check
  UNION ALL SELECT * FROM static_checks
  UNION ALL SELECT * FROM constraint_inventory_check
  UNION ALL SELECT * FROM index_inventory_check
  UNION ALL SELECT * FROM required_index_checks
  UNION ALL SELECT * FROM acl_inventory_check
  UNION ALL SELECT * FROM history_checks
  UNION ALL SELECT * FROM base_prerequisite_check
),
readiness AS (
  SELECT
    migration,
    CASE
      WHEN count(*) FILTER (WHERE status = 'FAIL') > 0 THEN 'FAIL'
      WHEN count(*) FILTER (WHERE status = 'REVIEW') > 0 THEN 'REVIEW'
      ELSE 'PASS'
    END AS status,
    count(*) FILTER (WHERE status = 'FAIL') AS fail_count,
    count(*) FILTER (WHERE status = 'REVIEW') AS review_count
  FROM checks
  GROUP BY migration
)
SELECT
  migration,
  category,
  requirement,
  status,
  expected,
  actual
FROM checks
UNION ALL
SELECT
  migration,
  'FINAL READINESS' AS category,
  migration || ' migration readiness' AS requirement,
  status,
  'PASS = ready; REVIEW = review flagged details; FAIL = do not apply' AS expected,
  'fail checks=' || fail_count::text || '; review checks=' || review_count::text AS actual
FROM readiness
ORDER BY migration, category, requirement;
