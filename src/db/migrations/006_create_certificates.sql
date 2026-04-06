-- =============================================================================
-- 006_create_certificates.sql
-- Plantillas y certificados generados (módulo 3)
-- El PDF lo genera Puppeteer en el backend; aquí guardamos metadata y hash
-- =============================================================================

CREATE TYPE certificate_type AS ENUM (
    'antiguedad',           -- certificado de antigüedad laboral
    'renta',                -- certificado de renta / liquidación
    'vacaciones_disponibles' -- saldo de vacaciones disponibles
);

CREATE TYPE certificate_status AS ENUM (
    'pending',
    'generated',
    'error'
);

-- ---------------------------------------------------------------------------
-- Plantillas HTML para cada tipo de certificado (CU-RRHH-05)
-- company_id NULL = plantilla default del sistema
-- ---------------------------------------------------------------------------
CREATE TABLE certificate_templates (
    id              UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id      UUID                REFERENCES companies (id) ON DELETE CASCADE,
    type            certificate_type    NOT NULL,
    name            VARCHAR(150)        NOT NULL,
    html_content    TEXT                NOT NULL,
    is_active       BOOLEAN             NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ         NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ         NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cert_templates_company ON certificate_templates (company_id, type, is_active);

CREATE TRIGGER trg_cert_templates_updated_at
    BEFORE UPDATE ON certificate_templates
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

ALTER TABLE certificate_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY cert_templates_tenant_isolation ON certificate_templates
    USING (
        company_id IS NULL
        OR company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- ---------------------------------------------------------------------------
-- Certificados generados (CU-EMP-04, CU-SIS-03)
-- ---------------------------------------------------------------------------
CREATE TABLE certificates (
    id              UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id      UUID                NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
    employee_id     UUID                NOT NULL REFERENCES employees (id) ON DELETE CASCADE,
    template_id     UUID                REFERENCES certificate_templates (id) ON DELETE SET NULL,
    type            certificate_type    NOT NULL,

    -- Storage en Cloudflare R2
    r2_key          VARCHAR(500),       -- clave del objeto en R2
    r2_url          VARCHAR(500),       -- URL pública o pre-signed

    -- Integridad del documento (CU-SIS-03)
    sha256_hash     VARCHAR(64),

    status          certificate_status  NOT NULL DEFAULT 'pending',
    error_message   TEXT,

    -- Datos que tenía el empleado al momento de generar (snapshot)
    snapshot_data   JSONB,

    generated_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ         NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_certificates_company_id   ON certificates (company_id);
CREATE INDEX idx_certificates_employee_id  ON certificates (employee_id);
CREATE INDEX idx_certificates_status       ON certificates (company_id, status);

ALTER TABLE certificates ENABLE ROW LEVEL SECURITY;

CREATE POLICY certificates_tenant_isolation ON certificates
    USING (
        company_id::TEXT = current_setting('app.current_company_id', TRUE)
    );

-- =============================================================================
-- Seed: plantillas default del sistema
-- =============================================================================
INSERT INTO certificate_templates (company_id, type, name, html_content, is_active) VALUES
(
    NULL,
    'antiguedad',
    'Certificado de Antigüedad (Default)',
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Certificado de Antigüedad</title>
    <style>body{font-family:Arial,sans-serif;margin:40px;} h1{text-align:center;} .firma{margin-top:60px;}</style>
    </head><body>
    <h1>CERTIFICADO DE ANTIGÜEDAD LABORAL</h1>
    <p>Por medio del presente, <strong>{{razon_social}}</strong> certifica que <strong>{{nombre}} {{apellido}}</strong>,
    RUT <strong>{{rut}}</strong>, se encuentra vinculado/a a esta empresa desde el <strong>{{fecha_contrato}}</strong>,
    desempeñando el cargo de <strong>{{cargo}}</strong>.</p>
    <p>Se extiende el presente certificado a petición del interesado/a para los fines que estime conveniente.</p>
    <p>Santiago, {{fecha_emision}}</p>
    <div class="firma"><p>_______________________________</p><p>Recursos Humanos</p><p>{{razon_social}}</p></div>
    </body></html>',
    TRUE
),
(
    NULL,
    'vacaciones_disponibles',
    'Certificado de Vacaciones Disponibles (Default)',
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Certificado de Vacaciones</title>
    <style>body{font-family:Arial,sans-serif;margin:40px;} h1{text-align:center;} .firma{margin-top:60px;}</style>
    </head><body>
    <h1>CERTIFICADO DE VACACIONES DISPONIBLES</h1>
    <p>Por medio del presente, <strong>{{razon_social}}</strong> certifica que <strong>{{nombre}} {{apellido}}</strong>,
    RUT <strong>{{rut}}</strong>, tiene un saldo de <strong>{{vacation_balance}} días hábiles</strong> de vacaciones
    disponibles al día {{fecha_emision}}.</p>
    <p>Se extiende el presente certificado a petición del interesado/a.</p>
    <p>Santiago, {{fecha_emision}}</p>
    <div class="firma"><p>_______________________________</p><p>Recursos Humanos</p><p>{{razon_social}}</p></div>
    </body></html>',
    TRUE
),
(
    NULL,
    'renta',
    'Certificado de Renta (Default)',
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Certificado de Renta</title>
    <style>body{font-family:Arial,sans-serif;margin:40px;} h1{text-align:center;} .firma{margin-top:60px;}</style>
    </head><body>
    <h1>CERTIFICADO DE RENTA</h1>
    <p>Por medio del presente, <strong>{{razon_social}}</strong> certifica que <strong>{{nombre}} {{apellido}}</strong>,
    RUT <strong>{{rut}}</strong>, presta servicios en esta empresa con el cargo de <strong>{{cargo}}</strong>
    desde el <strong>{{fecha_contrato}}</strong>.</p>
    <p>Se extiende el presente certificado a petición del interesado/a.</p>
    <p>Santiago, {{fecha_emision}}</p>
    <div class="firma"><p>_______________________________</p><p>Recursos Humanos</p><p>{{razon_social}}</p></div>
    </body></html>',
    TRUE
);
