-- =============================================================================
-- 003_create_employees.sql
-- Tabla de empleados — núcleo del módulo 1
-- Usa self-referencing FK (manager_id) para modelar el organigrama
-- =============================================================================

CREATE TYPE employee_status AS ENUM (
    'active',
    'inactive',
    'on_leave'
);

CREATE TABLE employees (
    id                  UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id          UUID            NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    user_id             UUID            REFERENCES users (id) ON DELETE SET NULL,

    -- Datos personales
    rut                 VARCHAR(12)     NOT NULL,
    nombre              VARCHAR(100)    NOT NULL,
    apellido            VARCHAR(100)    NOT NULL,
    email               VARCHAR(255)    NOT NULL,
    telefono            VARCHAR(20),
    fecha_nacimiento    DATE,

    -- Datos laborales
    cargo               VARCHAR(100)    NOT NULL,
    departamento        VARCHAR(100),
    fecha_contrato      DATE            NOT NULL,
    manager_id          UUID            REFERENCES employees (id) ON DELETE SET NULL,

    -- Saldo de vacaciones (días hábiles acumulados según Código del Trabajo)
    vacation_balance    NUMERIC(6, 2)   NOT NULL DEFAULT 15,

    -- Datos bancarios (sensibles — requieren aprobación de RRHH para cambios)
    banco               VARCHAR(100),
    tipo_cuenta         VARCHAR(50),
    numero_cuenta       VARCHAR(50),
    pending_changes     JSONB,

    -- Previsión y salud
    afp                 VARCHAR(100),
    isapre              VARCHAR(100),

    status              employee_status NOT NULL DEFAULT 'active',
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    -- RUT único dentro de la misma empresa
    UNIQUE (company_id, rut)
);

CREATE INDEX idx_employees_company_id  ON employees (company_id);
CREATE INDEX idx_employees_manager_id  ON employees (manager_id);
CREATE INDEX idx_employees_rut         ON employees (rut);
CREATE INDEX idx_employees_status      ON employees (company_id, status);

CREATE TRIGGER trg_employees_updated_at
    BEFORE UPDATE ON employees
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- RLS: cada empleado/admin solo ve empleados de su empresa
ALTER TABLE employees ENABLE ROW LEVEL SECURITY;

CREATE POLICY employees_tenant_isolation ON employees
    USING (
        company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- =============================================================================
-- Función auxiliar: calcula los subordinados directos e indirectos de un manager
-- usando CTE recursivo (para el organigrama completo)
-- =============================================================================
CREATE OR REPLACE FUNCTION get_subordinates(p_manager_id UUID)
RETURNS TABLE (
    id          UUID,
    nombre      VARCHAR,
    apellido    VARCHAR,
    cargo       VARCHAR,
    manager_id  UUID,
    depth       INT
) AS $$
WITH RECURSIVE org AS (
    -- Nivel base: subordinados directos
    SELECT e.id, e.nombre, e.apellido, e.cargo, e.manager_id, 1 AS depth
    FROM employees e
    WHERE e.manager_id = p_manager_id
      AND e.status = 'active'

    UNION ALL

    -- Niveles recursivos
    SELECT e.id, e.nombre, e.apellido, e.cargo, e.manager_id, org.depth + 1
    FROM employees e
    INNER JOIN org ON e.manager_id = org.id
    WHERE e.status = 'active'
)
SELECT * FROM org;
$$ LANGUAGE sql;
