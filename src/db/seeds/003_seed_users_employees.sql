-- =============================================================================
-- 003_seed_users_employees.sql
-- Datos de prueba: usuarios + empleados para desarrollo
-- Requiere: 002_create_companies_seed.sql ejecutado primero
--
-- Contraseña de todos los usuarios: Test1234
--
-- Usa pgcrypto para calcular el hash compatible con authService.js
-- (mismo algoritmo: salt + ':' + HMAC-SHA256(key=salt, data=password))
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
DECLARE
    -- Sal fija para seeds (32 chars hex). En producción cada usuario tiene su sal aleatoria.
    v_salt  TEXT := 'a1b2c3d4e5f6a7b8a1b2c3d4e5f6a7b8';
    v_phash TEXT;

    -- IDs de empresa (se resuelven por RUT)
    c_tecsur    UUID;
    c_losandes  UUID;

    -- -------------------------------------------------------------------------
    -- IDs de usuarios — TecSur
    -- -------------------------------------------------------------------------
    u_pedro     UUID;
    u_maria     UUID;
    u_carlos    UUID;
    u_ana       UUID;
    u_luis      UUID;
    u_sofia     UUID;
    u_diego     UUID;
    u_valentina UUID;

    -- IDs de usuarios — Los Andes
    u_roberto   UUID;
    u_camila    UUID;
    u_tomas     UUID;

    -- -------------------------------------------------------------------------
    -- IDs de empleados — TecSur (necesarios para las FK de manager_id)
    -- -------------------------------------------------------------------------
    e_pedro     UUID;
    e_maria     UUID;
    e_carlos    UUID;
    e_ana       UUID;
    e_luis      UUID;
    e_sofia     UUID;
    e_diego     UUID;
    e_valentina UUID;

    -- IDs de empleados — Los Andes
    e_roberto   UUID;
    e_camila    UUID;
    e_tomas     UUID;

