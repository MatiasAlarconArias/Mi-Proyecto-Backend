-- =============================================================================
-- 002_create_users.sql
-- Tabla de usuarios para autenticación — separada de employees
-- Un usuario puede ser: superadmin (sin company), admin_rrhh, manager, employee
-- =============================================================================

CREATE TYPE user_role AS ENUM (
    'superadmin',
    'admin_rrhh',
    'manager',
    'employee'
);

CREATE TABLE users (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id      UUID            REFERENCES companies (id) ON DELETE CASCADE,
    email           VARCHAR(255)    NOT NULL UNIQUE,
    password_hash   VARCHAR(255)    NOT NULL,
    role            user_role       NOT NULL DEFAULT 'employee',
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    last_login_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

-- El superadmin no tiene company_id; todos los demás sí
CREATE INDEX idx_users_company_id ON users (company_id);
CREATE INDEX idx_users_email      ON users (email);
CREATE INDEX idx_users_role       ON users (role);

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- RLS: cada usuario solo ve registros de su propia empresa
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_tenant_isolation ON users
    USING (
        company_id IS NULL  -- superadmin rows
        OR company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );
