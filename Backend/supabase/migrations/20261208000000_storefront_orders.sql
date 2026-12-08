BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'hope_storefront_executor') THEN
    CREATE ROLE hope_storefront_executor NOLOGIN NOINHERIT NOBYPASSRLS;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles
    WHERE rolname = 'hope_storefront_executor'
      AND (
        rolsuper OR rolbypassrls OR rolcanlogin OR rolinherit
        OR rolcreatedb OR rolcreaterole OR rolreplication
      )
  ) THEN
    RAISE EXCEPTION 'hope_storefront_executor exists with unsafe role attributes.';
  END IF;
  IF pg_catalog.has_schema_privilege('hope_storefront_executor', 'public', 'CREATE') THEN
    RAISE EXCEPTION 'hope_storefront_executor already has CREATE on schema public.';
  END IF;
  GRANT hope_storefront_executor TO CURRENT_USER WITH INHERIT FALSE;
  -- PostgreSQL grants the creating admin an ADMIN OPTION membership on a new role.
  IF EXISTS (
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
    RAISE EXCEPTION 'hope_storefront_executor has unsafe role memberships.';
  END IF;
END;
$$;
DO $$
BEGIN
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
GRANT USAGE ON SCHEMA extensions TO hope_storefront_executor;
GRANT EXECUTE ON FUNCTION extensions.digest(bytea, text) TO hope_storefront_executor;

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS payterm character varying(3);

ALTER TABLE public.salesdetail
  ADD COLUMN IF NOT EXISTS unitprice numeric(10,2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'sales_storefront_payterm_ck'
      AND conrelid = 'public.sales'::regclass
  ) THEN
    ALTER TABLE public.sales
      ADD CONSTRAINT sales_storefront_payterm_ck
      CHECK (payterm IS NULL OR payterm IN ('COD', '30D', '45D'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_constraint
    WHERE conname = 'salesdetail_unitprice_ck'
      AND conrelid = 'public.salesdetail'::regclass
  ) THEN
    ALTER TABLE public.salesdetail
      ADD CONSTRAINT salesdetail_unitprice_ck
      CHECK (unitprice IS NULL OR unitprice > 0);
  END IF;
END;
$$;

CREATE SEQUENCE IF NOT EXISTS public.storefront_customer_number_seq;
CREATE SEQUENCE IF NOT EXISTS public.storefront_transaction_number_seq;

CREATE OR REPLACE FUNCTION public.storefront_current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid()
$$;
ALTER FUNCTION public.storefront_current_user_id() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.storefront_current_user_id() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_current_user_id() TO hope_storefront_executor;

DO $$
DECLARE
  next_customer_number bigint;
  next_transaction_number bigint;
  existing_customer_last_value bigint;
  existing_transaction_last_value bigint;
BEGIN
  SELECT COALESCE(MAX(pg_catalog.substr(custno, 2)::bigint), 0) + 1
  INTO next_customer_number
  FROM public.customer
  WHERE custno ~ '^C[0-9]{4}$';
  IF next_customer_number > 9999 THEN
    RAISE EXCEPTION 'No customer numbers remain in the C0000-C9999 storefront range.';
  END IF;
  SELECT COALESCE(MAX(last_value), 0)
  INTO existing_customer_last_value
  FROM pg_catalog.pg_sequences
  WHERE schemaname = 'public'
    AND sequencename = 'storefront_customer_number_seq';
  IF existing_customer_last_value < next_customer_number THEN
    PERFORM pg_catalog.setval(
      'public.storefront_customer_number_seq'::regclass,
      next_customer_number,
      false
    );
  END IF;

  SELECT COALESCE(MAX(pg_catalog.substr(transno, 3)::bigint), 0) + 1
  INTO next_transaction_number
  FROM public.sales
  WHERE transno ~ '^HM[0-9]{6}$';
  IF next_transaction_number > 999999 THEN
    RAISE EXCEPTION 'No transaction numbers remain in the HM000001-HM999999 storefront range.';
  END IF;
  SELECT COALESCE(MAX(last_value), 0)
  INTO existing_transaction_last_value
  FROM pg_catalog.pg_sequences
  WHERE schemaname = 'public'
    AND sequencename = 'storefront_transaction_number_seq';
  IF existing_transaction_last_value < next_transaction_number THEN
    PERFORM pg_catalog.setval(
      'public.storefront_transaction_number_seq'::regclass,
      next_transaction_number,
      false
    );
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.storefront_customer_identity (
  auth_user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  custno character varying(5) NOT NULL UNIQUE REFERENCES public.customer(custno) ON DELETE RESTRICT,
  email character varying(254) NOT NULL UNIQUE,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT storefront_customer_identity_email_ck
    CHECK (email = pg_catalog.lower(pg_catalog.btrim(email)))
);

CREATE TABLE IF NOT EXISTS public.storefront_checkout_requests (
  auth_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  idempotency_key uuid NOT NULL,
  payload_hash character(64) NOT NULL,
  transno character varying(8) NOT NULL UNIQUE REFERENCES public.sales(transno) ON DELETE RESTRICT,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (auth_user_id, idempotency_key)
);

REVOKE ALL ON TABLE public.storefront_customer_identity FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.storefront_checkout_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.storefront_customer_identity TO hope_storefront_executor;
GRANT SELECT, INSERT ON TABLE public.storefront_checkout_requests TO hope_storefront_executor;
GRANT USAGE, SELECT ON SEQUENCE public.storefront_customer_number_seq TO hope_storefront_executor;
GRANT USAGE, SELECT ON SEQUENCE public.storefront_transaction_number_seq TO hope_storefront_executor;
REVOKE ALL ON SEQUENCE public.storefront_customer_number_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.storefront_transaction_number_seq FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.storefront_current_verified_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.lower(pg_catalog.btrim(users.email))
  FROM auth.users AS users
  WHERE users.id = auth.uid()
    AND users.email_confirmed_at IS NOT NULL
    AND users.email IS NOT NULL
$$;
ALTER FUNCTION public.storefront_current_verified_email() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.storefront_current_verified_email() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_current_verified_email() TO hope_storefront_executor;

ALTER TABLE public.storefront_customer_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_checkout_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS storefront_identity_select_own ON public.storefront_customer_identity;
CREATE POLICY storefront_identity_select_own
  ON public.storefront_customer_identity
  FOR SELECT TO hope_storefront_executor
  USING (auth_user_id = public.storefront_current_user_id() AND public.storefront_current_verified_email() IS NOT NULL);

DROP POLICY IF EXISTS storefront_identity_insert_own ON public.storefront_customer_identity;
CREATE POLICY storefront_identity_insert_own
  ON public.storefront_customer_identity
  FOR INSERT TO hope_storefront_executor
  WITH CHECK (
    auth_user_id = public.storefront_current_user_id()
    AND email = public.storefront_current_verified_email()
  );

DROP POLICY IF EXISTS storefront_identity_update_own ON public.storefront_customer_identity;
CREATE POLICY storefront_identity_update_own
  ON public.storefront_customer_identity
  FOR UPDATE TO hope_storefront_executor
  USING (auth_user_id = public.storefront_current_user_id() AND public.storefront_current_verified_email() IS NOT NULL)
  WITH CHECK (
    auth_user_id = public.storefront_current_user_id()
    AND email = public.storefront_current_verified_email()
  );

DROP POLICY IF EXISTS storefront_checkout_request_select_own ON public.storefront_checkout_requests;
CREATE POLICY storefront_checkout_request_select_own
  ON public.storefront_checkout_requests
  FOR SELECT TO hope_storefront_executor
  USING (auth_user_id = public.storefront_current_user_id() AND public.storefront_current_verified_email() IS NOT NULL);

DROP POLICY IF EXISTS storefront_checkout_request_insert_own ON public.storefront_checkout_requests;
CREATE POLICY storefront_checkout_request_insert_own
  ON public.storefront_checkout_requests
  FOR INSERT TO hope_storefront_executor
  WITH CHECK (auth_user_id = public.storefront_current_user_id() AND public.storefront_current_verified_email() IS NOT NULL);

ALTER TABLE public.product ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pricehist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salesdetail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment ENABLE ROW LEVEL SECURITY;

GRANT SELECT (prodcode, description, unit, is_deleted) ON TABLE public.product TO anon;
GRANT SELECT (effdate, prodcode, unitprice, is_deleted) ON TABLE public.pricehist TO anon;
GRANT SELECT ON TABLE public.product, public.pricehist TO hope_storefront_executor;
GRANT SELECT, INSERT ON TABLE public.customer TO hope_storefront_executor;
GRANT SELECT, INSERT ON TABLE public.sales TO hope_storefront_executor;
GRANT SELECT, INSERT ON TABLE public.salesdetail TO hope_storefront_executor;
GRANT SELECT ON TABLE public.payment TO hope_storefront_executor;

DROP POLICY IF EXISTS storefront_executor_product_read ON public.product;
CREATE POLICY storefront_executor_product_read
  ON public.product FOR SELECT TO hope_storefront_executor USING (NOT is_deleted);
DROP POLICY IF EXISTS storefront_executor_pricehist_read ON public.pricehist;
CREATE POLICY storefront_executor_pricehist_read
  ON public.pricehist FOR SELECT TO hope_storefront_executor USING (NOT is_deleted);
DROP POLICY IF EXISTS storefront_public_product_read ON public.product;
CREATE POLICY storefront_public_product_read
  ON public.product FOR SELECT TO anon
  USING (NOT is_deleted);
DROP POLICY IF EXISTS storefront_public_pricehist_read ON public.pricehist;
CREATE POLICY storefront_public_pricehist_read
  ON public.pricehist FOR SELECT TO anon
  USING (
    NOT is_deleted
    AND effdate <= (pg_catalog.now() AT TIME ZONE 'Asia/Manila')::date
  );
DROP POLICY IF EXISTS storefront_executor_customer_select ON public.customer;
CREATE POLICY storefront_executor_customer_select
  ON public.customer FOR SELECT TO hope_storefront_executor
  USING (EXISTS (
    SELECT 1 FROM public.storefront_customer_identity AS identity
    WHERE identity.custno = customer.custno
      AND identity.auth_user_id = public.storefront_current_user_id()
  ));
DROP POLICY IF EXISTS storefront_executor_customer_insert ON public.customer;
CREATE POLICY storefront_executor_customer_insert
  ON public.customer FOR INSERT TO hope_storefront_executor
  WITH CHECK (
    current_setting('hope.storefront_customer_insert', true) = public.storefront_current_user_id()::text
    AND public.storefront_current_verified_email() IS NOT NULL
    AND NOT is_deleted
    AND payterm IN ('COD', '30D', '45D')
  );
DROP POLICY IF EXISTS storefront_executor_sales_select ON public.sales;
CREATE POLICY storefront_executor_sales_select
  ON public.sales FOR SELECT TO hope_storefront_executor
  USING (EXISTS (
    SELECT 1 FROM public.storefront_customer_identity AS identity
    WHERE identity.custno = sales.custno
      AND identity.auth_user_id = public.storefront_current_user_id()
  ));
DROP POLICY IF EXISTS storefront_executor_sales_insert ON public.sales;
CREATE POLICY storefront_executor_sales_insert
  ON public.sales FOR INSERT TO hope_storefront_executor
  WITH CHECK (
    current_setting('hope.storefront_checkout_user', true) = public.storefront_current_user_id()::text
    AND public.storefront_current_verified_email() IS NOT NULL
    AND empno IS NULL
    AND salesdate = (pg_catalog.now() AT TIME ZONE 'Asia/Manila')::date
    AND payterm IN ('COD', '30D', '45D')
    AND is_deleted = false
    AND EXISTS (
      SELECT 1 FROM public.storefront_customer_identity AS identity
      WHERE identity.custno = sales.custno
        AND identity.auth_user_id = public.storefront_current_user_id()
    )
  );
DROP POLICY IF EXISTS storefront_executor_salesdetail_select ON public.salesdetail;
CREATE POLICY storefront_executor_salesdetail_select
  ON public.salesdetail FOR SELECT TO hope_storefront_executor
  USING (EXISTS (
    SELECT 1 FROM public.sales AS sale
    WHERE sale.transno = salesdetail.transno
  ));
DROP POLICY IF EXISTS storefront_executor_salesdetail_insert ON public.salesdetail;
CREATE POLICY storefront_executor_salesdetail_insert
  ON public.salesdetail FOR INSERT TO hope_storefront_executor
  WITH CHECK (
    current_setting('hope.storefront_checkout_user', true) = public.storefront_current_user_id()::text
    AND quantity > 0
    AND quantity = pg_catalog.trunc(quantity)
    AND unitprice > 0
    AND is_deleted = false
    AND EXISTS (
      SELECT 1 FROM public.sales AS sale
      WHERE sale.transno = salesdetail.transno
    )
  );
DROP POLICY IF EXISTS storefront_executor_payment_select ON public.payment;
CREATE POLICY storefront_executor_payment_select
  ON public.payment FOR SELECT TO hope_storefront_executor
  USING (
    NOT is_deleted
    AND EXISTS (
      SELECT 1 FROM public.sales AS sale
      WHERE sale.transno = payment.transno
    )
  );

CREATE OR REPLACE FUNCTION public.storefront_order_data(p_transno character varying)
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
      customer.custno,
      customer.custname,
      customer.address,
      identity.email
    FROM public.sales AS sale
    JOIN public.storefront_customer_identity AS identity
      ON identity.custno = sale.custno
     AND identity.auth_user_id = public.storefront_current_user_id()
    JOIN public.customer AS customer
      ON customer.custno = sale.custno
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
      'email', order_record.email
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
REVOKE ALL ON FUNCTION public.storefront_order_data(character varying) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_order_data(character varying) TO hope_storefront_executor;
ALTER FUNCTION public.storefront_order_data(character varying) OWNER TO hope_storefront_executor;

CREATE OR REPLACE FUNCTION public.storefront_customer_profile()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = on
AS $$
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
  FROM public.storefront_customer_identity AS identity
  JOIN public.customer AS customer ON customer.custno = identity.custno
  WHERE identity.auth_user_id = public.storefront_current_user_id();
  RETURN profile;
END;
$$;
REVOKE ALL ON FUNCTION public.storefront_customer_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_customer_profile() TO authenticated;
ALTER FUNCTION public.storefront_customer_profile() OWNER TO hope_storefront_executor;

CREATE OR REPLACE FUNCTION public.storefront_order_history(p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
SET row_security = on
AS $$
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
      public.storefront_order_data(page.transno)
      ORDER BY page.salesdate DESC, page.transno DESC
    ),
    '[]'::jsonb
  )
  INTO result_orders
  FROM (
    SELECT sale.transno, sale.salesdate
    FROM public.sales AS sale
    JOIN public.storefront_customer_identity AS identity
      ON identity.custno = sale.custno
     AND identity.auth_user_id = public.storefront_current_user_id()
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
$$;
REVOKE ALL ON FUNCTION public.storefront_order_history(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_order_history(integer, integer) TO authenticated;
ALTER FUNCTION public.storefront_order_history(integer, integer) OWNER TO hope_storefront_executor;

CREATE OR REPLACE FUNCTION public.storefront_checkout(
  p_customer_name text,
  p_address text,
  p_payterm text,
  p_items jsonb,
  p_idempotency_key uuid,
  p_terms_acknowledged boolean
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
  verified_email text;
  customer_name text;
  customer_address text;
  customer_no character varying(5);
  transaction_no character varying(8);
  saved_hash character(64);
  saved_transaction character varying(8);
  request_hash character(64);
  normalized_items jsonb;
  item_count integer;
  item jsonb;
  item_code text;
  item_quantity integer;
  item_name text;
  item_price numeric(10,2);
  customer_payterm character varying(3);
  next_number bigint;
BEGIN
  user_id := public.storefront_current_user_id();
  verified_email := public.storefront_current_verified_email();
  IF user_id IS NULL OR verified_email IS NULL THEN
    RAISE EXCEPTION 'Verify your email before placing an order.'
      USING ERRCODE = '42501';
  END IF;

  customer_name := pg_catalog.btrim(COALESCE(p_customer_name, ''));
  customer_address := pg_catalog.btrim(COALESCE(p_address, ''));
  IF pg_catalog.char_length(customer_name) < 2 OR pg_catalog.char_length(customer_name) > 20 THEN
    RAISE EXCEPTION 'Enter a customer name between 2 and 20 characters.'
      USING ERRCODE = '22023';
  END IF;
  IF customer_address = '' OR pg_catalog.char_length(customer_address) > 50 THEN
    RAISE EXCEPTION 'Enter an address between 1 and 50 characters.'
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
          'paymentTerm', p_payterm,
          'items', normalized_items
        )::text,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(user_id::text || ':' || p_idempotency_key::text, 0)
  );
  SELECT request.payload_hash, request.transno
  INTO saved_hash, saved_transaction
  FROM public.storefront_checkout_requests AS request
  WHERE request.auth_user_id = user_id
    AND request.idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF saved_hash <> request_hash THEN
      RAISE EXCEPTION 'This checkout key was already used for different order details. Start a new checkout.'
        USING ERRCODE = 'P0001';
    END IF;
    RETURN public.storefront_order_data(saved_transaction);
  END IF;

  PERFORM pg_catalog.set_config('hope.storefront_checkout_user', user_id::text, true);

  SELECT identity.custno, customer.custname, customer.address, customer.payterm
  INTO customer_no, item_name, customer_address, customer_payterm
  FROM public.storefront_customer_identity AS identity
  JOIN public.customer AS customer ON customer.custno = identity.custno
  WHERE identity.auth_user_id = user_id;

  IF FOUND THEN
    IF pg_catalog.lower(pg_catalog.btrim(COALESCE(item_name, ''))) <> pg_catalog.lower(customer_name)
       OR pg_catalog.btrim(COALESCE(customer_address, '')) <> pg_catalog.btrim(COALESCE(p_address, '')) THEN
      RAISE EXCEPTION 'Your saved customer details changed. Refresh the form before placing the order.'
        USING ERRCODE = '22023';
    END IF;
    IF customer_payterm IS DISTINCT FROM p_payterm THEN
      RAISE EXCEPTION 'Your saved payment terms changed. Refresh the form before placing the order.'
        USING ERRCODE = '22023';
    END IF;
    UPDATE public.storefront_customer_identity
    SET email = verified_email, updated_at = pg_catalog.now()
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
    INSERT INTO public.storefront_customer_identity (auth_user_id, custno, email)
    VALUES (user_id, customer_no, verified_email);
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

  INSERT INTO public.storefront_checkout_requests (auth_user_id, idempotency_key, payload_hash, transno)
  VALUES (user_id, p_idempotency_key, request_hash, transaction_no);

  RETURN public.storefront_order_data(transaction_no);
END;
$$;
REVOKE ALL ON FUNCTION public.storefront_checkout(text, text, text, jsonb, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storefront_checkout(text, text, text, jsonb, uuid, boolean) TO authenticated;
ALTER FUNCTION public.storefront_checkout(text, text, text, jsonb, uuid, boolean) OWNER TO hope_storefront_executor;

SET ROLE pg_database_owner;
REVOKE CREATE ON SCHEMA public FROM hope_storefront_executor;
RESET ROLE;

COMMIT;
