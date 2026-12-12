import { HttpError } from '../utils/httpError.js'
// =============================================================================
// services/companyService.js
// Lógica de negocio para la gestión de tenants
// =============================================================================

import companyRepository from '../repositories/companyRepo.js'
import { pool } from '../config/db.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Normaliza y valida el formato de RUT chileno.
 * Acepta: "12345678-9", "123456789", "12.345.678-9"
 * Retorna el RUT en formato limpio "12345678-9" o lanza error.
 */
const normalizeRut = (rut) => {
    // Limpiar puntos y espacios
    const clean = rut.replace(/\./g, '').replace(/\s/g, '').toUpperCase();

    // Validar formato básico con o sin guión
    if (!/^\d{7,8}-?[\dK]$/.test(clean)) {
        throw new HttpError(400, `RUT inválido: ${rut}`);
    }

    // Asegurar que tenga guión
    if (!clean.includes('-')) {
        return `${clean.slice(0, -1)}-${clean.slice(-1)}`;
    }

    return clean;
};

/**
 * Mapea el plan al límite de empleados correspondiente.
 */
const MAX_EMPLEADOS_POR_PLAN = {
    small:  40,
    medium: 100,
    large:  300,
};

const TRIAL_DAYS = 30;

// ---------------------------------------------------------------------------
// Casos de uso
// ---------------------------------------------------------------------------

/**
 * CU-SA-01 — Registrar nueva empresa (tenant).
 * Valida RUT, verifica que no exista, crea el tenant con status 'trial'.
 */
const registerCompany = async ({ rut, razonSocial, nombreFantasia, emailAdmin, telefono, plan }) => {
    // 1. Validar y normalizar RUT
    const rutNormalizado = normalizeRut(rut);

    // 2. Verificar que el RUT no esté registrado
    const existe = await companyRepository.findByRut(rutNormalizado);
    if (existe) {
        throw new HttpError(409, `Ya existe una empresa registrada con el RUT ${rutNormalizado}`);
    }

    // 3. Resolver max_empleados según el plan
    const maxEmpleados = MAX_EMPLEADOS_POR_PLAN[plan];
    if (!maxEmpleados) {
        throw new HttpError(400, `Plan inválido: ${plan}. Opciones válidas: small, medium, large`);
    }

    // 4. Calcular fin del período de trial
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + TRIAL_DAYS);

    // 5. Crear el tenant
    const company = await companyRepository.create({
        rut: rutNormalizado,
        razonSocial,
        nombreFantasia,
        emailAdmin,
        telefono,
        plan,
        maxEmpleados,
        status: 'trial',
        trialEndsAt,
    });

    return company;
};

/**
 * Actualiza datos administrativos de una empresa.
 */
const updateCompany = async (companyId, { rut, razonSocial, nombreFantasia, emailAdmin, telefono }) => {
    const company = await companyRepository.findById(companyId);
    if (!company) {
        throw new HttpError(404, 'Empresa no encontrada.');
    }

    const rutNormalizado = normalizeRut(rut);
    const existingRut = await companyRepository.findByRut(rutNormalizado);
    if (existingRut && existingRut.id !== companyId) {
        throw new HttpError(409, `Ya existe una empresa registrada con el RUT ${rutNormalizado}`);
    }

    if (!razonSocial || razonSocial.trim().length === 0) {
        throw new HttpError(400, 'El campo razonSocial es requerido.');
    }

    if (!emailAdmin || emailAdmin.trim().length === 0) {
        throw new HttpError(400, 'El campo emailAdmin es requerido.');
    }

    return companyRepository.updateDetails(companyId, {
        rut: rutNormalizado,
        razonSocial: razonSocial.trim(),
        nombreFantasia: nombreFantasia?.trim() || null,
        emailAdmin: emailAdmin.trim(),
        telefono: telefono?.trim() || null,
    });
};

/**
 * CU-SA-02 — Cambiar el plan de suscripción de una empresa.
 * Actualiza plan, max_empleados y el ID de LemonSqueezy.
 */
