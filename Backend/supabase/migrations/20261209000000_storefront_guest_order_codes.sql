BEGIN;

DO $$
BEGIN
  IF pg_catalog.to_regrole('hope_storefront_executor') IS NULL
     OR pg_catalog.to_regclass('public.storefront_customer_identity') IS NULL
     OR pg_catalog.to_regclass('public.storefront_customer_number_seq') IS NULL
     OR pg_catalog.to_regclass('public.storefront_transaction_number_seq') IS NULL THEN
    RAISE EXCEPTION 'Apply and verify 20261208000000_storefront_orders.sql before this migration.';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = 'hope_storefront_executor'
      AND NOT rolsuper
      AND NOT rolbypassrls
      AND NOT rolcanlogin
      AND NOT rolinherit
      AND NOT rolcreatedb
      AND NOT rolcreaterole
      AND NOT rolreplication
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_auth_members AS membership
    JOIN pg_catalog.pg_roles AS executor
      ON executor.oid = membership.roleid
    JOIN pg_catalog.pg_roles AS member
      ON member.oid = membership.member
    WHERE executor.rolname = 'hope_storefront_executor'
      AND NOT (
        member.rolname = current_user
        AND (membership.admin_option OR membership.set_option)
        AND (member.rolsuper OR (member.rolcreaterole AND member.rolbypassrls))
      )
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.pg_auth_members AS membership
    JOIN pg_catalog.pg_roles AS executor
      ON executor.oid = membership.member
    WHERE executor.rolname = 'hope_storefront_executor'
  ) OR NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_auth_members AS membership
    JOIN pg_catalog.pg_roles AS executor
      ON executor.oid = membership.roleid
    JOIN pg_catalog.pg_roles AS member
      ON member.oid = membership.member
    WHERE executor.rolname = 'hope_storefront_executor'
      AND member.rolname = current_user
      AND membership.set_option
      AND (member.rolsuper OR (member.rolcreaterole AND member.rolbypassrls))
  ) THEN
    RAISE EXCEPTION 'hope_storefront_executor is missing or has unsafe attributes or memberships.';
  END IF;
  IF pg_catalog.has_schema_privilege('hope_storefront_executor', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'hope_storefront_executor has an unexpected lingering CREATE privilege on schema public.';
  END IF;
  IF pg_catalog.to_regprocedure('public.storefront_current_verified_email()') IS NULL
     OR pg_catalog.to_regprocedure('public.storefront_current_user_id()') IS NULL
     OR pg_catalog.to_regprocedure('public.storefront_order_data(character varying)') IS NULL
     OR pg_catalog.to_regprocedure('public.storefront_order_history(integer, integer)') IS NULL THEN
    RAISE EXCEPTION 'The base storefront RPCs are missing; apply the base migration first.';
  END IF;
  IF NOT pg_catalog.pg_has_role(current_user, 'pg_database_owner', 'SET')
     OR NOT EXISTS (
       SELECT 1
       FROM pg_catalog.pg_namespace
       WHERE nspname = 'public'
         AND pg_catalog.pg_get_userbyid(nspowner) = 'pg_database_owner'
     ) THEN
    RAISE EXCEPTION 'The migration role cannot temporarily grant storefront function ownership in schema public.';
  END IF;
END;
$$;
-- Required only while transferring public-schema RPC ownership.
SET ROLE pg_database_owner;
GRANT CREATE ON SCHEMA public TO hope_storefront_executor;
RESET ROLE;

CREATE TABLE IF NOT EXISTS public.storefront_guest_customer_identity (
  auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  custno character varying(5) NOT NULL UNIQUE REFERENCES public.customer(custno) ON DELETE RESTRICT,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.storefront_guest_checkout_requests (
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  idempotency_key uuid NOT NULL,
  payload_hash character(64) NOT NULL,
  access_code_hash character(64) NOT NULL,
  transno character varying(8) NOT NULL UNIQUE REFERENCES public.sales(transno) ON DELETE RESTRICT,
  custno character varying(5) NOT NULL REFERENCES public.customer(custno) ON DELETE RESTRICT,
  contact_email character varying(254) NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (auth_user_id, idempotency_key),
  CONSTRAINT storefront_guest_checkout_hashes_ck
    CHECK (
      payload_hash ~ '^[0-9a-f]{64}$'
      AND access_code_hash ~ '^[0-9a-f]{64}$'
    ),
  CONSTRAINT storefront_guest_checkout_email_ck
    CHECK (
      contact_email = pg_catalog.lower(pg_catalog.btrim(contact_email))
      AND pg_catalog.char_length(contact_email) <= 254
      AND contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    )
);

REVOKE ALL ON TABLE public.storefront_guest_customer_identity FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.storefront_guest_checkout_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.storefront_guest_customer_identity TO hope_storefront_executor;
GRANT SELECT, INSERT ON TABLE public.storefront_guest_checkout_requests TO hope_storefront_executor;

ALTER TABLE public.storefront_guest_customer_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_guest_checkout_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS storefront_guest_customer_identity_select_own
  ON public.storefront_guest_customer_identity;
CREATE POLICY storefront_guest_customer_identity_select_own
  ON public.storefront_guest_customer_identity
  FOR SELECT TO hope_storefront_executor
  USING (auth_user_id = public.storefront_current_user_id());

DROP POLICY IF EXISTS storefront_guest_customer_identity_insert_own
  ON public.storefront_guest_customer_identity;
CREATE POLICY storefront_guest_customer_identity_insert_own
  ON public.storefront_guest_customer_identity
  FOR INSERT TO hope_storefront_executor
  WITH CHECK (
    auth_user_id = public.storefront_current_user_id()
    AND current_setting('hope.storefront_guest_checkout_user', true) = public.storefront_current_user_id()::text
  );

DROP POLICY IF EXISTS storefront_guest_customer_identity_update_own
  ON public.storefront_guest_customer_identity;
CREATE POLICY storefront_guest_customer_identity_update_own
  ON public.storefront_guest_customer_identity
  FOR UPDATE TO hope_storefront_executor
  USING (auth_user_id = public.storefront_current_user_id())
  WITH CHECK (
    auth_user_id = public.storefront_current_user_id()
    AND current_setting('hope.storefront_guest_checkout_user', true) = public.storefront_current_user_id()::text
  );

DROP POLICY IF EXISTS storefront_guest_checkout_select_own
  ON public.storefront_guest_checkout_requests;
CREATE POLICY storefront_guest_checkout_select_own
  ON public.storefront_guest_checkout_requests
  FOR SELECT TO hope_storefront_executor
  USING (
    auth_user_id = public.storefront_current_user_id()
    OR transno = current_setting('hope.storefront_guest_lookup_transno', true)
  );

DROP POLICY IF EXISTS storefront_guest_checkout_insert_own
  ON public.storefront_guest_checkout_requests;
CREATE POLICY storefront_guest_checkout_insert_own
  ON public.storefront_guest_checkout_requests
  FOR INSERT TO hope_storefront_executor
  WITH CHECK (
    auth_user_id = public.storefront_current_user_id()
    AND current_setting('hope.storefront_guest_checkout_user', true) = public.storefront_current_user_id()::text
  );

DROP POLICY IF EXISTS storefront_executor_guest_customer_select
  ON public.customer;
CREATE POLICY storefront_executor_guest_customer_select
  ON public.customer
  FOR SELECT TO hope_storefront_executor
  USING (
    EXISTS (
      SELECT 1
      FROM public.storefront_guest_customer_identity AS identity
      WHERE identity.custno = customer.custno
        AND identity.auth_user_id = public.storefront_current_user_id()
    )
    OR EXISTS (
      SELECT 1
      FROM public.storefront_guest_checkout_requests AS request
      WHERE request.custno = customer.custno
        AND request.transno = current_setting('hope.storefront_guest_lookup_transno', true)
    )
  );

DROP POLICY IF EXISTS storefront_executor_guest_customer_insert
  ON public.customer;
CREATE POLICY storefront_executor_guest_customer_insert
  ON public.customer
  FOR INSERT TO hope_storefront_executor
  WITH CHECK (
    current_setting('hope.storefront_customer_insert', true) = public.storefront_current_user_id()::text
    AND current_setting('hope.storefront_guest_checkout_user', true) = public.storefront_current_user_id()::text
    AND NOT is_deleted
    AND payterm IN ('COD', '30D', '45D')
  );

DROP POLICY IF EXISTS storefront_executor_guest_sales_select
  ON public.sales;
CREATE POLICY storefront_executor_guest_sales_select
  ON public.sales
  FOR SELECT TO hope_storefront_executor
  USING (
    EXISTS (
      SELECT 1
      FROM public.storefront_guest_customer_identity AS identity
      WHERE identity.custno = sales.custno
        AND identity.auth_user_id = public.storefront_current_user_id()
    )
    OR sales.transno = current_setting('hope.storefront_guest_lookup_transno', true)
  );

DROP POLICY IF EXISTS storefront_executor_guest_sales_insert
  ON public.sales;
CREATE POLICY storefront_executor_guest_sales_insert
  ON public.sales
  FOR INSERT TO hope_storefront_executor
  WITH CHECK (
    current_setting('hope.storefront_checkout_user', true) = public.storefront_current_user_id()::text
    AND current_setting('hope.storefront_guest_checkout_user', true) = public.storefront_current_user_id()::text
    AND empno IS NULL
    AND salesdate = (pg_catalog.now() AT TIME ZONE 'Asia/Manila')::date
    AND payterm IN ('COD', '30D', '45D')
    AND is_deleted = false
    AND EXISTS (
      SELECT 1
      FROM public.storefront_guest_customer_identity AS identity
      WHERE identity.custno = sales.custno
        AND identity.auth_user_id = public.storefront_current_user_id()
    )
  );

CREATE OR REPLACE FUNCTION public.storefront_guest_order_data(p_transno character varying)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
SET row_security = on
AS $$
  WITH order_record AS (
    SELECT
      sale.transno,
      sale.salesdate,
      sale.payterm,
      request.custno,
      customer.custname,
      customer.address,
      request.contact_email
    FROM public.sales AS sale
    JOIN public.storefront_guest_checkout_requests AS request
      ON request.transno = sale.transno
     AND (
       request.auth_user_id = public.storefront_current_user_id()
       OR request.transno = current_setting('hope.storefront_guest_lookup_transno', true)
     )
    JOIN public.customer AS customer ON customer.custno = request.custno
    WHERE sale.transno = p_transno
      AND NOT sale.is_deleted
  ),
  line_data AS (
    SELECT
      order_record.transno,
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'code', detail.prodcode,
          'name', product.description,
          'quantity', detail.quantity::text,
          'unitPrice', detail.unitprice::text,
          'lineTotal', CASE
            WHEN detail.unitprice IS NULL THEN NULL
            ELSE (detail.quantity * detail.unitprice)::text
          END
        )
        ORDER BY detail.prodcode
      ) FILTER (WHERE detail.prodcode IS NOT NULL) AS items,
      pg_catalog.count(detail.prodcode) AS item_count,
      pg_catalog.count(detail.quantity) AS quantity_item_count,
      pg_catalog.count(detail.unitprice) AS priced_item_count,
      pg_catalog.sum(detail.quantity * detail.unitprice) AS order_total
    FROM order_record
    LEFT JOIN public.salesdetail AS detail
      ON detail.transno = order_record.transno
     AND NOT detail.is_deleted
    LEFT JOIN public.product AS product
      ON product.prodcode = detail.prodcode
    GROUP BY order_record.transno
  ),
  payment_data AS (
    SELECT
      order_record.transno,
      pg_catalog.count(payment.orno) AS payment_count,
      pg_catalog.count(payment.amount) AS amount_count,
      pg_catalog.sum(payment.amount) AS amount_paid
    FROM order_record
    LEFT JOIN public.payment AS payment
      ON payment.transno = order_record.transno
     AND NOT payment.is_deleted
    GROUP BY order_record.transno
  )
  SELECT pg_catalog.jsonb_build_object(
    'transactionNo', order_record.transno,
    'salesDate', order_record.salesdate,
    'customer', pg_catalog.jsonb_build_object(
      'customerNo', order_record.custno,
      'name', order_record.custname,
      'address', order_record.address,
      'email', order_record.contact_email
    ),
    'paymentTerm', order_record.payterm,
    'items', COALESCE(line_data.items, '[]'::jsonb),
    'total', CASE
      WHEN line_data.item_count > 0
       AND line_data.item_count = line_data.quantity_item_count
       AND line_data.item_count = line_data.priced_item_count
      THEN line_data.order_total::text
      ELSE NULL
    END,
    'amountPaid', CASE
      WHEN payment_data.payment_count = payment_data.amount_count
      THEN COALESCE(payment_data.amount_paid, 0)::text
      ELSE NULL
    END,
    'paymentStatus', CASE
      WHEN payment_data.payment_count > payment_data.amount_count THEN 'Payment amount unavailable'
      WHEN payment_data.payment_count = 0 THEN 'No payment record'
      ELSE 'Payment record exists'
    END
  )
  FROM order_record
  JOIN line_data ON line_data.transno = order_record.transno
  JOIN payment_data ON payment_data.transno = order_record.transno
