-- =============================================================================
-- 007_create_onboarding.sql
-- Checklists de onboarding configurables por cargo (módulo 4)
-- =============================================================================

CREATE TYPE onboarding_status AS ENUM (
    'pending',
    'in_progress',
    'completed'
);

CREATE TYPE task_status AS ENUM (
    'pending',
    'completed',
    'blocked'
);

-- ---------------------------------------------------------------------------
-- Plantillas de checklist por cargo (CU-RRHH-07)
-- ---------------------------------------------------------------------------
CREATE TABLE onboarding_checklists (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID        NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    cargo       VARCHAR(100) NOT NULL,
    name        VARCHAR(150) NOT NULL,
    is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (company_id, cargo)
);

CREATE INDEX idx_checklists_company ON onboarding_checklists (company_id, is_active);

CREATE TRIGGER trg_checklists_updated_at
    BEFORE UPDATE ON onboarding_checklists
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

ALTER TABLE onboarding_checklists ENABLE ROW LEVEL SECURITY;

CREATE POLICY checklists_tenant_isolation ON onboarding_checklists
    USING (
        company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- ---------------------------------------------------------------------------
-- Tareas de cada checklist
-- depends_on_task_id permite bloquear tareas hasta que se complete la anterior
-- ---------------------------------------------------------------------------
CREATE TABLE onboarding_tasks (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    checklist_id        UUID        NOT NULL REFERENCES onboarding_checklists (id) ON DELETE CASCADE,
    company_id          UUID        NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    order_index         SMALLINT    NOT NULL DEFAULT 0,
    title               VARCHAR(200) NOT NULL,
    description         TEXT,
    requires_document   BOOLEAN     NOT NULL DEFAULT FALSE,
    depends_on_task_id  UUID        REFERENCES onboarding_tasks (id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_onboarding_tasks_checklist ON onboarding_tasks (checklist_id, order_index);

ALTER TABLE onboarding_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY onboarding_tasks_tenant_isolation ON onboarding_tasks
    USING (
        company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- ---------------------------------------------------------------------------
-- Proceso de onboarding de un empleado específico (CU-EMP-06)
-- ---------------------------------------------------------------------------
CREATE TABLE employee_onboarding (
    id              UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id      UUID                NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    employee_id     UUID                NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
    checklist_id    UUID                NOT NULL REFERENCES onboarding_checklists (id) ON DELETE RESTRICT,
    status          onboarding_status   NOT NULL DEFAULT 'pending',
    started_at      TIMESTAMPTZ,
    completed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ         NOT NULL DEFAULT NOW(),

    UNIQUE (employee_id, checklist_id)
);

CREATE INDEX idx_employee_onboarding_company   ON employee_onboarding (company_id, status);
CREATE INDEX idx_employee_onboarding_employee  ON employee_onboarding (employee_id);

CREATE TRIGGER trg_employee_onboarding_updated_at
    BEFORE UPDATE ON employee_onboarding
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

ALTER TABLE employee_onboarding ENABLE ROW LEVEL SECURITY;

CREATE POLICY employee_onboarding_tenant_isolation ON employee_onboarding
    USING (
        company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- ---------------------------------------------------------------------------
-- Progreso por tarea de un empleado en su onboarding
-- ---------------------------------------------------------------------------
CREATE TABLE employee_onboarding_tasks (
    id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    onboarding_id   UUID        NOT NULL REFERENCES employee_onboarding (id) ON DELETE CASCADE,
    task_id         UUID        NOT NULL REFERENCES onboarding_tasks (id) ON DELETE CASCADE,
    company_id      UUID        NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    status          task_status NOT NULL DEFAULT 'pending',
    document_url    VARCHAR(500),
    completed_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (onboarding_id, task_id)
);

CREATE INDEX idx_emp_onboarding_tasks_onboarding ON employee_onboarding_tasks (onboarding_id);

ALTER TABLE employee_onboarding_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY emp_onboarding_tasks_tenant_isolation ON employee_onboarding_tasks
    USING (
        company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- ---------------------------------------------------------------------------
-- Trigger: cuando todas las tareas del onboarding están completadas,
-- marcar el onboarding del empleado como 'completed'
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION check_onboarding_completion()
RETURNS TRIGGER AS $$
DECLARE
    v_total     INT;
    v_completed INT;
BEGIN
    SELECT COUNT(*) INTO v_total
    FROM employee_onboarding_tasks
    WHERE onboarding_id = NEW.onboarding_id;

    SELECT COUNT(*) INTO v_completed
    FROM employee_onboarding_tasks
    WHERE onboarding_id = NEW.onboarding_id AND status = 'completed';

    IF v_total > 0 AND v_total = v_completed THEN
        UPDATE employee_onboarding
        SET status = 'completed', completed_at = NOW()
        WHERE id = NEW.onboarding_id;
    ELSIF v_completed > 0 THEN
        UPDATE employee_onboarding
        SET status = 'in_progress',
            started_at = COALESCE(started_at, NOW())
        WHERE id = NEW.onboarding_id AND status = 'pending';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_onboarding_completion
    AFTER UPDATE OF status ON employee_onboarding_tasks
    FOR EACH ROW
    EXECUTE FUNCTION check_onboarding_completion();
