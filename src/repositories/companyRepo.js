// =============================================================================
// repositories/companyRepository.js
// Acceso a datos de la tabla companies — sin lógica de negocio
// =============================================================================

import { pool } from '../config/db.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Inyecta el company_id en la sesión de PostgreSQL para que RLS funcione.
 * Debe llamarse al inicio de cualquier query que opere sobre un tenant.
 */
const setTenantContext = async (client, companyId) => {
    await client.query(
        `SELECT set_config('app.current_company_id', $1, true)`,
        [companyId]
    );
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * Retorna todas las empresas — solo para el superadmin (BYPASSRLS).
 */
const findAll = async () => {
    const { rows } = await pool.query(
        `SELECT * FROM companies ORDER BY created_at DESC`
    );
    return rows;
};

/**
 * Busca una empresa por su ID (UUID).
 */
const findById = async (id, client = pool) => {
    const { rows } = await client.query(
        `SELECT * FROM companies WHERE id = $1`,
        [id]
    );
    return rows[0] ?? null;
};

/**
 * Busca una empresa por RUT.
 */
const findByRut = async (rut) => {
    const { rows } = await pool.query(
        `SELECT * FROM companies WHERE rut = $1`,
        [rut]
    );
    return rows[0] ?? null;
};

/**
 * Crea un nuevo tenant (CU-SA-01).
 */
const create = async ({ rut, razonSocial, nombreFantasia, emailAdmin, telefono, plan, maxEmpleados, status = 'trial', trialEndsAt }) => {
    const { rows } = await pool.query(
        `INSERT INTO companies (
            rut, razon_social, nombre_fantasia,
            email_admin, telefono,
            plan, max_empleados,
            status, trial_ends_at
        ) VALUES (
            $1, $2, $3,
            $4, $5,
            $6, $7,
            $8, $9
        )
        RETURNING *`,
        [rut, razonSocial, nombreFantasia, emailAdmin, telefono, plan, maxEmpleados, status, trialEndsAt]
    );
    return rows[0];
};

/**
 * Actualiza datos administrativos de una empresa.
 */
const updateDetails = async (id, { rut, razonSocial, nombreFantasia, emailAdmin, telefono }) => {
    const { rows } = await pool.query(
        `UPDATE companies
         SET rut              = $2,
             razon_social     = $3,
             nombre_fantasia  = $4,
             email_admin      = $5,
             telefono         = $6
         WHERE id = $1
         RETURNING *`,
        [id, rut, razonSocial, nombreFantasia, emailAdmin, telefono]
    );
    return rows[0] ?? null;
};

/**
 * Actualiza el plan de una empresa (CU-SA-02).
 */
const updatePlan = async (id, { plan, maxEmpleados, lemonsqueezyId }) => {
    const { rows } = await pool.query(
        `UPDATE companies
         SET plan             = $2,
             max_empleados    = $3,
             lemonsqueezy_id  = $4
         WHERE id = $1
         RETURNING *`,
        [id, plan, maxEmpleados, lemonsqueezyId]
    );
    return rows[0] ?? null;
};

/**
 * Actualiza el status del tenant — usado para activar, suspender o cancelar (CU-SA-04).
 */
const updateStatus = async (id, { status, suspensionReason = null }) => {
    const { rows } = await pool.query(
        `UPDATE companies
         SET status             = $2,
             suspension_reason  = $3
         WHERE id = $1
         RETURNING *`,
        [id, status, suspensionReason]
    );
    return rows[0] ?? null;
};

/**
 * Retorna todas las empresas con un status específico.
 * Útil para el dashboard del superadmin (CU-SA-03).
 */
const findByStatus = async (status) => {
    const { rows } = await pool.query(
        `SELECT * FROM companies WHERE status = $1 ORDER BY created_at DESC`,
        [status]
    );
    return rows;
};

/**
 * Verifica si una empresa alcanzó el límite de empleados activos.
 * Retorna true si puede agregar más empleados.
 */
const hasCapacity = async (id, client = pool) => {
    const { rows } = await client.query(
        `SELECT
            c.max_empleados,
            COUNT(e.id) AS empleados_activos,
            COUNT(e.id) < c.max_empleados AS tiene_capacidad
         FROM companies c
         LEFT JOIN employees e
            ON e.company_id = c.id AND e.status = 'active'
         WHERE c.id = $1
         GROUP BY c.max_empleados`,
        [id]
    );
    return rows[0] ?? null;
};

/**
 * Elimina una empresa por ID. Retorna la fila eliminada o null.
 */
const deleteById = async (id) => {
    const { rows } = await pool.query(
        `DELETE FROM companies WHERE id = $1 RETURNING *`,
        [id]
    );
    return rows[0] ?? null;
};

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

export default {
    setTenantContext,
    findAll,
    findById,
    findByRut,
    create,
    updateDetails,
    updatePlan,
    updateStatus,
    findByStatus,
    hasCapacity,
    deleteById,
};