$$;
REVOKE ALL ON FUNCTION public.storefront_guest_order_data(character varying) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_guest_order_data(character varying) TO hope_storefront_executor;
ALTER FUNCTION public.storefront_guest_order_data(character varying) OWNER TO hope_storefront_executor;

CREATE OR REPLACE FUNCTION public.storefront_guest_checkout(
  p_customer_name text,
  p_address text,
  p_contact_email text,
  p_payterm text,
  p_items jsonb,
  p_idempotency_key uuid,
  p_terms_acknowledged boolean,
  p_order_access_code text
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
SET row_security = on
AS $$
DECLARE
  user_id uuid;
  customer_name text;
  customer_address text;
  contact_email_value text;
  access_code text;
  customer_no character varying(5);
  transaction_no character varying(8);
  saved_hash character(64);
  saved_code_hash character(64);
  saved_transaction character varying(8);
  request_hash character(64);
  order_code_hash character(64);
  normalized_items jsonb;
  item jsonb;
  item_code text;
  item_quantity integer;
  item_name text;
  item_price numeric(10,2);
  customer_payterm character varying(3);
  next_number bigint;
BEGIN
  user_id := public.storefront_current_user_id();
  IF user_id IS NULL THEN
    RAISE EXCEPTION 'A guest checkout session is required.'
      USING ERRCODE = '42501';
  END IF;
  PERFORM pg_catalog.set_config('hope.storefront_guest_checkout_user', user_id::text, true);
  PERFORM pg_catalog.set_config('hope.storefront_checkout_user', user_id::text, true);

  customer_name := pg_catalog.btrim(COALESCE(p_customer_name, ''));
  customer_address := pg_catalog.btrim(COALESCE(p_address, ''));
  contact_email_value := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_contact_email, '')));
  access_code := pg_catalog.upper(
    pg_catalog.regexp_replace(COALESCE(p_order_access_code, ''), '[[:space:]-]', '', 'g')
  );
  IF pg_catalog.char_length(customer_name) < 2 OR pg_catalog.char_length(customer_name) > 20 THEN
    RAISE EXCEPTION 'Enter a customer name between 2 and 20 characters.'
      USING ERRCODE = '22023';
  END IF;
  IF customer_address = '' OR pg_catalog.char_length(customer_address) > 50 THEN
    RAISE EXCEPTION 'Enter an address between 1 and 50 characters.'
      USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.char_length(contact_email_value) > 254
     OR contact_email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Enter a valid contact email address.'
      USING ERRCODE = '22023';
  END IF;
  IF access_code !~ '^[A-F0-9]{32}$' THEN
    RAISE EXCEPTION 'A secure order access code is required.'
      USING ERRCODE = '22023';
  END IF;
  IF p_payterm IS NULL OR p_payterm NOT IN ('COD', '30D', '45D') THEN
    RAISE EXCEPTION 'Choose COD, 30D, or 45D payment terms.'
      USING ERRCODE = '22023';
  END IF;
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'A checkout request key is required.'
      USING ERRCODE = '22023';
  END IF;
  IF p_terms_acknowledged IS NOT TRUE THEN
    RAISE EXCEPTION 'Read and acknowledge the test transaction terms before checkout.'
      USING ERRCODE = '22023';
  END IF;
  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) <> 'array'
     OR pg_catalog.jsonb_array_length(p_items) < 1
     OR pg_catalog.jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'Choose between 1 and 100 products.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_items) AS entry(value)
    WHERE CASE
      WHEN pg_catalog.jsonb_typeof(entry.value) <> 'object' THEN true
      ELSE NOT (entry.value ? 'code')
        OR NOT (entry.value ? 'quantity')
        OR (SELECT pg_catalog.count(*) FROM pg_catalog.jsonb_object_keys(entry.value)) <> 2
    END
  ) THEN
    RAISE EXCEPTION 'Each cart item must contain only a product code and quantity.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_items) AS entry(value)
    WHERE entry.value ->> 'code' !~ '^[A-Za-z0-9]{1,6}$'
       OR entry.value ->> 'quantity' !~ '^[1-9][0-9]{0,7}$'
  ) THEN
    RAISE EXCEPTION 'A cart item has an invalid code or whole-number quantity.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_items) AS entry(value)
    GROUP BY pg_catalog.upper(pg_catalog.btrim(entry.value ->> 'code'))
    HAVING pg_catalog.count(*) > 1
  ) THEN
    RAISE EXCEPTION 'A product may appear only once in the cart.'
      USING ERRCODE = '22023';
  END IF;

  SELECT pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'code', pg_catalog.upper(pg_catalog.btrim(entry.value ->> 'code')),
      'quantity', (entry.value ->> 'quantity')::integer
    )
    ORDER BY pg_catalog.upper(pg_catalog.btrim(entry.value ->> 'code'))
  )
  INTO normalized_items
  FROM pg_catalog.jsonb_array_elements(p_items) AS entry(value);

  request_hash := pg_catalog.encode(
    extensions.digest(
      pg_catalog.convert_to(
        pg_catalog.jsonb_build_object(
          'customerName', customer_name,
          'address', customer_address,
          'contactEmail', contact_email_value,
          'paymentTerm', p_payterm,
          'items', normalized_items
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );
  order_code_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(access_code, 'UTF8'), 'sha256'),
    'hex'
  );

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(user_id::text || ':' || p_idempotency_key::text, 0)
  );
  SELECT request.payload_hash, request.access_code_hash, request.transno
  INTO saved_hash, saved_code_hash, saved_transaction
  FROM public.storefront_guest_checkout_requests AS request
  WHERE request.auth_user_id = user_id
    AND request.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF saved_hash <> request_hash OR saved_code_hash <> order_code_hash THEN
      RAISE EXCEPTION 'This checkout key was already used. Retry the original request or start a new checkout.'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN public.storefront_guest_order_data(saved_transaction);
  END IF;

  SELECT identity.custno, customer.custname, customer.address, customer.payterm
  INTO customer_no, item_name, customer_address, customer_payterm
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
  ELSE
    next_number := pg_catalog.nextval('public.storefront_customer_number_seq'::regclass);
    IF next_number > 9999 THEN
      RAISE EXCEPTION 'No customer numbers remain for new storefront accounts.'
        USING ERRCODE = '22023';
    END IF;
    customer_no := ('C' || pg_catalog.lpad(next_number::text, 4, '0'))::character varying(5);
    PERFORM pg_catalog.set_config('hope.storefront_customer_insert', user_id::text, true);
    INSERT INTO public.customer (custno, custname, address, payterm, is_deleted)
    VALUES (customer_no, customer_name, customer_address, p_payterm, false);
    INSERT INTO public.storefront_guest_customer_identity (auth_user_id, custno)
    VALUES (user_id, customer_no);
  END IF;

  next_number := pg_catalog.nextval('public.storefront_transaction_number_seq'::regclass);
  IF next_number > 999999 THEN
    RAISE EXCEPTION 'No transaction numbers remain for storefront orders.'
      USING ERRCODE = '22023';
  END IF;
  transaction_no := ('HM' || pg_catalog.lpad(next_number::text, 6, '0'))::character varying(8);
  INSERT INTO public.sales (transno, salesdate, custno, empno, is_deleted, payterm)
  VALUES (
    transaction_no,
    (pg_catalog.now() AT TIME ZONE 'Asia/Manila')::date,
    customer_no,
    NULL,
    false,
    p_payterm
  );

  FOR item IN SELECT entry.value FROM pg_catalog.jsonb_array_elements(normalized_items) AS entry(value)
  LOOP
    item_code := item ->> 'code';
    item_quantity := (item ->> 'quantity')::integer;
    SELECT product.description, price.unitprice
    INTO item_name, item_price
    FROM public.product AS product
    JOIN LATERAL (
      SELECT history.unitprice
      FROM public.pricehist AS history
      WHERE history.prodcode = product.prodcode
        AND NOT history.is_deleted
        AND history.effdate <= (pg_catalog.now() AT TIME ZONE 'Asia/Manila')::date
      ORDER BY history.effdate DESC
      LIMIT 1
    ) AS price ON true
    WHERE product.prodcode = item_code
      AND NOT product.is_deleted;
    IF NOT FOUND OR item_price IS NULL OR item_price <= 0 THEN
      RAISE EXCEPTION 'Product % is inactive or has no valid current price.', item_code
        USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.salesdetail (transno, prodcode, quantity, is_deleted, unitprice)
    VALUES (transaction_no, item_code, item_quantity, false, item_price);
  END LOOP;

  INSERT INTO public.storefront_guest_checkout_requests (
    auth_user_id,
    idempotency_key,
    payload_hash,
    access_code_hash,
    transno,
    custno,
    contact_email
  )
  VALUES (
    user_id,
    p_idempotency_key,
    request_hash,
    order_code_hash,
    transaction_no,
    customer_no,
    contact_email_value
  );

  RETURN public.storefront_guest_order_data(transaction_no);
