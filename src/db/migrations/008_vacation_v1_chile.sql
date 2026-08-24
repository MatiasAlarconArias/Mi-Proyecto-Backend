-- =============================================================================
-- 008_vacation_v1_chile.sql
-- Logica V1 de vacaciones Chile: 15 dias habiles anuales, acumulacion mensual
-- =============================================================================

ALTER TABLE employees
    ALTER COLUMN vacation_balance SET DEFAULT 0;

ALTER TABLE employees
    ADD COLUMN IF NOT EXISTS vacation_balance_cutoff_date DATE,
    ADD COLUMN IF NOT EXISTS vacation_last_accrual_date DATE;

UPDATE employees
SET vacation_balance_cutoff_date = COALESCE(vacation_balance_cutoff_date, fecha_contrato),
    vacation_last_accrual_date   = COALESCE(vacation_last_accrual_date, fecha_contrato)
WHERE vacation_balance_cutoff_date IS NULL
   OR vacation_last_accrual_date IS NULL;

CREATE OR REPLACE FUNCTION deduct_vacation_balance()
RETURNS TRIGGER AS $$
DECLARE
    current_balance NUMERIC(6, 2);
BEGIN
    -- Solo actuar cuando el estado cambia a 'approved'
    IF NEW.status = 'approved' AND OLD.status != 'approved' AND NEW.type = 'vacation' THEN
        SELECT vacation_balance
        INTO current_balance
        FROM employees
        WHERE id = NEW.employee_id
          AND company_id = NEW.company_id;

        -- Verificar saldo suficiente
        IF current_balance < NEW.days_count THEN
            RAISE EXCEPTION 'Saldo de vacaciones insuficiente. Disponible: % días, solicitado: % días.',
                current_balance,
                NEW.days_count;
        END IF;

        -- Descontar
        UPDATE employees
        SET vacation_balance = vacation_balance - NEW.days_count
        WHERE id = NEW.employee_id
          AND company_id = NEW.company_id;
    END IF;

    -- Si se rechaza/cancela despues de haber sido aprobada, devolver el saldo
    IF OLD.status = 'approved' AND NEW.status IN ('rejected', 'cancelled') AND NEW.type = 'vacation' THEN
        UPDATE employees
        SET vacation_balance = vacation_balance + OLD.days_count
        WHERE id = NEW.employee_id
          AND company_id = NEW.company_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
