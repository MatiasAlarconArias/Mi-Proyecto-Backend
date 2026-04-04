-- =============================================================================
-- 002_companies_seed.sql
-- Datos de prueba para desarrollo — NO ejecutar en producción
-- =============================================================================

INSERT INTO companies (
    rut,
    razon_social,
    nombre_fantasia,
    email_admin,
    telefono,
    plan,
    max_empleados,
    status,
    trial_ends_at
) VALUES
    -- PYME pequeña en trial
    (
        '76543210-1',
        'Comercial Los Andes SpA',
        'Los Andes',
        'admin@losandes.cl',
        '+56912345678',
        'small',
        40,
        'trial',
        NOW() + INTERVAL '30 days'
    ),

    -- PYME mediana activa
    (
        '87654321-2',
        'Constructora del Pacífico Ltda.',
        'ConsPacífico',
        'rrhh@conspacifico.cl',
        '+56923456789',
        'medium',
        100,
        'active',
        NULL
    ),

    -- Empresa mediana activa
    (
        '98765432-3',
        'Tecnologías del Sur S.A.',
        'TecSur',
        'personas@tecsur.cl',
        '+56934567890',
        'large',
        300,
        'active',
        NULL
    ),

    -- Empresa suspendida (para probar CU-SA-04)
    (
        '11223344-5',
        'Servicios Rápidos Limitada',
        'ServiRápido',
        'admin@servirapido.cl',
        NULL,
        'small',
        40,
        'suspended',
        NULL
    );

-- Actualizar suspension_reason para la empresa suspendida
UPDATE companies
SET suspension_reason = 'Pago de suscripción vencido hace 30 días sin regularización.'
WHERE rut = '11223344-5';