END;
$$;
REVOKE ALL ON FUNCTION public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)
  TO authenticated;
ALTER FUNCTION public.storefront_guest_checkout(text, text, text, text, jsonb, uuid, boolean, text)
  OWNER TO hope_storefront_executor;

CREATE TABLE IF NOT EXISTS public.storefront_guest_order_lookup_limits (
  bucket_key text PRIMARY KEY CHECK (bucket_key ~ '^[0-9a-f]{64}$'),
  window_started_at timestamp with time zone NOT NULL,
  attempt_count integer NOT NULL CHECK (attempt_count BETWEEN 1 AND 20)
);
CREATE INDEX IF NOT EXISTS storefront_guest_order_lookup_limits_window_idx
  ON public.storefront_guest_order_lookup_limits (window_started_at);

REVOKE ALL ON TABLE public.storefront_guest_order_lookup_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.storefront_guest_order_lookup_limits TO hope_storefront_executor;
ALTER TABLE public.storefront_guest_order_lookup_limits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS storefront_guest_order_lookup_limits_executor
  ON public.storefront_guest_order_lookup_limits;
CREATE POLICY storefront_guest_order_lookup_limits_executor
  ON public.storefront_guest_order_lookup_limits
  FOR ALL TO hope_storefront_executor
  USING (true)
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.storefront_consume_guest_order_lookup_attempt(
  p_ip_key text,
  p_transaction_key text
)
RETURNS boolean
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
SET row_security = on
AS $$
DECLARE
  current_window timestamp with time zone;
  ip_allowed boolean := false;
  transaction_allowed boolean := true;
