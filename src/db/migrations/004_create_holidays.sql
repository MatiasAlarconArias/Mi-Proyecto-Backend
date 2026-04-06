-- =============================================================================
-- 004_create_holidays.sql
-- Feriados nacionales (chilenos) y específicos de cada empresa
-- company_id NULL = feriado nacional aplicable a todos los tenants
-- =============================================================================

CREATE TYPE holiday_type AS ENUM (
    'national',     -- feriado legal chileno
    'company'       -- día libre propio de la empresa
);

CREATE TABLE holidays (
    id          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id  UUID            REFERENCES companies (id) ON DELETE CASCADE,
    date        DATE            NOT NULL,
    name        VARCHAR(150)    NOT NULL,
    type        holiday_type    NOT NULL DEFAULT 'national',
    created_at  TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    -- No duplicar el mismo feriado para la misma empresa (o a nivel nacional)
    UNIQUE (company_id, date)
);

CREATE INDEX idx_holidays_company_date ON holidays (company_id, date);
CREATE INDEX idx_holidays_date         ON holidays (date);

-- RLS: ver los nacionales (company_id IS NULL) + los propios de la empresa
ALTER TABLE holidays ENABLE ROW LEVEL SECURITY;

CREATE POLICY holidays_tenant_isolation ON holidays
    USING (
        company_id IS NULL
        OR company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- =============================================================================
-- Función: calcula días hábiles entre dos fechas excluyendo fines de semana
-- y feriados del tenant. Usada por PL/pgSQL en leave_requests.
-- =============================================================================
CREATE OR REPLACE FUNCTION business_days(
    p_start     DATE,
    p_end       DATE,
    p_company   UUID
)
RETURNS INT AS $$
DECLARE
    v_days  INT := 0;
    v_date  DATE := p_start;
BEGIN
    WHILE v_date <= p_end LOOP
        -- Excluir sábados (6) y domingos (0)
        IF EXTRACT(DOW FROM v_date) NOT IN (0, 6) THEN
            -- Excluir feriados nacionales y de la empresa
            IF NOT EXISTS (
                SELECT 1 FROM holidays
                WHERE date = v_date
                  AND (company_id IS NULL OR company_id = p_company)
            ) THEN
                v_days := v_days + 1;
            END IF;
        END IF;
        v_date := v_date + 1;
    END LOOP;
    RETURN v_days;
END;
$$ LANGUAGE plpgsql;

-- =============================================================================
-- Seed: feriados nacionales Chile 2025
-- =============================================================================
INSERT INTO holidays (company_id, date, name, type) VALUES
    (NULL, '2025-01-01', 'Año Nuevo',                              'national'),
    (NULL, '2025-04-18', 'Viernes Santo',                          'national'),
    (NULL, '2025-04-19', 'Sábado Santo',                           'national'),
    (NULL, '2025-05-01', 'Día del Trabajador',                     'national'),
    (NULL, '2025-05-21', 'Día de las Glorias Navales',             'national'),
    (NULL, '2025-06-20', 'Día Nacional de los Pueblos Indígenas',  'national'),
    (NULL, '2025-06-29', 'San Pedro y San Pablo',                  'national'),
    (NULL, '2025-07-16', 'Día de la Virgen del Carmen',            'national'),
    (NULL, '2025-08-15', 'Asunción de la Virgen',                  'national'),
    (NULL, '2025-09-18', 'Independencia Nacional',                 'national'),
    (NULL, '2025-09-19', 'Glorias del Ejército',                   'national'),
    (NULL, '2025-10-12', 'Día del Encuentro de Dos Mundos',        'national'),
    (NULL, '2025-10-31', 'Día de las Iglesias Evangélicas',        'national'),
    (NULL, '2025-11-01', 'Día de Todos los Santos',                'national'),
    (NULL, '2025-12-08', 'Inmaculada Concepción',                  'national'),
    (NULL, '2025-12-25', 'Navidad',                                'national'),
    -- 2026
    (NULL, '2026-01-01', 'Año Nuevo',                              'national'),
    (NULL, '2026-04-03', 'Viernes Santo',                          'national'),
    (NULL, '2026-04-04', 'Sábado Santo',                           'national'),
    (NULL, '2026-05-01', 'Día del Trabajador',                     'national'),
    (NULL, '2026-05-21', 'Día de las Glorias Navales',             'national'),
    (NULL, '2026-06-29', 'San Pedro y San Pablo',                  'national'),
    (NULL, '2026-07-16', 'Día de la Virgen del Carmen',            'national'),
    (NULL, '2026-08-15', 'Asunción de la Virgen',                  'national'),
    (NULL, '2026-09-18', 'Independencia Nacional',                 'national'),
    (NULL, '2026-09-19', 'Glorias del Ejército',                   'national'),
    (NULL, '2026-10-12', 'Día del Encuentro de Dos Mundos',        'national'),
    (NULL, '2026-11-01', 'Día de Todos los Santos',                'national'),
    (NULL, '2026-12-08', 'Inmaculada Concepción',                  'national'),
    (NULL, '2026-12-25', 'Navidad',                                'national')
ON CONFLICT DO NOTHING;