BEGIN
    -- =========================================================================
    -- 0. Calcular el hash de la contraseña "Test1234"
    --    Formato: salt:hmac-sha256(salt, password) — idéntico a authService.js
    -- =========================================================================
    v_phash := v_salt || ':' || encode(
        hmac('Test1234'::bytea, v_salt::bytea, 'sha256'),
        'hex'
    );

    -- =========================================================================
    -- 1. Obtener IDs de empresas
    -- =========================================================================
    SELECT id INTO c_tecsur   FROM companies WHERE rut = '98765432-3';
    SELECT id INTO c_losandes FROM companies WHERE rut = '76543210-1';

    IF c_tecsur IS NULL THEN
        RAISE EXCEPTION 'Empresa TecSur (98765432-3) no encontrada. Ejecuta primero 002_create_companies_seed.sql';
    END IF;

    IF c_losandes IS NULL THEN
        RAISE EXCEPTION 'Empresa Los Andes (76543210-1) no encontrada. Ejecuta primero 002_create_companies_seed.sql';
    END IF;

    -- =========================================================================
    -- 2. Usuarios — Tecnologías del Sur S.A.
    -- =========================================================================

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_tecsur, 'pedro.soto@tecsur.cl', v_phash, 'manager')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_pedro;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_tecsur, 'maria.gonzalez@tecsur.cl', v_phash, 'manager')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_maria;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_tecsur, 'carlos.ramirez@tecsur.cl', v_phash, 'admin_rrhh')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_carlos;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_tecsur, 'ana.torres@tecsur.cl', v_phash, 'manager')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_ana;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_tecsur, 'luis.fernandez@tecsur.cl', v_phash, 'employee')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_luis;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_tecsur, 'sofia.munoz@tecsur.cl', v_phash, 'employee')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_sofia;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_tecsur, 'diego.herrera@tecsur.cl', v_phash, 'employee')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_diego;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_tecsur, 'valentina.rojas@tecsur.cl', v_phash, 'employee')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_valentina;

    -- =========================================================================
    -- 3. Usuarios — Comercial Los Andes SpA
    -- =========================================================================

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_losandes, 'roberto.alvarez@losandes.cl', v_phash, 'admin_rrhh')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_roberto;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_losandes, 'camila.perez@losandes.cl', v_phash, 'employee')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_camila;

    INSERT INTO users (company_id, email, password_hash, role)
    VALUES (c_losandes, 'tomas.jimenez@losandes.cl', v_phash, 'employee')
    ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash
    RETURNING id INTO u_tomas;

    -- =========================================================================
    -- 4. Empleados — Tecnologías del Sur S.A.
    --
    --  Pedro Soto (CEO)
    --  ├── María González (Gerente Operaciones)
    --  │   └── Ana Torres (Jefa Desarrollo)
    --  │       ├── Luis Fernández  (Dev Senior)
    --  │       ├── Sofía Muñoz    (Dev Junior)
    --  │       └── Diego Herrera  (Dev Junior)
    --  └── Carlos Ramírez (Gerente RRHH / admin_rrhh)
    --      └── Valentina Rojas (Analista RRHH)
    --
    -- Insertar en orden: managers antes que sus subordinados
    -- =========================================================================

    -- Pedro — sin manager
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_tecsur, u_pedro, '12345678-9', 'Pedro', 'Soto',
        'pedro.soto@tecsur.cl', '+56911111111',
        'Gerente General', 'Gerencia', '2018-03-01', NULL, 25
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_pedro;

    -- María — manager: Pedro
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_tecsur, u_maria, '13456789-0', 'María', 'González',
        'maria.gonzalez@tecsur.cl', '+56922222222',
        'Gerente de Operaciones', 'Operaciones', '2019-06-15', e_pedro, 20
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_maria;

    -- Carlos — manager: Pedro
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_tecsur, u_carlos, '14567890-1', 'Carlos', 'Ramírez',
        'carlos.ramirez@tecsur.cl', '+56933333333',
        'Gerente de RRHH', 'Recursos Humanos', '2019-09-01', e_pedro, 18
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_carlos;

    -- Ana — manager: María
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_tecsur, u_ana, '15678901-2', 'Ana', 'Torres',
        'ana.torres@tecsur.cl', '+56944444444',
        'Jefa de Desarrollo', 'Tecnología', '2020-02-10', e_maria, 15
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_ana;

    -- Luis — manager: Ana
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_tecsur, u_luis, '16789012-3', 'Luis', 'Fernández',
        'luis.fernandez@tecsur.cl', '+56955555555',
        'Desarrollador Senior', 'Tecnología', '2021-04-01', e_ana, 10
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_luis;

    -- Sofía — manager: Ana
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_tecsur, u_sofia, '17890123-4', 'Sofía', 'Muñoz',
        'sofia.munoz@tecsur.cl', '+56966666666',
        'Desarrolladora Junior', 'Tecnología', '2022-08-15', e_ana, 7
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_sofia;

    -- Diego — manager: Ana
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_tecsur, u_diego, '18901234-5', 'Diego', 'Herrera',
        'diego.herrera@tecsur.cl', '+56977777777',
        'Desarrollador Junior', 'Tecnología', '2023-01-03', e_ana, 5
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_diego;

    -- Valentina — manager: Carlos
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_tecsur, u_valentina, '19012345-6', 'Valentina', 'Rojas',
        'valentina.rojas@tecsur.cl', '+56988888888',
        'Analista de RRHH', 'Recursos Humanos', '2021-11-01', e_carlos, 12
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_valentina;

    -- =========================================================================
    -- 5. Empleados — Comercial Los Andes SpA
    --
    --  Roberto Álvarez (Admin)
    --  ├── Camila Pérez  (Vendedora)
    --  └── Tomás Jiménez (Vendedor)
    -- =========================================================================

    -- Roberto — sin manager
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_losandes, u_roberto, '20123456-7', 'Roberto', 'Álvarez',
        'roberto.alvarez@losandes.cl', '+56911110000',
        'Administrador', 'Administración', '2015-01-10', NULL, 30
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_roberto;

    -- Camila — manager: Roberto
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_losandes, u_camila, '21234567-8', 'Camila', 'Pérez',
        'camila.perez@losandes.cl', '+56922220000',
        'Vendedora', 'Ventas', '2022-03-01', e_roberto, 8
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_camila;

    -- Tomás — manager: Roberto
    INSERT INTO employees (
        company_id, user_id, rut, nombre, apellido, email, telefono,
        cargo, departamento, fecha_contrato, manager_id, vacation_balance
    ) VALUES (
        c_losandes, u_tomas, '22345678-9', 'Tomás', 'Jiménez',
        'tomas.jimenez@losandes.cl', '+56933330000',
        'Vendedor', 'Ventas', '2023-05-15', e_roberto, 3
    )
    ON CONFLICT (company_id, rut) DO UPDATE
        SET user_id = EXCLUDED.user_id, manager_id = EXCLUDED.manager_id
    RETURNING id INTO e_tomas;

    RAISE NOTICE '✅ Seed completado: 11 empleados creados en 2 empresas.';
    RAISE NOTICE '   Contraseña de todos los usuarios: Test1234';

END $$;