BEGIN
  IF p_ip_key !~ '^[0-9a-f]{64}$'
     OR (p_transaction_key IS NOT NULL AND p_transaction_key !~ '^[0-9a-f]{64}$') THEN
    RAISE EXCEPTION 'Invalid rate-limit key.' USING ERRCODE = '22023';
  END IF;

  current_window := pg_catalog.date_bin(
    '15 minutes'::interval,
    pg_catalog.statement_timestamp(),
    'epoch'::timestamp with time zone
  );
  DELETE FROM public.storefront_guest_order_lookup_limits
  WHERE window_started_at < current_window - '24 hours'::interval;

  INSERT INTO public.storefront_guest_order_lookup_limits AS limits (
    bucket_key, window_started_at, attempt_count
  )
  VALUES (p_ip_key, current_window, 1)
  ON CONFLICT (bucket_key) DO UPDATE
  SET window_started_at = EXCLUDED.window_started_at,
      attempt_count = CASE
        WHEN limits.window_started_at = EXCLUDED.window_started_at THEN limits.attempt_count + 1
        ELSE 1
      END
  WHERE limits.window_started_at <> EXCLUDED.window_started_at
     OR limits.attempt_count < 20
  RETURNING true INTO ip_allowed;

  IF NOT COALESCE(ip_allowed, false) THEN
    RETURN false;
  END IF;

  IF p_transaction_key IS NOT NULL THEN
    INSERT INTO public.storefront_guest_order_lookup_limits AS limits (
      bucket_key, window_started_at, attempt_count
    )
    VALUES (p_transaction_key, current_window, 1)
    ON CONFLICT (bucket_key) DO UPDATE
    SET window_started_at = EXCLUDED.window_started_at,
        attempt_count = CASE
          WHEN limits.window_started_at = EXCLUDED.window_started_at THEN limits.attempt_count + 1
          ELSE 1
        END
    WHERE limits.window_started_at <> EXCLUDED.window_started_at
       OR limits.attempt_count < 5
    RETURNING true INTO transaction_allowed;
  END IF;

  RETURN COALESCE(transaction_allowed, false);
