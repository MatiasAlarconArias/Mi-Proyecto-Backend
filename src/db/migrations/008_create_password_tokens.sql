-- =============================================================================
-- 008_create_password_tokens.sql
-- Soporte para recuperacion, cambio y activacion de contrasena
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'password_token_purpose') THEN
        CREATE TYPE password_token_purpose AS ENUM (
            'password_reset',
            'password_change',
            'account_activation'
        );
    END IF;
END $$;

ALTER TABLE users
ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS password_set_at TIMESTAMPTZ;

UPDATE users
SET password_set_at = COALESCE(password_set_at, created_at, NOW())
WHERE password_set_at IS NULL
  AND must_change_password = FALSE;

CREATE TABLE IF NOT EXISTS password_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    company_id UUID REFERENCES companies(id) ON DELETE CASCADE,

    purpose password_token_purpose NOT NULL,

    token_hash TEXT,
    code_hash TEXT,

    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    attempts SMALLINT NOT NULL DEFAULT 0,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_password_tokens_has_exactly_one_secret
    CHECK (((token_hash IS NOT NULL)::int + (code_hash IS NOT NULL)::int) = 1)
);

CREATE INDEX IF NOT EXISTS idx_password_tokens_user_purpose
ON password_tokens(user_id, purpose);

CREATE INDEX IF NOT EXISTS idx_password_tokens_active_user_purpose
ON password_tokens(user_id, purpose, created_at DESC)
WHERE used_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_password_tokens_token_hash
ON password_tokens(token_hash)
WHERE token_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_password_tokens_code_hash
ON password_tokens(code_hash)
WHERE code_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_password_tokens_expires_at
ON password_tokens(expires_at);
