BEGIN;

CREATE TABLE IF NOT EXISTS public.erp_access_request_rate_limits (
  bucket_key text PRIMARY KEY CHECK (bucket_key ~ '^[0-9a-f]{64}$'),
  window_started_at timestamp with time zone NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  updated_at timestamp with time zone NOT NULL
);

CREATE INDEX IF NOT EXISTS erp_access_request_rate_limits_updated_at_idx
  ON public.erp_access_request_rate_limits (updated_at);

ALTER TABLE public.erp_access_request_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.erp_access_request_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.consume_erp_access_request_rate_limit(
  p_bucket_key text,
  p_window_seconds integer,
  p_max_requests integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_now timestamp with time zone := pg_catalog.clock_timestamp();
  v_count integer;
BEGIN
  IF p_bucket_key !~ '^[0-9a-f]{64}$'
     OR p_window_seconds NOT BETWEEN 1 AND 86400
     OR p_max_requests NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Invalid ERP access-request rate-limit parameters.';
  END IF;

  DELETE FROM public.erp_access_request_rate_limits
  WHERE updated_at < v_now - interval '7 days';

  INSERT INTO public.erp_access_request_rate_limits (
    bucket_key,
    window_started_at,
    request_count,
    updated_at
  )
  VALUES (p_bucket_key, v_now, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE
  SET window_started_at = CASE
        WHEN public.erp_access_request_rate_limits.window_started_at
          <= v_now - pg_catalog.make_interval(secs => p_window_seconds)
          THEN v_now
        ELSE public.erp_access_request_rate_limits.window_started_at
      END,
      request_count = CASE
        WHEN public.erp_access_request_rate_limits.window_started_at
          <= v_now - pg_catalog.make_interval(secs => p_window_seconds)
          THEN 1
        ELSE public.erp_access_request_rate_limits.request_count + 1
      END,
      updated_at = v_now
  RETURNING request_count INTO v_count;

  RETURN v_count <= p_max_requests;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_erp_access_request_rate_limit(text, integer, integer)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_erp_access_request_rate_limit(text, integer, integer)
  TO service_role;

COMMIT;
