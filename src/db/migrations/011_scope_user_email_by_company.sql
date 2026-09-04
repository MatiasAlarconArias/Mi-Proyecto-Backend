-- =============================================================================
-- 011_scope_user_email_by_company.sql
-- Permite reutilizar email en empresas distintas, manteniendo unicidad por tenant
-- =============================================================================

ALTER TABLE users
DROP CONSTRAINT IF EXISTS users_email_key;

DROP INDEX IF EXISTS idx_users_email;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_company_email
ON users(company_id, LOWER(email))
WHERE company_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_superadmin_email
ON users(LOWER(email))
WHERE company_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_email
ON users(LOWER(email));
