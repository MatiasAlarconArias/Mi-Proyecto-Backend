-- =============================================================================
-- 001_create_companies.sql
-- Tabla principal de empresas (tenants) del portal RRHH
-- =============================================================================

CREATE TYPE tenant_status AS ENUM (
    'trial',
    'active',
    'suspended',
    'cancelled'
);

CREATE TYPE subscription_plan AS ENUM (
    'small',
    'medium',
    'large'
);

CREATE TABLE companies (
    id                  UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    rut                 VARCHAR(12)     NOT NULL UNIQUE,
    razon_social        VARCHAR(255)    NOT NULL,
    nombre_fantasia     VARCHAR(255),
    email_admin         VARCHAR(255)    NOT NULL,
    telefono            VARCHAR(20),
    plan                subscription_plan   NOT NULL DEFAULT 'small',
    lemonsqueezy_id     VARCHAR(100),
    max_empleados       SMALLINT        NOT NULL DEFAULT 40,
    status              tenant_status   NOT NULL DEFAULT 'trial',
    suspension_reason   TEXT,
    trial_ends_at       TIMESTAMPTZ,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_companies_rut     ON companies (rut);
CREATE INDEX idx_companies_status  ON companies (status);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_companies_updated_at
    BEFORE UPDATE ON companies
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- RLS desactivado para desarrollo local
-- TODO: activar en producción con ENABLE ROW LEVEL SECURITY + CREATE POLICY