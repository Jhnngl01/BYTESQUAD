
BEGIN;

-- STEP 1: Create Password Reset Tokens Table

CREATE TABLE public.password_reset_tokens (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    user_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE CASCADE,

    token_hash TEXT NOT NULL UNIQUE,

    expires_at TIMESTAMPTZ NOT NULL,

    is_used BOOLEAN NOT NULL DEFAULT FALSE,

    used_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT valid_token_hash
        CHECK (token_hash ~ '^[a-f0-9]{64}$'),

    CONSTRAINT valid_token_expiration
        CHECK (expires_at > created_at),

    CONSTRAINT valid_token_used_status
        CHECK (
            (is_used = FALSE AND used_at IS NULL)
            OR
            (is_used = TRUE AND used_at IS NOT NULL)
        )
);

-- STEP 2: Create Indexes

CREATE INDEX idx_password_reset_tokens_user_id
ON public.password_reset_tokens(user_id);

CREATE INDEX idx_password_reset_tokens_expires_at
ON public.password_reset_tokens(expires_at);

-- STEP 3: Enable Row Level Security

ALTER TABLE public.password_reset_tokens
ENABLE ROW LEVEL SECURITY;

-- STEP 4: Restrict Table Access

REVOKE ALL ON TABLE public.password_reset_tokens
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.password_reset_tokens
TO service_role;

-- STEP 5: Restrict Sequence Access

REVOKE ALL ON SEQUENCE
public.password_reset_tokens_id_seq
FROM PUBLIC, anon, authenticated;

GRANT USAGE, SELECT ON SEQUENCE
public.password_reset_tokens_id_seq
TO service_role;

COMMIT;
