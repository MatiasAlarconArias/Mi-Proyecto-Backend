-- =============================================================================
-- 005_create_leave_requests.sql
-- Solicitudes de vacaciones y permisos + audit trail (approval_log)
-- =============================================================================

CREATE TYPE leave_type AS ENUM (
    'vacation',     -- vacaciones anuales
    'medical',      -- licencia médica
    'personal',     -- permiso personal / trámite
    'other'
);

CREATE TYPE leave_status AS ENUM (
    'pending',
    'approved',
    'rejected',
    'cancelled'
);

CREATE TABLE leave_requests (
    id                  UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id          UUID            NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    employee_id         UUID            NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
    type                leave_type      NOT NULL DEFAULT 'vacation',

    start_date          DATE            NOT NULL,
    end_date            DATE            NOT NULL,
    days_count          SMALLINT        NOT NULL DEFAULT 0, -- días hábiles calculados

    status              leave_status    NOT NULL DEFAULT 'pending',
    employee_notes      TEXT,

    -- Resolución
    resolved_by         UUID            REFERENCES employees (id) ON DELETE SET NULL,
    resolved_at         TIMESTAMPTZ,
    rejection_reason    TEXT,

    -- Documento adjunto (para permisos especiales)
    document_url        VARCHAR(500),

    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_dates CHECK (end_date >= start_date)
);

CREATE INDEX idx_leave_requests_company_id   ON leave_requests (company_id);
CREATE INDEX idx_leave_requests_employee_id  ON leave_requests (employee_id);
CREATE INDEX idx_leave_requests_status       ON leave_requests (company_id, status);
CREATE INDEX idx_leave_requests_dates        ON leave_requests (company_id, start_date, end_date);

CREATE TRIGGER trg_leave_requests_updated_at
    BEFORE UPDATE ON leave_requests
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

ALTER TABLE leave_requests ENABLE ROW LEVEL SECURITY;

CREATE POLICY leave_requests_tenant_isolation ON leave_requests
    USING (
        company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- =============================================================================
-- Trigger: al crear la solicitud, calcula automáticamente los días hábiles
-- =============================================================================
CREATE OR REPLACE FUNCTION calc_leave_days()
RETURNS TRIGGER AS $$
BEGIN
    NEW.days_count := business_days(NEW.start_date, NEW.end_date, NEW.company_id);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_calc_leave_days
    BEFORE INSERT OR UPDATE OF start_date, end_date ON leave_requests
    FOR EACH ROW
    EXECUTE FUNCTION calc_leave_days();

-- =============================================================================
-- Trigger: al aprobar, descuenta el saldo del empleado (CU-SIS-01)
-- =============================================================================
CREATE OR REPLACE FUNCTION deduct_vacation_balance()
RETURNS TRIGGER AS $$
BEGIN
    -- Solo actuar cuando el estado cambia a 'approved'
    IF NEW.status = 'approved' AND OLD.status != 'approved' AND NEW.type = 'vacation' THEN

        -- Verificar saldo suficiente
        IF (SELECT vacation_balance FROM employees WHERE id = NEW.employee_id) < NEW.days_count THEN
            RAISE EXCEPTION 'Saldo de vacaciones insuficiente. Disponible: %, Solicitado: %',
                (SELECT vacation_balance FROM employees WHERE id = NEW.employee_id),
                NEW.days_count;
        END IF;

        -- Descontar
        UPDATE employees
        SET vacation_balance = vacation_balance - NEW.days_count
        WHERE id = NEW.employee_id;

    END IF;

    -- Si se rechaza/cancela después de haber sido aprobada, devolver el saldo
    IF OLD.status = 'approved' AND NEW.status IN ('rejected', 'cancelled') AND NEW.type = 'vacation' THEN
        UPDATE employees
        SET vacation_balance = vacation_balance + OLD.days_count
        WHERE id = NEW.employee_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_deduct_vacation_balance
    AFTER UPDATE OF status ON leave_requests
    FOR EACH ROW
    EXECUTE FUNCTION deduct_vacation_balance();

-- =============================================================================
-- approval_log — tabla inmutable de audit trail (CU-RRHH-06)
-- No tiene updated_at porque nunca se modifica
-- =============================================================================
CREATE TYPE log_entity_type AS ENUM (
    'leave_request',
    'employee_data',
    'onboarding',
    'certificate',
    'company'
);

CREATE TABLE approval_log (
    id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id      UUID            NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    entity_type     log_entity_type NOT NULL,
    entity_id       UUID            NOT NULL,
    action          VARCHAR(50)     NOT NULL,   -- 'created', 'approved', 'rejected', 'cancelled', 'updated'
    actor_id        UUID            REFERENCES employees (id) ON DELETE SET NULL,
    actor_role      user_role       NOT NULL,
    old_data        JSONB,
    new_data        JSONB,
    notes           TEXT,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_approval_log_company_id  ON approval_log (company_id);
CREATE INDEX idx_approval_log_entity      ON approval_log (entity_type, entity_id);
CREATE INDEX idx_approval_log_actor       ON approval_log (actor_id);
CREATE INDEX idx_approval_log_created_at  ON approval_log (company_id, created_at DESC);

ALTER TABLE approval_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY approval_log_tenant_isolation ON approval_log
    USING (
        company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- Evitar modificaciones (inmutabilidad del audit trail)
CREATE OR REPLACE FUNCTION prevent_approval_log_update()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'El audit trail es inmutable y no puede modificarse.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_approval_log_update
    BEFORE UPDATE OR DELETE ON approval_log
    FOR EACH ROW
    EXECUTE FUNCTION prevent_approval_log_update();