const updatePlan = async (companyId, { plan, lemonsqueezyId }) => {
    // 1. Verificar que la empresa exista
    const company = await companyRepository.findById(companyId);
    if (!company) {
        throw new HttpError(404, 'Empresa no encontrada.');
    }

    // 2. Verificar que el plan sea válido
    const maxEmpleados = MAX_EMPLEADOS_POR_PLAN[plan];
    if (!maxEmpleados) {
        throw new HttpError(400, `Plan inválido: ${plan}`);
    }

    // 3. Actualizar
    const updated = await companyRepository.updatePlan(companyId, {
        plan,
        maxEmpleados,
        lemonsqueezyId,
    });

    return updated;
};

/**
 * CU-SA-04 — Suspender el acceso de un tenant.
 * Los datos se conservan; solo se bloquea el acceso.
 */
const suspendCompany = async (companyId, reason) => {
    if (!reason || reason.trim().length === 0) {
        throw new HttpError(400, 'Debe indicar un motivo de suspensión.');
    }

    const company = await companyRepository.findById(companyId);
    if (!company) {
        throw new HttpError(404, 'Empresa no encontrada.');
    }

    if (company.status === 'suspended') {
        throw new HttpError(409, 'La empresa ya está suspendida.');
    }

    return companyRepository.updateStatus(companyId, {
        status: 'suspended',
        suspensionReason: reason.trim(),
    });
};

/**
 * CU-SA-04 — Reactivar un tenant suspendido.
 */
const reactivateCompany = async (companyId) => {
    const company = await companyRepository.findById(companyId);
    if (!company) {
        throw new HttpError(404, 'Empresa no encontrada.');
    }

    if (company.status !== 'suspended') {
        throw new HttpError(409, 'Solo se pueden reactivar empresas suspendidas.');
    }

    return companyRepository.updateStatus(companyId, {
        status: 'active',
        suspensionReason: null,
    });
};

/**
 * CU-SA-03 — Obtener todas las empresas para el dashboard del superadmin.
 */
const getAllCompanies = async () => {
    return companyRepository.findAll();
};

/**
 * CU-SA-03 — Obtener empresas filtradas por status.
 */
const getCompaniesByStatus = async (status) => {
    const validStatuses = ['trial', 'active', 'suspended', 'cancelled'];
    if (!validStatuses.includes(status)) {
        throw new HttpError(400, `Status inválido: ${status}`);
    }
    return companyRepository.findByStatus(status);
};

/**
 * Obtener una empresa por ID. Usado internamente por otros servicios.
 */
const getCompanyById = async (companyId) => {
    const company = await companyRepository.findById(companyId);
    if (!company) {
        throw new HttpError(404, 'Empresa no encontrada.');
    }
    return company;
};

/**
 * Eliminar una empresa por ID.
 * Solo debe usarse por el superadmin. Operación destructiva e irreversible.
 */
const deleteCompany = async (companyId) => {
    const company = await companyRepository.findById(companyId);
    if (!company) {
        throw new HttpError(404, 'Empresa no encontrada.');
    }

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        await client.query('ALTER TABLE approval_log DISABLE TRIGGER trg_prevent_approval_log_update');
        await client.query('DELETE FROM approval_log WHERE company_id = $1', [companyId]);
        await client.query('ALTER TABLE approval_log ENABLE TRIGGER trg_prevent_approval_log_update');

        const { rows } = await client.query(
            'DELETE FROM companies WHERE id = $1 RETURNING *',
            [companyId]
        );

        await client.query('COMMIT');
        return rows[0] ?? null;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Verifica si una empresa puede agregar más empleados según su plan.
 * Usado por employeeService antes de crear un empleado.
 */
const checkCapacity = async (companyId) => {
    const result = await companyRepository.hasCapacity(companyId);
    if (!result) {
        throw new HttpError(404, 'Empresa no encontrada.');
    }
    return result;
};

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    registerCompany,
    updateCompany,
    updatePlan,
    suspendCompany,
    reactivateCompany,
    getAllCompanies,
    getCompaniesByStatus,
    getCompanyById,
    checkCapacity,
    deleteCompany,
};