END;
$$;
REVOKE ALL ON FUNCTION public.storefront_consume_guest_order_lookup_attempt(text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_consume_guest_order_lookup_attempt(text, text)
  TO service_role;
ALTER FUNCTION public.storefront_consume_guest_order_lookup_attempt(text, text)
  OWNER TO hope_storefront_executor;

CREATE OR REPLACE FUNCTION public.storefront_order_lookup(p_transno text, p_access_code text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
SET row_security = on
AS $$
DECLARE
  transaction_no character varying(8);
  access_code text;
  expected_hash character(64);
  supplied_hash character(64);
BEGIN
  transaction_no := pg_catalog.upper(pg_catalog.btrim(COALESCE(p_transno, '')));
  access_code := pg_catalog.upper(
    pg_catalog.regexp_replace(COALESCE(p_access_code, ''), '[[:space:]-]', '', 'g')
  );
  IF transaction_no !~ '^HM[0-9]{6}$' OR access_code !~ '^[A-F0-9]{32}$' THEN
    RAISE EXCEPTION 'The transaction number or access code is invalid.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.set_config('hope.storefront_guest_lookup_transno', transaction_no, true);
  SELECT request.access_code_hash
  INTO expected_hash
  FROM public.storefront_guest_checkout_requests AS request
  WHERE request.transno = transaction_no;
  supplied_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(access_code, 'UTF8'), 'sha256'),
    'hex'
  );
  IF NOT FOUND OR expected_hash <> supplied_hash THEN
    RAISE EXCEPTION 'The transaction number or access code is invalid.'
      USING ERRCODE = '42501';
  END IF;
  RETURN public.storefront_guest_order_data(transaction_no);
END;
$$;
REVOKE ALL ON FUNCTION public.storefront_order_lookup(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_order_lookup(text, text) TO service_role;
ALTER FUNCTION public.storefront_order_lookup(text, text) OWNER TO hope_storefront_executor;

SET ROLE pg_database_owner;
REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;
RESET ROLE;

COMMIT;
